import {
  createHash,
  createHmac,
  createPublicKey,
  randomBytes,
  scryptSync,
  timingSafeEqual,
  verify as verifySignature,
} from "node:crypto";

export interface AdminPasscodeRecord {
  salt: string;
  hash: string;
}

export interface AdminPasskeyRecord {
  credentialId: string;
  publicKeySpki: string;
  algorithm: number;
  label: string;
  signCount: number;
  createdAt: string;
  lastUsedAt?: string | undefined;
}

export interface PublicAdminPasskey {
  credentialId: string;
  label: string;
  createdAt: string;
  lastUsedAt?: string | undefined;
}

interface PendingWebAuthnChallenge {
  challenge: string;
  purpose: "register" | "authenticate";
  expiresAt: number;
}

interface AdminAuthStore {
  signingSecret: Buffer;
  claimedHash: AdminPasscodeRecord | null;
  tokenVersion: number;
  failedAttempts: number;
  lockedUntil: number;
  passkeys: AdminPasskeyRecord[];
  challenges: Map<string, PendingWebAuthnChallenge>;
}

const GLOBAL_ADMIN_AUTH_KEY = "__roxpresso_admin_auth__";
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const TOKEN_TTL_SECONDS = 12 * 60 * 60;
const MAX_FAILED_ATTEMPTS = 8;
const LOCKOUT_MS = 60 * 1000;
const MIN_PASSCODE_LENGTH = 4;
const MAX_PASSCODE_LENGTH = 64;

export const ADMIN_AUTH_REQUIRED_CODE = "ADMIN_AUTH_REQUIRED";
export const ADMIN_SESSION_COOKIE = "roxpresso_admin";

function getAdminStore(): AdminAuthStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_ADMIN_AUTH_KEY]) {
    g[GLOBAL_ADMIN_AUTH_KEY] = {
      signingSecret: randomBytes(32),
      claimedHash: null,
      tokenVersion: 1,
      failedAttempts: 0,
      lockedUntil: 0,
      passkeys: [],
      challenges: new Map(),
    } satisfies AdminAuthStore;
  }
  const store = g[GLOBAL_ADMIN_AUTH_KEY] as AdminAuthStore;
  if (!Array.isArray(store.passkeys)) store.passkeys = [];
  if (!(store.challenges instanceof Map)) store.challenges = new Map();
  return store;
}

function getSharedSecretParts(): string[] {
  return [
    process.env["ADMIN_PASSCODE"]?.trim(),
    process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim(),
    process.env["SUPABASE_SECRET_KEY"]?.trim(),
    process.env["SUPABASE_JWT_SECRET"]?.trim(),
    process.env["SESSION_SECRET"]?.trim(),
    process.env["JWT_SECRET"]?.trim(),
    process.env["DATABASE_URL"]?.trim(),
    process.env["LOVABLE_API_KEY"]?.trim(),
    process.env["CRON_SECRET"]?.trim(),
  ].filter((part): part is string => Boolean(part));
}

export function hasSharedSigningSecret(): boolean {
  const envSecret = process.env["ADMIN_SESSION_SECRET"]?.trim();
  if (envSecret && envSecret.length >= 16) return true;
  return getSharedSecretParts().length > 0;
}

export function isServerlessRuntime(): boolean {
  return Boolean(
    process.env["VERCEL"] ||
    process.env["VERCEL_ENV"] ||
    process.env["AWS_LAMBDA_FUNCTION_NAME"] ||
    process.env["NETLIFY"],
  );
}

// Derive a consistent signing key across serverless instances (e.g. Vercel) from shared server secrets
// whenever ADMIN_SESSION_SECRET is not explicitly provided.
function getSigningSecret(): Buffer {
  const envSecret = process.env["ADMIN_SESSION_SECRET"]?.trim();
  if (envSecret && envSecret.length >= 16) {
    return Buffer.from(envSecret, "utf8");
  }

  const sharedSecretParts = getSharedSecretParts();
  if (sharedSecretParts.length > 0) {
    return createHmac("sha256", "roxpresso-admin-signing-v1")
      .update(sharedSecretParts.join("\0"), "utf8")
      .digest();
  }

  return getAdminStore().signingSecret;
}

function getEnvPasscode(): string | null {
  const val = process.env["ADMIN_PASSCODE"]?.trim();
  return val ? val : null;
}

function hashPasscodeScrypt(passcode: string, saltHex: string): Buffer {
  return scryptSync(passcode, saltHex, 64);
}

