// In-memory Bearer token holder for admin sessions (intentionally never persisted in localStorage/sessionStorage).

export const ADMIN_AUTH_REQUIRED_CODE = "ADMIN_AUTH_REQUIRED";

let adminToken: string | null = null;
const listeners = new Set<() => void>();

export function getAdminToken(): string | null {
  return adminToken;
}

export function setAdminToken(token: string | null): void {
  if (adminToken === token) return;
  adminToken = token;
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeAdminToken(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
