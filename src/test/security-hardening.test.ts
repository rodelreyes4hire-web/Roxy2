import { generateKeyPairSync, sign } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";

import { verifyAdminMutationOrigin } from "@/lib/admin-auth.server";
import { verifyFirebaseIdTokenWithCerts } from "@/lib/firebase-token-verify.server";
import { checkRateLimit, resetRateLimitsForTest } from "@/lib/rate-limit.server";
import { isSafeRasterImageDataUrl } from "@/lib/shop";

function makeSignedRs256Jwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: ReturnType<typeof generateKeyPairSync>["privateKey"],
  tamper = false,
): string {
  const h = Buffer.from(JSON.stringify(header), "utf8").toString("base64url");
  const p = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = sign("RSA-SHA256", Buffer.from(`${h}.${p}`, "utf8"), privateKey);
  if (tamper) {
    sig[sig.length - 1] = sig[sig.length - 1]! ^ 0xff;
  }
  return `${h}.${p}.${sig.toString("base64url")}`;
}

describe("Security hardening safeguards", () => {
  beforeEach(() => {
    resetRateLimitsForTest();
  });

  it("cryptographically verifies Google Firebase ID tokens and rejects spoofed, expired, unverified, or unauthorized accounts", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const certPem = publicKey.export({ format: "pem", type: "spki" }).toString();
    const projectId = "abiding-dream-ktpdm";
    const nowMs = 1_750_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);
    const certs = { "kid-1": certPem };

    const validPayload = {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: "uid_owner_01",
      exp: nowSec + 3600,
      iat: nowSec - 10,
      auth_time: nowSec - 10,
      email: "rodel1996reyes@gmail.com",
      email_verified: true,
      name: "Rodel Reyes",
    };

    const validToken = makeSignedRs256Jwt({ alg: "RS256", kid: "kid-1" }, validPayload, privateKey);
    const ok = verifyFirebaseIdTokenWithCerts(validToken, certs, {
      projectId,
      allowedEmails: ["rodel1996reyes@gmail.com"],
      nowMs,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.admin.email).toBe("rodel1996reyes@gmail.com");
      expect(ok.admin.uid).toBe("uid_owner_01");
    }

    // Tampered signature must fail
    const tampered = makeSignedRs256Jwt(
      { alg: "RS256", kid: "kid-1" },
      validPayload,
      privateKey,
      true,
    );
    expect(
      verifyFirebaseIdTokenWithCerts(tampered, certs, {
        projectId,
        allowedEmails: ["rodel1996reyes@gmail.com"],
        nowMs,
      }).ok,
    ).toBe(false);

    // Unverified email must fail even if email string matches owner
    const unverifiedEmail = makeSignedRs256Jwt(
      { alg: "RS256", kid: "kid-1" },
      { ...validPayload, email_verified: false },
      privateKey,
    );
    expect(
      verifyFirebaseIdTokenWithCerts(unverifiedEmail, certs, {
        projectId,
        allowedEmails: ["rodel1996reyes@gmail.com"],
        nowMs,
      }).ok,
    ).toBe(false);

    // Unauthorized Google account must fail
    const intruder = makeSignedRs256Jwt(
      { alg: "RS256", kid: "kid-1" },
      { ...validPayload, email: "attacker@example.com" },
      privateKey,
    );
    expect(
      verifyFirebaseIdTokenWithCerts(intruder, certs, {
        projectId,
        allowedEmails: ["rodel1996reyes@gmail.com"],
        nowMs,
      }).ok,
    ).toBe(false);

    // Wrong project audience must fail
    const wrongAud = makeSignedRs256Jwt(
      { alg: "RS256", kid: "kid-1" },
      { ...validPayload, aud: "other-project" },
      privateKey,
    );
    expect(
      verifyFirebaseIdTokenWithCerts(wrongAud, certs, {
        projectId,
        allowedEmails: ["rodel1996reyes@gmail.com"],
        nowMs,
      }).ok,
    ).toBe(false);

    // Expired token must fail
    const expired = makeSignedRs256Jwt(
      { alg: "RS256", kid: "kid-1" },
      { ...validPayload, exp: nowSec - 1 },
      privateKey,
    );
    expect(
      verifyFirebaseIdTokenWithCerts(expired, certs, {
        projectId,
        allowedEmails: ["rodel1996reyes@gmail.com"],
        nowMs,
      }).ok,
    ).toBe(false);
  });

  it("blocks SVG script data URLs while accepting safe raster images", () => {
    expect(isSafeRasterImageDataUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==")).toBe(true);
    expect(isSafeRasterImageDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg==")).toBe(true);
    expect(isSafeRasterImageDataUrl("data:image/webp;base64,UklGRh4AAABXRUJQ")).toBe(true);

    // XSS payloads via SVG or HTML data URLs must be rejected
    expect(
      isSafeRasterImageDataUrl("data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+"),
    ).toBe(false);
    expect(isSafeRasterImageDataUrl("data:image/svg+xml,<svg onload=alert(1)>")).toBe(false);
    expect(isSafeRasterImageDataUrl("javascript:alert(1)")).toBe(false);
  });

  it("blocks cross-origin cookie-authenticated admin mutations (CSRF defense)", () => {
    const crossSitePost = new Request("https://roxpresso.ph/_serverFn/updateCafeSettings", {
      method: "POST",
      headers: {
        Origin: "https://evil-phishing-site.example",
        Cookie: "roxpresso_admin_session=fake",
      },
    });
    expect(verifyAdminMutationOrigin(crossSitePost)).toBe(false);

    const sameOriginPost = new Request("https://roxpresso.ph/_serverFn/updateCafeSettings", {
      method: "POST",
      headers: {
        Origin: "https://roxpresso.ph",
        Cookie: "roxpresso_admin_session=fake",
      },
    });
    expect(verifyAdminMutationOrigin(sameOriginPost)).toBe(true);

    const bearerPost = new Request("https://roxpresso.ph/_serverFn/updateCafeSettings", {
      method: "POST",
      headers: {
        Origin: "https://other-origin.example",
        "X-Admin-Authorization": "Bearer validtoken",
      },
    });
    expect(verifyAdminMutationOrigin(bearerPost)).toBe(true);
  });

  it("enforces sliding-window rate limits to stop brute-force PIN guessing and order flooding", () => {
    const t0 = 100_000;
    for (let i = 0; i < 6; i += 1) {
      const res = checkRateLimit({
        bucket: "loyalty-pin",
        key: "203.0.113.10:09171234567",
        maxRequests: 6,
        windowMs: 300_000,
        now: t0 + i * 1000,
      });
      expect(res.allowed).toBe(true);
    }

    const blocked = checkRateLimit({
      bucket: "loyalty-pin",
      key: "203.0.113.10:09171234567",
      maxRequests: 6,
      windowMs: 300_000,
      now: t0 + 10_000,
    });
    expect(blocked.allowed).toBe(false);

    // Allowed again after window expires
    const afterWindow = checkRateLimit({
      bucket: "loyalty-pin",
      key: "203.0.113.10:09171234567",
      maxRequests: 6,
      windowMs: 300_000,
      now: t0 + 305_000,
    });
    expect(afterWindow.allowed).toBe(true);
  });
});