function safeEqualStrings(a: string, b: string, secret: Buffer): boolean {
  const digestA = createHmac("sha256", secret).update(a, "utf8").digest();
  const digestB = createHmac("sha256", secret).update(b, "utf8").digest();
  return timingSafeEqual(digestA, digestB);
}

function verifyStoredPasscode(candidate: string, record: AdminPasscodeRecord): boolean {
  const expectedBuf = Buffer.from(record.hash, "hex");
  const actualBuf = hashPasscodeScrypt(candidate, record.salt);
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}

export function validatePasscodeFormat(
  raw: string,
): { ok: true; passcode: string } | { ok: false; reason: string } {
  const trimmed = raw.trim();
  if (trimmed.length < MIN_PASSCODE_LENGTH) {
    return { ok: false, reason: `Passcode must be at least ${MIN_PASSCODE_LENGTH} characters.` };
  }
  if (trimmed.length > MAX_PASSCODE_LENGTH) {
    return { ok: false, reason: `Passcode must be at most ${MAX_PASSCODE_LENGTH} characters.` };
  }
  return { ok: true, passcode: trimmed };
}

export interface AdminConfigState {
  configured: boolean;
  managedByEnv: boolean;
  serverlessConfigMissing: boolean;
  passcodeEphemeral: boolean;
}

export function getAdminConfigState(): AdminConfigState {
  const envPass = getEnvPasscode();
  const serverless = isServerlessRuntime();
  const sharedSecret = hasSharedSigningSecret();
  if (envPass) {
    return {
      configured: true,
      managedByEnv: true,
      serverlessConfigMissing: false,
      passcodeEphemeral: false,
    };
  }
  const store = getAdminStore();
  return {
    configured: Boolean(store.claimedHash),
    managedByEnv: false,
    serverlessConfigMissing: serverless && !sharedSecret,
    passcodeEphemeral: serverless && sharedSecret,
  };
}

export function issueAdminToken(now = Date.now()): string {
  const store = getAdminStore();
  const payload = {
    role: "admin",
    iat: now,
    exp: now + TOKEN_TTL_MS,
    v: store.tokenVersion,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", getSigningSecret())
    .update(encodedPayload, "utf8")
    .digest("base64url");
  return `${encodedPayload}.${sig}`;
}

export function verifyAdminToken(token: string | null | undefined, now = Date.now()): boolean {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const encodedPayload = parts[0];
  const providedSig = parts[1];
  if (!encodedPayload || !providedSig) return false;

  const expectedSig = createHmac("sha256", getSigningSecret())
    .update(encodedPayload, "utf8")
    .digest("base64url");

  const bufProvided = Buffer.from(providedSig, "utf8");
  const bufExpected = Buffer.from(expectedSig, "utf8");
  if (bufProvided.length !== bufExpected.length || !timingSafeEqual(bufProvided, bufExpected)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8")) as {
      role?: unknown;
      exp?: unknown;
      v?: unknown;
    };
    const store = getAdminStore();
    if (decoded.role !== "admin") return false;
    if (typeof decoded.exp !== "number" || decoded.exp <= now) return false;
    if (typeof decoded.v !== "number" || decoded.v < store.tokenVersion) return false;
    return true;
  } catch {
    return false;
  }
}

export function claimFirstRunPasscode(
  rawPasscode: string,
  now = Date.now(),
): { ok: true; token: string } | { ok: false; reason: string } {
  if (getEnvPasscode()) {
    return {
      ok: false,
      reason: "Admin passcode is already managed by server settings. Please sign in.",
    };
  }
  const store = getAdminStore();
  if (store.claimedHash) {
    return {
      ok: false,
      reason: "Admin passcode has already been set up. Please sign in.",
    };
  }
  const checked = validatePasscodeFormat(rawPasscode);
  if (!checked.ok) return checked;

  const salt = randomBytes(16).toString("hex");
  const hash = hashPasscodeScrypt(checked.passcode, salt).toString("hex");
  store.claimedHash = { salt, hash };
  store.failedAttempts = 0;
  store.lockedUntil = 0;
  return { ok: true, token: issueAdminToken(now) };
}

