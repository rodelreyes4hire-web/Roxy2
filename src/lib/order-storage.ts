import { formatPhilippineMobileInput, normalizePhilippineMobile, type PlacedOrder } from "./shop";

export const LATEST_ORDER_KEY = "latest-order-id-v1";
export const SAVED_CUSTOMER_KEY = "roxpresso-customer-details-v1";
export const GUEST_ORDER_PROOFS_KEY = "roxpresso-guest-order-proofs-v1";
const RECENT_ORDERS_KEY = "recent-order-ids-v1";
const SNAPSHOT_PREFIX = "order-snapshot-v1:";
const SNAPSHOT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days for quick reorder fallback
const MAX_RECENT_ORDERS = 5;
const MAX_GUEST_PROOFS = 15;

interface StoredOrderSnapshot {
  order: PlacedOrder;
  savedAt: number;
}

export interface SavedCustomerDetails {
  name: string;
  phone: string;
  deliveryAddress?: string | undefined;
  deliveryLandmark?: string | undefined;
  updatedAt: number;
}

export interface GuestOrderProof {
  id: string;
  token: string;
}

export function readRecentOrderIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const rawList = window.localStorage.getItem(RECENT_ORDERS_KEY);
    const list: string[] = rawList
      ? (JSON.parse(rawList) as unknown[]).filter(
          (x): x is string => typeof x === "string" && x.length > 0,
        )
      : [];
    const legacyLatest = window.localStorage.getItem(LATEST_ORDER_KEY);
    if (legacyLatest && !list.includes(legacyLatest)) {
      list.unshift(legacyLatest);
    }
    return list.slice(0, MAX_RECENT_ORDERS);
  } catch {
    return [];
  }
}

export function addRecentOrderId(id: string): string[] {
  if (typeof window === "undefined" || !id) return [];
  try {
    const next = [id, ...readRecentOrderIds().filter((x) => x !== id)].slice(0, MAX_RECENT_ORDERS);
    window.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
    window.localStorage.setItem(LATEST_ORDER_KEY, id);
    return next;
  } catch {
    return [id];
  }
}

export function removeRecentOrderId(id: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const next = readRecentOrderIds().filter((x) => x !== id);
    window.localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
    const currentLatest = window.localStorage.getItem(LATEST_ORDER_KEY);
    if (currentLatest === id) {
      if (next[0]) {
        window.localStorage.setItem(LATEST_ORDER_KEY, next[0]);
      } else {
        window.localStorage.removeItem(LATEST_ORDER_KEY);
      }
    }
    return next;
  } catch {
    return [];
  }
}

export function saveOrderSnapshot(order: PlacedOrder): void {
  if (typeof window === "undefined" || !order.id) return;
  try {
    const withTimestamp: PlacedOrder = order.at
      ? order
      : { ...order, at: new Date().toISOString() };
    const payload: StoredOrderSnapshot = { order: withTimestamp, savedAt: Date.now() };
    window.localStorage.setItem(`${SNAPSHOT_PREFIX}${order.id}`, JSON.stringify(payload));
  } catch {
    // Ignore storage errors in restricted browsers.
  }
}

