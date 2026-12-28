// Browser-local POS offline cache, chronological sync queue, parked orders, and session role state.
// Security note: Never persist admin tokens, passcodes, or Manager PINs here — only non-sensitive POS catalog/queue data.

import {
  computeCounterTicketPricing,
  DEFAULT_LOYALTY_SETTINGS,
  DEFAULT_PRESET_PROMOS,
  evaluateCouponPromotion,
  normalizePromoCode,
  resolveOrderLineUnitPrice,
  type CafeSnapshot,
  type Payment,
  type PosStaffRole,
  type Sale,
  type SaleLine,
} from "./shop";

const POS_SNAPSHOT_STORAGE_KEY = "roxpresso_pos_snapshot_v1";
const POS_OFFLINE_QUEUE_KEY = "roxpresso_pos_offline_queue_v1";
const POS_PARKED_ORDERS_KEY = "roxpresso_pos_parked_orders_v1";
const POS_SESSION_ROLE_KEY = "roxpresso_pos_role_v1";

export interface OfflineOrderLine {
  itemId: string;
  qty: number;
  size?: string | undefined;
  addons?: string[] | undefined;
}

export interface OfflineQueuedOrder {
  clientOrderId: string;
  createdAt: string;
  lines: OfflineOrderLine[];
  payment: Payment;
  paymentMethodId?: string | undefined;
  paymentMethod?: string | undefined;
  customer?: string | undefined;
  phone?: string | undefined;
  promoId?: string | undefined;
  promoCode?: string | undefined;
  manualDiscount?: number | undefined;
  manualDiscountReason?: string | undefined;
  cashReceived?: number | undefined;
  changeDue?: number | undefined;
  lastError?: string | undefined;
}

export interface ParkedOrderLine {
  key: string;
  itemId: string;
  qty: number;
  temperature?: "Hot" | "Iced" | "Bottle" | undefined;
  size?: string | undefined;
  sweetness?: "100%" | "75%" | "50%" | undefined;
  notes?: string | undefined;
}

export interface ParkedOrder {
  id: string;
  label: string;
  parkedAt: string;
  cashierName?: string | undefined;
  lines: ParkedOrderLine[];
  customerName?: string | undefined;
  customerKey?: string | undefined;
  promoId?: string | null | undefined;
  promoCode?: string | null | undefined;
}

export interface PosSessionRoleState {
  role: PosStaffRole;
  cashierName: string;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function generateOfflineOrderId(): string {
  let suffix = "";
  try {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(3);
      crypto.getRandomValues(bytes);
      suffix = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
        .join("")
        .toUpperCase()
        .slice(0, 4);
    }
  } catch {
    // Fallback below
  }
  if (!suffix) {
    suffix = Math.floor(Math.random() * 0xffff)
      .toString(16)
      .padStart(4, "0")
      .toUpperCase();
  }
  return `ROX-OFF-${Date.now()}-${suffix}`;
}

export function cachePosSnapshot(cafe: CafeSnapshot): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    // Store the catalog, ingredients, settings, basic customer balances, and recent sales for offline continuity.
    const compact: CafeSnapshot = {
      settings: cafe.settings,
      ingredients: cafe.ingredients,
      items: cafe.items,
      sales: cafe.sales.slice(0, 120),
      customers: (cafe.customers ?? []).slice(0, 400),
    };
    storage.setItem(POS_SNAPSHOT_STORAGE_KEY, JSON.stringify(compact));
  } catch {
    // Ignore quota limits
  }
}

export function loadCachedPosSnapshot(): CafeSnapshot | null {
  const storage = getStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(POS_SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CafeSnapshot> | null;
    if (!parsed || !parsed.settings || !Array.isArray(parsed.items)) {
      return null;
    }
    return {
      settings: parsed.settings,
      ingredients: Array.isArray(parsed.ingredients) ? parsed.ingredients : [],
      items: parsed.items,
      sales: Array.isArray(parsed.sales) ? parsed.sales : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
    };
  } catch {
    return null;
  }
}

export function loadOfflineOrderQueue(): OfflineQueuedOrder[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(POS_OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as OfflineQueuedOrder[])
      .filter(
        (entry) =>
          entry &&
          typeof entry.clientOrderId === "string" &&
          typeof entry.createdAt === "string" &&
          Array.isArray(entry.lines) &&
          entry.lines.length > 0,
      )
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  } catch {
    return [];
  }
}

function saveOfflineOrderQueue(queue: OfflineQueuedOrder[]): OfflineQueuedOrder[] {
  const sorted = [...queue].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(POS_OFFLINE_QUEUE_KEY, JSON.stringify(sorted));
    } catch {
      // Ignore quota errors
    }
  }
  return sorted;
}

export function enqueueOfflineOrder(order: OfflineQueuedOrder): OfflineQueuedOrder[] {
  const existing = loadOfflineOrderQueue();
  if (existing.some((o) => o.clientOrderId === order.clientOrderId)) {
    return existing;
  }
  return saveOfflineOrderQueue([...existing, order]);
}

export function removeOfflineOrder(clientOrderId: string): OfflineQueuedOrder[] {
  const existing = loadOfflineOrderQueue();
  return saveOfflineOrderQueue(existing.filter((o) => o.clientOrderId !== clientOrderId));
}