export function verifyAdminLogin(
  rawPasscode: string,
  now = Date.now(),
): { ok: true; token: string } | { ok: false; reason: string } {
  const store = getAdminStore();
  if (store.lockedUntil > now) {
    const secs = Math.max(1, Math.ceil((store.lockedUntil - now) / 1000));
    return {
      ok: false,
      reason: `Too many failed attempts. Try again in ${secs}s.`,
    };
  }

  const candidate = rawPasscode.trim();
  if (!candidate) {
    return { ok: false, reason: "Enter your admin passcode." };
  }

  const envPass = getEnvPasscode();
  let matched = false;
  if (envPass) {
    matched = safeEqualStrings(candidate, envPass, getSigningSecret());
  } else if (store.claimedHash) {
    matched = verifyStoredPasscode(candidate, store.claimedHash);
  } else {
    return { ok: false, reason: "Admin passcode has not been set up yet." };
  }

  if (!matched) {
    store.failedAttempts += 1;
    if (store.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      store.lockedUntil = now + LOCKOUT_MS;
      store.failedAttempts = 0;
      return {
        ok: false,
        reason: "Too many failed attempts. Please wait 60 seconds and try again.",
      };
    }
    return { ok: false, reason: "Incorrect admin passcode." };
  }

  store.failedAttempts = 0;
  store.lockedUntil = 0;
  return { ok: true, token: issueAdminToken(now) };
}

