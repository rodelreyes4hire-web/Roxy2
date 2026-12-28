import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  ADMIN_SESSION_COOKIE,
  buildAdminCookieHeader,
  buildClearAdminCookieHeader,
  claimFirstRunPasscode,
  extractBearerFromRequest,
  getAdminConfigState,
  issueAdminToken,
  issuePasskeyChallenge,
  registerAdminPasskeyRecord,
  resetAdminAuthForTest,
  updateClaimedPasscode,
  verifyAdminLogin,
  verifyAdminPasskeyLogin,
  verifyAdminToken,
} from "@/lib/admin-auth.server";

describe("admin-auth.server", () => {
  const prevPasscode = process.env["ADMIN_PASSCODE"];
  const prevServiceRole = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  const prevSessionSecret = process.env["ADMIN_SESSION_SECRET"];
  const prevVercel = process.env["VERCEL"];
  const prevVercelEnv = process.env["VERCEL_ENV"];

  beforeEach(() => {
    delete process.env["ADMIN_PASSCODE"];
    delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    delete process.env["ADMIN_SESSION_SECRET"];
    delete process.env["VERCEL"];
    delete process.env["VERCEL_ENV"];
    resetAdminAuthForTest();
  });

  afterEach(() => {
    if (prevPasscode === undefined) delete process.env["ADMIN_PASSCODE"];
    else process.env["ADMIN_PASSCODE"] = prevPasscode;
    if (prevServiceRole === undefined) delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    else process.env["SUPABASE_SERVICE_ROLE_KEY"] = prevServiceRole;
    if (prevSessionSecret === undefined) delete process.env["ADMIN_SESSION_SECRET"];
    else process.env["ADMIN_SESSION_SECRET"] = prevSessionSecret;
    if (prevVercel === undefined) delete process.env["VERCEL"];
    else process.env["VERCEL"] = prevVercel;
    if (prevVercelEnv === undefined) delete process.env["VERCEL_ENV"];
    else process.env["VERCEL_ENV"] = prevVercelEnv;
    resetAdminAuthForTest();
  });

  it("supports first-run passcode claim and locks claiming afterwards", () => {
    expect(getAdminConfigState()).toEqual({
      configured: false,
      managedByEnv: false,
      serverlessConfigMissing: false,
      passcodeEphemeral: false,
    });

    const tooShort = claimFirstRunPasscode("123");
    expect(tooShort.ok).toBe(false);

    const claimed = claimFirstRunPasscode("2468");
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;

    expect(getAdminConfigState()).toEqual({
      configured: true,
      managedByEnv: false,
      serverlessConfigMissing: false,
      passcodeEphemeral: false,
    });
    expect(verifyAdminToken(claimed.token)).toBe(true);

    const reclaim = claimFirstRunPasscode("9999");
    expect(reclaim.ok).toBe(false);
  });

  it("verifies login and enforces brute-force lockout after repeated failures", () => {
    claimFirstRunPasscode("coffee-2026");

    const okLogin = verifyAdminLogin("coffee-2026", 10_000);
    expect(okLogin.ok).toBe(true);
    if (okLogin.ok) {
      expect(verifyAdminToken(okLogin.token, 10_000)).toBe(true);
    }

    for (let i = 0; i < 8; i += 1) {
      const bad = verifyAdminLogin("wrong-pass", 20_000 + i);
      expect(bad.ok).toBe(false);
    }

    const lockedOut = verifyAdminLogin("coffee-2026", 25_000);
    expect(lockedOut.ok).toBe(false);
    if (!lockedOut.ok) {
      expect(lockedOut.reason).toContain("Too many failed attempts");
    }

    const afterLockout = verifyAdminLogin("coffee-2026", 90_000);
    expect(afterLockout.ok).toBe(true);
  });

  it("invalidates prior tokens when updating the claimed passcode", () => {
    const claimed = claimFirstRunPasscode("1111", 1_000);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;

    const wrongCur = updateClaimedPasscode("0000", "2222", 2_000);
    expect(wrongCur.ok).toBe(false);

    const updated = updateClaimedPasscode("1111", "2222", 2_000);
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;

    expect(verifyAdminToken(claimed.token, 2_000)).toBe(false);
    expect(verifyAdminToken(updated.token, 2_000)).toBe(true);

    expect(verifyAdminLogin("1111", 3_000).ok).toBe(false);
    expect(verifyAdminLogin("2222", 3_000).ok).toBe(true);
  });

  it("rejects tampered or expired tokens and extracts Bearer headers and cookies safely", () => {
    const now = Date.now();
    const claimed = claimFirstRunPasscode("9876", now);
    expect(claimed.ok).toBe(true);
    if (!claimed.ok) return;

    const tampered = `${claimed.token.slice(0, -2)}xx`;
    expect(verifyAdminToken(tampered, now + 1_000)).toBe(false);
    expect(verifyAdminToken(claimed.token, now + 13 * 60 * 60 * 1000)).toBe(false);

    const reqAdminHeader = new Request("http://localhost/staff", {
      headers: { "X-Admin-Authorization": `Bearer ${claimed.token}` },
    });
    expect(extractBearerFromRequest(reqAdminHeader)).toBe(claimed.token);

    const reqAuthHeader = new Request("http://localhost/staff", {
      headers: { Authorization: `Bearer ${claimed.token}` },
    });
    expect(extractBearerFromRequest(reqAuthHeader)).toBe(claimed.token);

    const reqCookie = new Request("http://localhost/staff", {
      headers: { Cookie: `other=abc; ${ADMIN_SESSION_COOKIE}=${claimed.token}; foo=bar` },
    });
    expect(extractBearerFromRequest(reqCookie)).toBe(claimed.token);

    const reqInvalid = new Request("http://localhost/staff", {
      headers: {
        "X-Admin-Authorization": `Bearer ${tampered}`,
        Cookie: `${ADMIN_SESSION_COOKIE}=${tampered}`,
      },
    });
    expect(extractBearerFromRequest(reqInvalid)).toBeNull();

    const httpsReq = new Request("https://example.vercel.app/staff");
    expect(buildAdminCookieHeader(claimed.token, httpsReq)).toContain(
      "HttpOnly; Secure; SameSite=None; Partitioned",
    );
    expect(buildClearAdminCookieHeader(httpsReq)).toContain("Max-Age=0");
    expect(buildClearAdminCookieHeader(httpsReq)).toContain("Secure; SameSite=None; Partitioned");

    const httpReq = new Request("http://localhost:3000/staff");
    expect(buildAdminCookieHeader(claimed.token, httpReq)).toContain("HttpOnly; SameSite=Lax");
    expect(buildAdminCookieHeader(claimed.token, httpReq)).not.toContain("Secure");
  });

  it("respects ADMIN_PASSCODE env override and disallows claiming or changing it", () => {
    process.env["ADMIN_PASSCODE"] = "env-secret-pin";
    expect(getAdminConfigState()).toEqual({
      configured: true,
      managedByEnv: true,
      serverlessConfigMissing: false,
      passcodeEphemeral: false,
    });

    expect(claimFirstRunPasscode("1234").ok).toBe(false);
    expect(updateClaimedPasscode("env-secret-pin", "5678").ok).toBe(false);
    expect(verifyAdminLogin("wrong").ok).toBe(false);
    expect(verifyAdminLogin("env-secret-pin").ok).toBe(true);
  });

  it("verifies tokens across simulated serverless cold starts when shared server secrets exist", () => {
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "service-role-secret-value";
    const now = Date.now();
    const tokenFromInstanceA = issueAdminToken(now);

    // Simulate a separate Vercel serverless instance with empty globalThis memory
    resetAdminAuthForTest();
    expect(verifyAdminToken(tokenFromInstanceA, now + 5_000)).toBe(true);

    // Also works when only ADMIN_PASSCODE is configured
    delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    process.env["ADMIN_PASSCODE"] = "vercel-admin-2026";
    const login = verifyAdminLogin("vercel-admin-2026", now);
    expect(login.ok).toBe(true);
    if (!login.ok) return;

    resetAdminAuthForTest();
    expect(verifyAdminToken(login.token, now + 5_000)).toBe(true);
  });

  it("flags missing Vercel session configuration when running on serverless without secrets", () => {
    process.env["VERCEL"] = "1";
    expect(getAdminConfigState()).toEqual({
      configured: false,
      managedByEnv: false,
      serverlessConfigMissing: true,
      passcodeEphemeral: false,
    });

    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "service-role-secret-value";
    expect(getAdminConfigState()).toEqual({
      configured: false,
      managedByEnv: false,
      serverlessConfigMissing: false,
      passcodeEphemeral: true,
    });

    process.env["ADMIN_PASSCODE"] = "vercel-admin-2026";
    expect(getAdminConfigState()).toEqual({
      configured: true,
      managedByEnv: true,
      serverlessConfigMissing: false,
      passcodeEphemeral: false,
    });
  });

  it("registers and cryptographically verifies WebAuthn fingerprint passkeys while blocking replay, origin mismatch, and missing UV", () => {
    claimFirstRunPasscode("2468");

    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const spkiBase64Url = publicKey.export({ format: "der", type: "spki" }).toString("base64url");
    const credentialId = "cred_android_fingerprint_01";

    // Register with single-use challenge
    const regChallenge = issuePasskeyChallenge("register", 10_000);
    const registered = registerAdminPasskeyRecord(
      {
        challenge: regChallenge,
        credentialId,
        publicKeySpki: spkiBase64Url,
        algorithm: -7,
        label: "Android Fingerprint",
      },
      [],
      10_000,
    );
    expect(registered.ok).toBe(true);
    if (!registered.ok) return;

    // Reusing the same registration challenge must fail
    const replayReg = registerAdminPasskeyRecord(
      {
        challenge: regChallenge,
        credentialId,
        publicKeySpki: spkiBase64Url,
        algorithm: -7,
        label: "Replay",
      },
      registered.passkeys,
      11_000,
    );
    expect(replayReg.ok).toBe(false);

    // Helper to build a real signed WebAuthn assertion
    function buildAssertion(opts: {
      challenge: string;
      origin: string;
      rpHost: string;
      flags?: number;
      signCount?: number;
      tamperSig?: boolean;
    }) {
      const clientDataBuf = Buffer.from(
        JSON.stringify({
          type: "webauthn.get",
          challenge: opts.challenge,
          origin: opts.origin,
        }),
        "utf8",
      );
      const rpIdHash = createHash("sha256").update(opts.rpHost, "utf8").digest();
      const flagsBuf = Buffer.from([opts.flags ?? 0x05]); // UP + UV
      const countBuf = Buffer.alloc(4);
      countBuf.writeUInt32BE(opts.signCount ?? 1, 0);
      const authDataBuf = Buffer.concat([rpIdHash, flagsBuf, countBuf]);

      const clientDataHash = createHash("sha256").update(clientDataBuf).digest();
      const signedPayload = Buffer.concat([authDataBuf, clientDataHash]);
      const sigBuf = sign("sha256", signedPayload, privateKey);
      if (opts.tamperSig) {
        sigBuf[sigBuf.length - 1] = sigBuf[sigBuf.length - 1]! ^ 0xff;
      }

      return {
        credentialId,
        authenticatorData: authDataBuf.toString("base64url"),
        clientDataJSON: clientDataBuf.toString("base64url"),
        signature: sigBuf.toString("base64url"),
      };
    }

    const req = new Request("https://roxpresso.ph/staff");

    // 1. Valid assertion succeeds and issues a valid admin session token
    const loginChallenge1 = issuePasskeyChallenge("authenticate", 20_000);
    const validAssertion = buildAssertion({
      challenge: loginChallenge1,
      origin: "https://roxpresso.ph",
      rpHost: "roxpresso.ph",
      signCount: 1,
    });
    const loginRes = verifyAdminPasskeyLogin(validAssertion, registered.passkeys, req, 21_000);
    expect(loginRes.ok).toBe(true);
    if (!loginRes.ok) return;
    expect(verifyAdminToken(loginRes.token, 21_000)).toBe(true);
    expect(loginRes.usedLabel).toBe("Android Fingerprint");
    expect(loginRes.updatedPasskeys[0]?.signCount).toBe(1);

    // 2. Replaying the same challenge fails
    const replayRes = verifyAdminPasskeyLogin(
      validAssertion,
      loginRes.updatedPasskeys,
      req,
      22_000,
    );
    expect(replayRes.ok).toBe(false);

    // 3. Origin mismatch fails
    const loginChallenge2 = issuePasskeyChallenge("authenticate", 23_000);
    const wrongOrigin = buildAssertion({
      challenge: loginChallenge2,
      origin: "https://evil.example",
      rpHost: "evil.example",
      signCount: 2,
    });
    expect(verifyAdminPasskeyLogin(wrongOrigin, loginRes.updatedPasskeys, req, 24_000).ok).toBe(
      false,
    );

    // 4. Missing user-verified (UV) flag fails
    const loginChallenge3 = issuePasskeyChallenge("authenticate", 25_000);
    const noUv = buildAssertion({
      challenge: loginChallenge3,
      origin: "https://roxpresso.ph",
      rpHost: "roxpresso.ph",
      flags: 0x01, // UP only, no UV
      signCount: 2,
    });
    expect(verifyAdminPasskeyLogin(noUv, loginRes.updatedPasskeys, req, 26_000).ok).toBe(false);

    // 5. Tampered signature fails
    const loginChallenge4 = issuePasskeyChallenge("authenticate", 27_000);
    const badSig = buildAssertion({
      challenge: loginChallenge4,
      origin: "https://roxpresso.ph",
      rpHost: "roxpresso.ph",
      signCount: 2,
      tamperSig: true,
    });
    expect(verifyAdminPasskeyLogin(badSig, loginRes.updatedPasskeys, req, 28_000).ok).toBe(false);
  });
});