export function updateOfflineOrderError(
  clientOrderId: string,
  errorMessage: string | undefined,
): OfflineQueuedOrder[] {
  const existing = loadOfflineOrderQueue();
  return saveOfflineOrderQueue(
    existing.map((o) =>
      o.clientOrderId === clientOrderId ? { ...o, lastError: errorMessage } : o,
    ),
  );
}

/**
 * Builds an immediate local Sale object when recording an offline counter order
 * so the cashier gets an instant receipt, cash change calculation, and queue visibility.
 */
export function buildLocalOfflineSale(order: OfflineQueuedOrder, cafe: CafeSnapshot): Sale {
  const lines: SaleLine[] = order.lines.map((line) => {
    const item = cafe.items.find((i) => i.id === line.itemId);
    const unitPrice = item ? resolveOrderLineUnitPrice(item, line.size, line.addons) : 0;
    return {
      itemId: line.itemId,
      name: item?.name ?? "Item",
      qty: line.qty,
      price: unitPrice,
      size: line.size,
      addons: line.addons,
    };
  });

  const normalizedCoupon = order.promoCode?.trim() ? normalizePromoCode(order.promoCode) : "";
  const couponPromo = normalizedCoupon
    ? ((cafe.settings.promotions ?? []).find(
        (p) => normalizePromoCode(p.code) === normalizedCoupon,
      ) ?? null)
    : null;
  const couponEval = couponPromo
    ? evaluateCouponPromotion({
        promo: couponPromo,
        lines,
        items: cafe.items,
        homeContent: cafe.settings.homeContent,
        customerKey: order.phone ?? null,
        currency: cafe.settings.currency,
      })
    : null;

  const promo =
    !couponEval?.ok && order.promoId
      ? (DEFAULT_PRESET_PROMOS.find((p) => p.id === order.promoId) ?? null)
      : null;
  const pricing = computeCounterTicketPricing({
    lines,
    loyalty: cafe.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS,
    customer: null,
    redeemReward: false,
    promo,
    promoDiscountOverride: couponEval?.ok ? couponEval.discount : undefined,
    manualDiscount: order.manualDiscount,
  });

  // Use a deterministic local temporary number (last 4 digits of timestamp) so receipt printing works cleanly.
  const tempNumber = Number(String(Date.now()).slice(-4)) || 9001;

  return {
    id: order.clientOrderId,
    number: tempNumber,
    at: order.createdAt,
    lines,
    subtotal: pricing.subtotal,
    total: pricing.netTotal,
    payment: order.payment,
    paymentMethodId: order.paymentMethodId,
    paymentMethod: order.paymentMethod ?? order.payment,
    source: "counter",
    status: "done",
    customer: order.customer,
    phone: order.phone,
    promoLabel:
      pricing.promoDiscount > 0 ? (couponEval?.ok ? couponEval.label : promo?.label) : undefined,
    promoCode:
      pricing.promoDiscount > 0 && couponEval?.ok && couponPromo ? couponPromo.code : undefined,
    promoDiscount: pricing.promoDiscount > 0 ? pricing.promoDiscount : undefined,
    manualDiscount: pricing.manualDiscount > 0 ? pricing.manualDiscount : undefined,
    manualDiscountReason: pricing.manualDiscount > 0 ? order.manualDiscountReason : undefined,
    clientOrderId: order.clientOrderId,
    syncedOffline: true,
  };
}

export function loadParkedOrders(): ParkedOrder[] {
  const storage = getStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(POS_PARKED_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as ParkedOrder[]).filter(
      (p) => p && typeof p.id === "string" && Array.isArray(p.lines) && p.lines.length > 0,
    );
  } catch {
    return [];
  }
}

function saveParkedOrders(list: ParkedOrder[]): ParkedOrder[] {
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(POS_PARKED_ORDERS_KEY, JSON.stringify(list.slice(0, 30)));
    } catch {
      // Ignore quota errors
    }
  }
  return list.slice(0, 30);
}

export function saveParkedOrder(order: ParkedOrder): ParkedOrder[] {
  const existing = loadParkedOrders().filter((p) => p.id !== order.id);
  return saveParkedOrders([order, ...existing]);
}

export function removeParkedOrder(id: string): ParkedOrder[] {
  return saveParkedOrders(loadParkedOrders().filter((p) => p.id !== id));
}

export function loadPosSessionRole(): PosSessionRoleState {
  const fallback: PosSessionRoleState = { role: "owner", cashierName: "Barista 1" };
  const storage = getStorage();
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(POS_SESSION_ROLE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PosSessionRoleState> | null;
    const role: PosStaffRole = parsed?.role === "cashier" ? "cashier" : "owner";
    const cashierName =
      typeof parsed?.cashierName === "string" && parsed.cashierName.trim()
        ? parsed.cashierName.trim().slice(0, 40)
        : "Barista 1";
    return { role, cashierName };
  } catch {
    return fallback;
  }
}

export function savePosSessionRole(next: PosSessionRoleState): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(
      POS_SESSION_ROLE_KEY,
      JSON.stringify({
        role: next.role === "cashier" ? "cashier" : "owner",
        cashierName: next.cashierName.trim().slice(0, 40) || "Barista 1",
      }),
    );
  } catch {
    // Ignore storage errors
  }
}
