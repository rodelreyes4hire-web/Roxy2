import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const GLOBAL_GUEST_SECRET_KEY = "__roxpresso_guest_history_secret__";
export const GUEST_HISTORY_COOKIE = "roxpresso_guest_orders";
const GUEST_COOKIE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60; // 90 days
export const MAX_GUEST_ORDER_HISTORY = 15;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getSharedSecretParts(): string[] {
  return [
    process.env["GUEST_HISTORY_SECRET"]?.trim(),
    process.env["ADMIN_SESSION_SECRET"]?.trim(),
    process.env["ADMIN_PASSCODE"]?.trim(),
    process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim(),
    process.env["SUPABASE_SECRET_KEY"]?.trim(),
    process.env["SUPABASE_JWT_SECRET"]?.trim(),
    process.env["SESSION_SECRET"]?.trim(),
    process.env["JWT_SECRET"]?.trim(),
    process.env["DATABASE_URL"]?.trim(),
    process.env["CRON_SECRET"]?.trim(),
  ].filter((part): part is string => Boolean(part));
}

function getGuestSigningSecret(): Buffer {
  const dedicated = process.env["GUEST_HISTORY_SECRET"]?.trim();
  if (dedicated && dedicated.length >= 16) {
    return Buffer.from(dedicated, "utf8");
  }

  const sharedParts = getSharedSecretParts();
  if (sharedParts.length > 0) {
    return createHmac("sha256", "roxpresso-guest-history-v1")
      .update(sharedParts.join("\0"), "utf8")
      .digest();
  }

  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_GUEST_SECRET_KEY] instanceof Buffer)) {
    g[GLOBAL_GUEST_SECRET_KEY] = randomBytes(32);
  }
  return g[GLOBAL_GUEST_SECRET_KEY] as Buffer;
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function isValidUuid(id: string): boolean {
  return UUID_RE.test(id);
}

/** Issues an unforgeable HMAC-SHA256 capability token proving a browser placed this specific order. */
export function signGuestOrderToken(orderId: string): string {
  const cleanId = orderId.trim().toLowerCase();
  return createHmac("sha256", getGuestSigningSecret())
    .update(`order:${cleanId}`, "utf8")
    .digest("base64url");
}

/** Verifies a guest order receipt token in constant time. */
export function verifyGuestOrderToken(
  orderId: string | null | undefined,
  token: string | null | undefined,
): boolean {
  if (!orderId || !token || typeof orderId !== "string" || typeof token !== "string") {
    return false;
  }
  const cleanId = orderId.trim().toLowerCase();
  if (!isValidUuid(cleanId)) return false;
  const expected = signGuestOrderToken(cleanId);
  return safeEqualStrings(token.trim(), expected);
}

function normalizeOrderIdList(ids: string[]): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of ids) {
    if (typeof raw !== "string") continue;
    const id = raw.trim().toLowerCase();
    if (!isValidUuid(id) || seen.has(id)) continue;
    seen.add(id);
    clean.push(id);
    if (clean.length >= MAX_GUEST_ORDER_HISTORY) break;
  }
  return clean;
}

export function signGuestHistoryCookieValue(orderIds: string[]): string {
  const cleanIds = normalizeOrderIdList(orderIds);
  const encodedPayload = Buffer.from(JSON.stringify({ v: 1, ids: cleanIds }), "utf8").toString(
    "base64url",
  );
  const sig = createHmac("sha256", getGuestSigningSecret())
    .update(`cookie:${encodedPayload}`, "utf8")
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

export function verifyGuestHistoryCookieValue(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== "string") return [];
  const parts = raw.split(".");
  if (parts.length !== 2) return [];
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return [];

  const expectedSig = createHmac("sha256", getGuestSigningSecret())
    .update(`cookie:${encodedPayload}`, "utf8")
    .digest("base64url");
  if (!safeEqualStrings(providedSig, expectedSig)) return [];

  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as {
      v?: unknown;
      ids?: unknown;
    };
    if (decoded.v !== 1 || !Array.isArray(decoded.ids)) return [];
    return normalizeOrderIdList(
      decoded.ids.filter((item): item is string => typeof item === "string"),
    );
  } catch {
    return [];
  }
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    if (key === name) {
      const rawValue = part.slice(eq + 1).trim();
      if (!rawValue) return null;
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }
  return null;
}

function isHttpsRequest(request: Request | undefined): boolean {
  if (!request) return false;
  const proto = request.headers.get("x-forwarded-proto");
  if (proto) {
    return proto.split(",")[0]?.trim().toLowerCase() === "https";
  }
  const forwarded = request.headers.get("forwarded");
  if (forwarded && /(?:^|[;\s])proto=https(?=[;\s,]|$)/i.test(forwarded)) {
    return true;
  }
  return request.url.startsWith("https://");
}

export function readGuestCookieOrderIds(request: Request | undefined): string[] {
  if (!request) return [];
  const value = parseCookieValue(request.headers.get("Cookie"), GUEST_HISTORY_COOKIE);
  return verifyGuestHistoryCookieValue(value);
}

export function buildGuestHistoryCookieHeader(orderIds: string[], request?: Request): string {
  const signed = signGuestHistoryCookieValue(orderIds);
  if (isHttpsRequest(request)) {
    return `${GUEST_HISTORY_COOKIE}=${signed}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${GUEST_COOKIE_MAX_AGE_SECONDS}`;
  }
  return `${GUEST_HISTORY_COOKIE}=${signed}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${GUEST_COOKIE_MAX_AGE_SECONDS}`;
}

export function buildClearGuestHistoryCookieHeader(request?: Request): string {
  if (isHttpsRequest(request)) {
    return `${GUEST_HISTORY_COOKIE}=; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0`;
  }
  return `${GUEST_HISTORY_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function mergeVerifiedGuestOrderIds(
  cookieIds: string[],
  proofs: ReadonlyArray<{ id: string; token: string }> | undefined,
): string[] {
  const verifiedFromProofs: string[] = [];
  if (Array.isArray(proofs)) {
    for (const proof of proofs.slice(0, MAX_GUEST_ORDER_HISTORY)) {
      if (verifyGuestOrderToken(proof.id, proof.token)) {
        verifiedFromProofs.push(proof.id);
      }
    }
  }
  return normalizeOrderIdList([...verifiedFromProofs, ...cookieIds]);
}