export function updateClaimedPasscode(
  currentRaw: string,
  nextRaw: string,
  now = Date.now(),
): { ok: true; token: string } | { ok: false; reason: string } {
  if (getEnvPasscode()) {
    return {
      ok: false,
      reason: "Admin passcode is managed by the ADMIN_PASSCODE environment secret.",
    };
  }
  const store = getAdminStore();
  if (!store.claimedHash) {
    return { ok: false, reason: "No passcode is currently configured." };
  }
  if (!verifyStoredPasscode(currentRaw.trim(), store.claimedHash)) {
    return { ok: false, reason: "Current passcode is incorrect." };
  }
  const checked = validatePasscodeFormat(nextRaw);
  if (!checked.ok) return checked;

  const salt = randomBytes(16).toString("hex");
  const hash = hashPasscodeScrypt(checked.passcode, salt).toString("hex");
  store.claimedHash = { salt, hash };
  store.tokenVersion += 1;
  return { ok: true, token: issueAdminToken(now) };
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

export function buildAdminCookieHeader(token: string, request?: Request): string {
  if (isHttpsRequest(request)) {
    return `${ADMIN_SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${TOKEN_TTL_SECONDS}`;
  }
  return `${ADMIN_SESSION_COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${TOKEN_TTL_SECONDS}`;
}

export function buildClearAdminCookieHeader(request?: Request): string {
  if (isHttpsRequest(request)) {
    return `${ADMIN_SESSION_COOKIE}=; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0`;
  }
  return `${ADMIN_SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
}

export function extractBearerFromRequest(request: Request | undefined): string | null {
  if (!request) return null;
  const adminHeader = request.headers.get("X-Admin-Authorization");
  if (adminHeader) {
    const match = /^Bearer\s+(\S+)$/i.exec(adminHeader.trim());
    if (match?.[1] && verifyAdminToken(match[1])) {
      return match[1];
    }
  }
  const authHeader = request.headers.get("Authorization");
  if (authHeader) {
    const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
    if (match?.[1] && verifyAdminToken(match[1])) {
      return match[1];
    }
  }
  const cookieToken = parseCookieValue(request.headers.get("Cookie"), ADMIN_SESSION_COOKIE);
  if (cookieToken && verifyAdminToken(cookieToken)) {
    return cookieToken;
  }
  return null;
}

/**
 * Defense-in-depth CSRF check: when a state-changing admin request relies on an
 * HttpOnly SameSite=None cookie (without an explicit Bearer header), verify that
 * its Origin header matches the server's Host / X-Forwarded-Host.
 */
export function verifyAdminMutationOrigin(request: Request | undefined): boolean {
  if (!request) return true;
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  // Requests with an explicit Bearer token header are inherently immune to browser CSRF
  if (request.headers.get("X-Admin-Authorization") || request.headers.get("Authorization")) {
    return true;
  }

  const origin = request.headers.get("Origin");
  if (!origin) return true; // Non-browser / server-internal calls
  try {
    const originHost = new URL(origin).hostname.toLowerCase();
    const expectedHosts = getExpectedHostnames(request);
    if (expectedHosts.length === 0) return true;
    return expectedHosts.includes(originHost);
  } catch {
    return false;
  }
}

export function resetAdminAuthForTest(): void {
  const g = globalThis as Record<string, unknown>;
  delete g[GLOBAL_ADMIN_AUTH_KEY];
}

/* -------------------------------------------------------------------------- */
/*  WebAuthn Biometric / Fingerprint Passkey Authentication                   */
/* -------------------------------------------------------------------------- */

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_ADMIN_PASSKEYS = 10;

function pruneExpiredChallenges(store: AdminAuthStore, now = Date.now()): void {
  for (const [key, item] of store.challenges.entries()) {
    if (item.expiresAt <= now) {
      store.challenges.delete(key);
    }
  }
}

export function hydratePasskeysInMemory(records: AdminPasskeyRecord[]): void {
  const store = getAdminStore();
  store.passkeys = records.map((r) => ({ ...r }));
}

export function getInMemoryPasskeys(): AdminPasskeyRecord[] {
  return getAdminStore().passkeys.map((r) => ({ ...r }));
}

export function toPublicPasskey(record: AdminPasskeyRecord): PublicAdminPasskey {
  return {
    credentialId: record.credentialId,
    label: record.label,
    createdAt: record.createdAt,
    lastUsedAt: record.lastUsedAt,
  };
}

export function issuePasskeyChallenge(
  purpose: "register" | "authenticate",
  now = Date.now(),
): string {
  const store = getAdminStore();
  pruneExpiredChallenges(store, now);
  const challenge = randomBytes(32).toString("base64url");
  store.challenges.set(challenge, {
    challenge,
    purpose,
    expiresAt: now + CHALLENGE_TTL_MS,
  });
  return challenge;
}

function consumePasskeyChallenge(
  challenge: string,
  expectedPurpose: "register" | "authenticate",
  now = Date.now(),
): boolean {
  const store = getAdminStore();
  pruneExpiredChallenges(store, now);
  const record = store.challenges.get(challenge);
  if (!record || record.purpose !== expectedPurpose || record.expiresAt <= now) {
    return false;
  }
  store.challenges.delete(challenge);
  return true;
}

export function registerAdminPasskeyRecord(
  input: {
    challenge: string;
    credentialId: string;
    publicKeySpki: string;
    algorithm: number;
    label: string;
  },
  existingPasskeys: AdminPasskeyRecord[],
  now = Date.now(),
):
  | { ok: true; record: AdminPasskeyRecord; passkeys: AdminPasskeyRecord[] }
  | { ok: false; reason: string } {
  if (!consumePasskeyChallenge(input.challenge, "register", now)) {
    return { ok: false, reason: "Registration challenge expired. Please try again." };
  }

  const credId = input.credentialId.trim();
  if (!credId || credId.length > 512) {
    return { ok: false, reason: "Invalid passkey credential ID." };
  }

  if (input.algorithm !== -7 && input.algorithm !== -257) {
    return { ok: false, reason: "Unsupported biometric key algorithm." };
  }

  // Validate SPKI public key cryptographically before saving
  try {
    const spkiBuf = Buffer.from(input.publicKeySpki, "base64url");
    if (spkiBuf.byteLength < 32 || spkiBuf.byteLength > 2048) {
      return { ok: false, reason: "Invalid biometric public key." };
    }
    createPublicKey({ key: spkiBuf, format: "der", type: "spki" });
  } catch {
    return { ok: false, reason: "Could not parse device biometric public key." };
  }

  const cleanLabel = input.label.trim().slice(0, 60) || "This device";
  const record: AdminPasskeyRecord = {
    credentialId: credId,
    publicKeySpki: input.publicKeySpki.trim(),
    algorithm: input.algorithm,
    label: cleanLabel,
    signCount: 0,
    createdAt: new Date(now).toISOString(),
  };

  const filtered = existingPasskeys.filter((p) => p.credentialId !== credId);
  const nextPasskeys = [record, ...filtered].slice(0, MAX_ADMIN_PASSKEYS);
  hydratePasskeysInMemory(nextPasskeys);
  return { ok: true, record, passkeys: nextPasskeys };
}

function getExpectedHostnames(request?: Request): string[] {
  if (!request) return [];
  const hosts = new Set<string>();
  const addHost = (raw: string | null) => {
    if (!raw) return;
    const first = raw.split(",")[0]?.trim();
    if (!first) return;
    const hostname = first.replace(/:\d+$/, "").toLowerCase();
    if (hostname) hosts.add(hostname);
  };
  addHost(request.headers.get("x-forwarded-host"));
  addHost(request.headers.get("host"));
  try {
    const urlHost = new URL(request.url).hostname.toLowerCase();
    if (urlHost) hosts.add(urlHost);
  } catch {
    // Ignore invalid request URL
  }
  return [...hosts];
}

export function verifyAdminPasskeyLogin(
  input: {
    credentialId: string;
    authenticatorData: string;
    clientDataJSON: string;
    signature: string;
  },
  passkeys: AdminPasskeyRecord[],
  request?: Request,
  now = Date.now(),
):
  | { ok: true; token: string; updatedPasskeys: AdminPasskeyRecord[]; usedLabel: string }
  | { ok: false; reason: string } {
  const store = getAdminStore();
  if (store.lockedUntil > now) {
    const secs = Math.max(1, Math.ceil((store.lockedUntil - now) / 1000));
    return { ok: false, reason: `Too many failed attempts. Try again in ${secs}s.` };
  }

  const record = passkeys.find((p) => p.credentialId === input.credentialId);
  if (!record) {
    return {
      ok: false,
      reason: "This device fingerprint is not registered. Sign in with your passcode to re-enroll.",
    };
  }

  let clientDataBuf: Buffer;
  let clientData: { type?: unknown; challenge?: unknown; origin?: unknown };
  try {
    clientDataBuf = Buffer.from(input.clientDataJSON, "base64url");
    clientData = JSON.parse(clientDataBuf.toString("utf8")) as {
      type?: unknown;
      challenge?: unknown;
      origin?: unknown;
    };
  } catch {
    return { ok: false, reason: "Invalid biometric response data." };
  }

  if (clientData.type !== "webauthn.get" || typeof clientData.challenge !== "string") {
    return { ok: false, reason: "Invalid biometric authentication type." };
  }

  if (!consumePasskeyChallenge(clientData.challenge, "authenticate", now)) {
    return { ok: false, reason: "Biometric challenge expired. Please try again." };
  }

  if (typeof clientData.origin !== "string") {
    return { ok: false, reason: "Missing origin in biometric response." };
  }

  let originHostname: string;
  try {
    const parsedOrigin = new URL(clientData.origin);
    if (
      parsedOrigin.protocol !== "https:" &&
      parsedOrigin.hostname !== "localhost" &&
      parsedOrigin.hostname !== "127.0.0.1"
    ) {
      return { ok: false, reason: "Biometric login requires HTTPS." };
    }
    originHostname = parsedOrigin.hostname.toLowerCase();
  } catch {
    return { ok: false, reason: "Invalid origin in biometric response." };
  }

  const expectedHosts = getExpectedHostnames(request);
  if (expectedHosts.length > 0 && !expectedHosts.includes(originHostname)) {
    return { ok: false, reason: "Biometric origin mismatch." };
  }

  const authDataBuf = Buffer.from(input.authenticatorData, "base64url");
  if (authDataBuf.byteLength < 37) {
    return { ok: false, reason: "Invalid authenticator data." };
  }

  const rpIdHash = authDataBuf.subarray(0, 32);
  const expectedRpIdHash = createHash("sha256").update(originHostname, "utf8").digest();
  if (!timingSafeEqual(rpIdHash, expectedRpIdHash)) {
    return { ok: false, reason: "Biometric RP ID mismatch." };
  }

  const flags = authDataBuf[32]!;
  const userPresent = (flags & 0x01) !== 0;
  const userVerified = (flags & 0x04) !== 0;
  if (!userPresent || !userVerified) {
    return { ok: false, reason: "Biometric verification was not completed on your device." };
  }

  const newSignCount = authDataBuf.readUInt32BE(33);
  if (record.signCount > 0 && newSignCount > 0 && newSignCount <= record.signCount) {
    return { ok: false, reason: "Biometric security counter check failed." };
  }

  const clientDataHash = createHash("sha256").update(clientDataBuf).digest();
  const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
  const signatureBuf = Buffer.from(input.signature, "base64url");

  let verified = false;
  try {
    const publicKey = createPublicKey({
      key: Buffer.from(record.publicKeySpki, "base64url"),
      format: "der",
      type: "spki",
    });
    verified = verifySignature("sha256", signedPayload, publicKey, signatureBuf);
  } catch {
    verified = false;
  }

  if (!verified) {
    store.failedAttempts += 1;
    if (store.failedAttempts >= MAX_FAILED_ATTEMPTS) {
      store.lockedUntil = now + LOCKOUT_MS;
      store.failedAttempts = 0;
    }
    return { ok: false, reason: "Fingerprint signature verification failed." };
  }

  store.failedAttempts = 0;
  store.lockedUntil = 0;

  const updatedPasskeys = passkeys.map((p) =>
    p.credentialId === record.credentialId
      ? {
          ...p,
          signCount: Math.max(p.signCount, newSignCount),
          lastUsedAt: new Date(now).toISOString(),
        }
      : p,
  );
  hydratePasskeysInMemory(updatedPasskeys);

  return {
    ok: true,
    token: issueAdminToken(now),
    updatedPasskeys,
    usedLabel: record.label,
  };
}
