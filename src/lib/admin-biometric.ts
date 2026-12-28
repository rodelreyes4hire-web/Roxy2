/**
 * Client-side W3C WebAuthn (Platform Biometrics / Fingerprint / Face ID) helper for Admin Login.
 *
 * Security notes:
 * - Only non-secret device metadata (the public credential ID and auto-login preference) is stored
 *   in localStorage. Session tokens are NEVER stored in localStorage.
 * - All cryptographic verification happens on the server via single-use random challenges.
 */

const BIOMETRIC_PREF_KEY = "roxpresso_admin_biometric_v1";

export interface LocalBiometricPreference {
  credentialId: string;
  label: string;
  autoLoginOnMobile: boolean;
  enrolledAt: string;
}

export function isWebAuthnSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.PublicKeyCredential !== "undefined" &&
    typeof navigator !== "undefined" &&
    typeof navigator.credentials !== "undefined"
  );
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  if (!isWebAuthnSupported()) return false;
  try {
    if (
      typeof window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable === "function"
    ) {
      return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    }
    return true;
  } catch {
    return false;
  }
}

export function isMobileViewportOrTouch(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors in test environments
  }
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
}

export function loadLocalBiometricPreference(): LocalBiometricPreference | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(BIOMETRIC_PREF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalBiometricPreference>;
    if (typeof parsed.credentialId !== "string" || !parsed.credentialId.trim()) return null;
    return {
      credentialId: parsed.credentialId,
      label: typeof parsed.label === "string" && parsed.label ? parsed.label : "This device",
      autoLoginOnMobile: parsed.autoLoginOnMobile !== false,
      enrolledAt:
        typeof parsed.enrolledAt === "string" && parsed.enrolledAt
          ? parsed.enrolledAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function saveLocalBiometricPreference(pref: LocalBiometricPreference | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!pref) {
      window.localStorage.removeItem(BIOMETRIC_PREF_KEY);
    } else {
      window.localStorage.setItem(BIOMETRIC_PREF_KEY, JSON.stringify(pref));
    }
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

export function setLocalBiometricAutoLogin(enabled: boolean): LocalBiometricPreference | null {
  const existing = loadLocalBiometricPreference();
  if (!existing) return null;
  const next: LocalBiometricPreference = { ...existing, autoLoginOnMobile: enabled };
  saveLocalBiometricPreference(next);
  return next;
}

export function bufferToBase64Url(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padded =
    base64Url.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (base64Url.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function guessDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Mobile device";
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone (Face ID / Touch ID)";
  if (/iPad/i.test(ua)) return "iPad (Biometrics)";
  if (/Android/i.test(ua)) return "Android Fingerprint";
  if (/Macintosh/i.test(ua)) return "Mac (Touch ID)";
  if (/Windows/i.test(ua)) return "Windows Hello";
  return "This device";
}

export interface PasskeyEnrollmentPayload {
  credentialId: string;
  publicKeySpki: string;
  algorithm: number;
  label: string;
}

export async function createDevicePasskey(options: {
  challenge: string;
  rpName: string;
  userName: string;
  userId: string;
  excludeCredentialIds?: string[];
  label?: string;
}): Promise<{ ok: true; payload: PasskeyEnrollmentPayload } | { ok: false; reason: string }> {
  if (!isWebAuthnSupported()) {
    return {
      ok: false,
      reason: "Biometric login is not supported in this browser.",
    };
  }

  try {
    const publicKey: PublicKeyCredentialCreationOptions = {
      challenge: toArrayBuffer(base64UrlToUint8Array(options.challenge)),
      rp: {
        name: options.rpName,
        id: window.location.hostname,
      },
      user: {
        id: toArrayBuffer(new TextEncoder().encode(options.userId)),
        name: options.userName,
        displayName: options.userName,
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 }, // ES256 (P-256 ECDSA)
        { type: "public-key", alg: -257 }, // RS256 (RSA)
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred",
      },
      excludeCredentials: (options.excludeCredentialIds ?? []).map((id) => ({
        type: "public-key" as const,
        id: toArrayBuffer(base64UrlToUint8Array(id)),
      })),
      timeout: 60_000,
      attestation: "none",
    };

    const cred = (await navigator.credentials.create({
      publicKey,
    })) as PublicKeyCredential | null;

    if (!cred) {
      return { ok: false, reason: "Fingerprint enrollment was cancelled." };
    }

    const response = cred.response as AuthenticatorAttestationResponse;
    const spki = typeof response.getPublicKey === "function" ? response.getPublicKey() : null;
    const alg =
      typeof response.getPublicKeyAlgorithm === "function" ? response.getPublicKeyAlgorithm() : -7;

    if (!spki) {
      return {
        ok: false,
        reason: "Your browser could not export the passkey public key. Try Chrome or Safari.",
      };
    }

    return {
      ok: true,
      payload: {
        credentialId: bufferToBase64Url(cred.rawId),
        publicKeySpki: bufferToBase64Url(spki),
        algorithm: alg,
        label: options.label?.trim() || guessDeviceLabel(),
      },
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError") {
      return {
        ok: false,
        reason:
          "Fingerprint prompt was cancelled or blocked. If you are inside an embedded preview, open the site directly in your mobile browser.",
      };
    }
    if (name === "InvalidStateError") {
      return {
        ok: false,
        reason: "This device is already registered for fingerprint login.",
      };
    }
    return {
      ok: false,
      reason:
        err instanceof Error && err.message
          ? err.message
          : "Could not register fingerprint login on this device.",
    };
  }
}

export interface PasskeyAssertionPayload {
  credentialId: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
}

export async function requestDevicePasskeyAssertion(options: {
  challenge: string;
  allowCredentialIds: string[];
}): Promise<
  { ok: true; payload: PasskeyAssertionPayload } | { ok: false; cancelled: boolean; reason: string }
> {
  if (!isWebAuthnSupported()) {
    return {
      ok: false,
      cancelled: false,
      reason: "Biometric login is not supported in this browser.",
    };
  }

  try {
    const publicKey: PublicKeyCredentialRequestOptions = {
      challenge: toArrayBuffer(base64UrlToUint8Array(options.challenge)),
      rpId: window.location.hostname,
      allowCredentials: options.allowCredentialIds.map((id) => ({
        type: "public-key" as const,
        id: toArrayBuffer(base64UrlToUint8Array(id)),
      })),
      userVerification: "required",
      timeout: 60_000,
    };

    const cred = (await navigator.credentials.get({
      publicKey,
    })) as PublicKeyCredential | null;

    if (!cred) {
      return {
        ok: false,
        cancelled: true,
        reason: "Fingerprint verification was cancelled.",
      };
    }

    const response = cred.response as AuthenticatorAssertionResponse;
    return {
      ok: true,
      payload: {
        credentialId: bufferToBase64Url(cred.rawId),
        authenticatorData: bufferToBase64Url(response.authenticatorData),
        clientDataJSON: bufferToBase64Url(response.clientDataJSON),
        signature: bufferToBase64Url(response.signature),
      },
    };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "NotAllowedError" || name === "AbortError") {
      return {
        ok: false,
        cancelled: true,
        reason: "Fingerprint prompt was dismissed. Tap the button below to try again.",
      };
    }
    return {
      ok: false,
      cancelled: false,
      reason:
        err instanceof Error && err.message
          ? err.message
          : "Could not verify fingerprint on this device.",
    };
  }
}