export function readOrderSnapshot(id: string): PlacedOrder | null {
  if (typeof window === "undefined" || !id) return null;
  try {
    const raw = window.localStorage.getItem(`${SNAPSHOT_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredOrderSnapshot>;
    if (!parsed.order || typeof parsed.savedAt !== "number") return null;
    if (Date.now() - parsed.savedAt > SNAPSHOT_TTL_MS) {
      window.localStorage.removeItem(`${SNAPSHOT_PREFIX}${id}`);
      return null;
    }
    return parsed.order;
  } catch {
    return null;
  }
}

export function readAllLocalOrderSnapshots(): PlacedOrder[] {
  if (typeof window === "undefined") return [];
  const seen = new Set<string>();
  const orders: PlacedOrder[] = [];
  const ids = [...readGuestOrderProofs().map((p) => p.id), ...readRecentOrderIds()];
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const snap = readOrderSnapshot(id);
    if (snap) orders.push(snap);
  }
  return orders.sort((a, b) => Date.parse(b.at ?? "") - Date.parse(a.at ?? ""));
}

export function readSavedCustomerDetails(): SavedCustomerDetails | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SAVED_CUSTOMER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCustomerDetails>;
    const name = typeof parsed.name === "string" ? parsed.name.trim() : "";
    const rawPhone = typeof parsed.phone === "string" ? parsed.phone.trim() : "";
    const phone = rawPhone
      ? (normalizePhilippineMobile(rawPhone) ?? formatPhilippineMobileInput(rawPhone))
      : "";
    const deliveryAddress =
      typeof parsed.deliveryAddress === "string" ? parsed.deliveryAddress.trim().slice(0, 260) : "";
    const deliveryLandmark =
      typeof parsed.deliveryLandmark === "string"
        ? parsed.deliveryLandmark.trim().slice(0, 160)
        : "";
    if (!name && !phone) return null;
    return {
      name: name.slice(0, 60),
      phone: phone.slice(0, 20),
      ...(deliveryAddress ? { deliveryAddress } : {}),
      ...(deliveryLandmark ? { deliveryLandmark } : {}),
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveCustomerDetails(details: {
  name: string;
  phone: string;
  deliveryAddress?: string | undefined;
  deliveryLandmark?: string | undefined;
}): SavedCustomerDetails | null {
  if (typeof window === "undefined") return null;
  const cleanName = details.name.trim().slice(0, 60);
  const rawPhone = details.phone.trim();
  const cleanPhone = rawPhone
    ? (normalizePhilippineMobile(rawPhone) ?? formatPhilippineMobileInput(rawPhone)).slice(0, 20)
    : "";
  const cleanAddress = details.deliveryAddress?.trim().slice(0, 260) || "";
  const cleanLandmark = details.deliveryLandmark?.trim().slice(0, 160) || "";
  if (!cleanName && !cleanPhone) {
    clearSavedCustomerDetails();
    return null;
  }
  const record: SavedCustomerDetails = {
    name: cleanName,
    phone: cleanPhone,
    ...(cleanAddress ? { deliveryAddress: cleanAddress } : {}),
    ...(cleanLandmark ? { deliveryLandmark: cleanLandmark } : {}),
    updatedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(SAVED_CUSTOMER_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage errors in restricted browsers.
  }
  return record;
}

export function clearSavedCustomerDetails(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SAVED_CUSTOMER_KEY);
  } catch {
    // Ignore storage errors in restricted browsers.
  }
}

export function readGuestOrderProofs(): GuestOrderProof[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_ORDER_PROOFS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const list: GuestOrderProof[] = [];
    for (const item of parsed) {
      if (
        item &&
        typeof item === "object" &&
        typeof (item as { id?: unknown }).id === "string" &&
        typeof (item as { token?: unknown }).token === "string"
      ) {
        const id = (item as { id: string }).id.trim();
        const token = (item as { token: string }).token.trim();
        if (id && token && !seen.has(id)) {
          seen.add(id);
          list.push({ id, token });
          if (list.length >= MAX_GUEST_PROOFS) break;
        }
      }
    }
    return list;
  } catch {
    return [];
  }
}

export function addGuestOrderProof(proof: GuestOrderProof): GuestOrderProof[] {
  if (typeof window === "undefined" || !proof.id || !proof.token) return [];
  try {
    const next = [
      { id: proof.id.trim(), token: proof.token.trim() },
      ...readGuestOrderProofs().filter((p) => p.id !== proof.id.trim()),
    ].slice(0, MAX_GUEST_PROOFS);
    window.localStorage.setItem(GUEST_ORDER_PROOFS_KEY, JSON.stringify(next));
    return next;
  } catch {
    return [proof];
  }
}

export function clearAllGuestOrderHistory(): void {
  if (typeof window === "undefined") return;
  try {
    const ids = new Set<string>([
      ...readRecentOrderIds(),
      ...readGuestOrderProofs().map((p) => p.id),
    ]);
    for (const id of ids) {
      window.localStorage.removeItem(`${SNAPSHOT_PREFIX}${id}`);
    }
    window.localStorage.removeItem(GUEST_ORDER_PROOFS_KEY);
    window.localStorage.removeItem(RECENT_ORDERS_KEY);
    window.localStorage.removeItem(LATEST_ORDER_KEY);
  } catch {
    // Ignore storage errors in restricted browsers.
  }
}
