import { createPublicKey, verify } from "node:crypto";

import firebaseConfig from "../../firebase-applet-config.json";

const GOOGLE_CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

const BOOTSTRAPPED_ADMIN_EMAIL = "rodel1996reyes@gmail.com";

interface CachedCerts {
  certs: Record<string, string>;
  expiresAt: number;
}

const GLOBAL_CERTS_KEY = "__roxpresso_firebase_certs__";

function getCertCache(): CachedCerts | null {
  const g = globalThis as Record<string, unknown>;
  const existing = g[GLOBAL_CERTS_KEY] as CachedCerts | undefined;
  return existing ?? null;
}

function setCertCache(cache: CachedCerts): void {
  const g = globalThis as Record<string, unknown>;
  g[GLOBAL_CERTS_KEY] = cache;
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = /max-age=(\d+)/i.exec(cacheControl);
  if (!match?.[1]) return 3600;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed < 60) return 300;
  return Math.min(parsed, 86_400);
}

async function fetchGooglePublicCerts(now = Date.now()): Promise<Record<string, string>> {
  const cached = getCertCache();
  if (cached && cached.expiresAt > now) {
    return cached.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Could not fetch Google signing certificates (HTTP ${res.status})`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const maxAgeSec = parseMaxAgeSeconds(res.headers.get("cache-control"));
  setCertCache({
    certs,
    expiresAt: now + maxAgeSec * 1000,
  });
  return certs;
}

export function getAllowedAdminGoogleEmails(): string[] {
  const emails = new Set<string>([BOOTSTRAPPED_ADMIN_EMAIL]);
  const raw = process.env["ADMIN_GOOGLE_EMAILS"];
  if (raw) {
    for (const part of raw.split(",")) {
      const normalized = part.trim().toLowerCase();
      if (normalized && normalized.includes("@")) {
        emails.add(normalized);
      }
    }
  }
  return [...emails];
}

export interface VerifiedFirebaseGoogleAdmin {
  uid: string;
  email: string;
  name: string;
}

interface JwtHeader {
  alg?: unknown;
  kid?: unknown;
}

interface FirebaseJwtPayload {
  aud?: unknown;
  iss?: unknown;
  sub?: unknown;
  exp?: unknown;
  iat?: unknown;
  auth_time?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const text = Buffer.from(segment, "base64url").toString("utf8");
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function verifyFirebaseIdTokenWithCerts(
  idToken: string,
  certs: Record<string, string>,
  options: {
    projectId: string;
    allowedEmails: string[];
    nowMs?: number;
  },
): { ok: true; admin: VerifiedFirebaseGoogleAdmin } | { ok: false; reason: string } {
  const parts = idToken.trim().split(".");
  if (parts.length !== 3) {
    return { ok: false, reason: "Invalid Google sign-in token format." };
  }
  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string];
  const header = decodeBase64UrlJson<JwtHeader>(headerB64);
  const payload = decodeBase64UrlJson<FirebaseJwtPayload>(payloadB64);
  if (!header || !payload) {
    return { ok: false, reason: "Could not decode Google sign-in token." };
  }

  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    return { ok: false, reason: "Unsupported Google sign-in token signature algorithm." };
  }

  const certPem = certs[header.kid];
  if (!certPem) {
    return { ok: false, reason: "Google signing certificate not recognized. Please try again." };
  }

  // Cryptographically verify RS256 signature against Google's X.509 certificate / public key
  let signatureValid = false;
  try {
    const publicKey = createPublicKey(certPem);
    const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "utf8");
    const sigBuf = Buffer.from(signatureB64, "base64url");
    signatureValid = verify("RSA-SHA256", signingInput, publicKey, sigBuf);
  } catch {
    signatureValid = false;
  }

  if (!signatureValid) {
    return { ok: false, reason: "Google sign-in signature verification failed." };
  }

  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const expectedIssuer = `https://securetoken.google.com/${options.projectId}`;

  if (payload.aud !== options.projectId) {
    return { ok: false, reason: "Google sign-in token audience mismatch." };
  }
  if (payload.iss !== expectedIssuer) {
    return { ok: false, reason: "Google sign-in token issuer mismatch." };
  }
  if (typeof payload.sub !== "string" || !payload.sub.trim() || payload.sub.length > 128) {
    return { ok: false, reason: "Google sign-in token subject is missing." };
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    return { ok: false, reason: "Google sign-in token has expired. Please sign in again." };
  }
  if (typeof payload.iat !== "number" || payload.iat > nowSec + 300) {
    return { ok: false, reason: "Google sign-in token issue time is invalid." };
  }
  if (typeof payload.auth_time === "number" && payload.auth_time > nowSec + 300) {
    return { ok: false, reason: "Google sign-in auth time is invalid." };
  }

  if (payload.email_verified !== true || typeof payload.email !== "string") {
    return { ok: false, reason: "Your Google account email must be verified." };
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const allowed = options.allowedEmails.map((e) => e.trim().toLowerCase());
  if (!allowed.includes(normalizedEmail)) {
    return {
      ok: false,
      reason: `${normalizedEmail} is not authorized for Roxpresso Admin access.`,
    };
  }

  const name =
    typeof payload.name === "string" && payload.name.trim()
      ? payload.name.trim().slice(0, 120)
      : normalizedEmail.split("@")[0] || "Admin";

  return {
    ok: true,
    admin: {
      uid: payload.sub.trim(),
      email: normalizedEmail,
      name,
    },
  };
}

export async function verifyGoogleAdminIdToken(
  idToken: string,
  nowMs = Date.now(),
): Promise<{ ok: true; admin: VerifiedFirebaseGoogleAdmin } | { ok: false; reason: string }> {
  const projectId = firebaseConfig?.projectId;
  if (!projectId || projectId === "remixed-project-id") {
    return { ok: false, reason: "Firebase project is not configured on the server." };
  }
  try {
    const certs = await fetchGooglePublicCerts(nowMs);
    return verifyFirebaseIdTokenWithCerts(idToken, certs, {
      projectId,
      allowedEmails: getAllowedAdminGoogleEmails(),
      nowMs,
    });
  } catch {
    return {
      ok: false,
      reason: "Could not verify Google account with authentication servers. Please try again.",
    };
  }
}
