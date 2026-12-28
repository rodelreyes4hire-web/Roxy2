import { beforeEach, describe, expect, it } from "vitest";

import {
  GUEST_ORDER_PROOFS_KEY,
  LATEST_ORDER_KEY,
  SAVED_CUSTOMER_KEY,
  addGuestOrderProof,
  addRecentOrderId,
  clearAllGuestOrderHistory,
  clearSavedCustomerDetails,
  readAllLocalOrderSnapshots,
  readGuestOrderProofs,
  readOrderSnapshot,
  readRecentOrderIds,
  readSavedCustomerDetails,
  removeRecentOrderId,
  saveCustomerDetails,
  saveOrderSnapshot,
} from "@/lib/order-storage";
import type { PlacedOrder } from "@/lib/shop";

function makeOrder(id: string, number: number): PlacedOrder {
  return {
    id,
    number,
    at: new Date().toISOString(),
    total: 150,
    payment: "GCash",
    status: "new",
    lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 150 }],
  };
}

describe("order-storage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("tracks multiple active double orders without losing the first order", () => {
    const order1 = makeOrder("11111111-1111-4111-8111-111111111111", 101);
    const order2 = makeOrder("22222222-2222-4222-8222-222222222222", 102);

    saveOrderSnapshot(order1);
    addRecentOrderId(order1.id);

    saveOrderSnapshot(order2);
    const ids = addRecentOrderId(order2.id);

    expect(ids).toEqual([order2.id, order1.id]);
    expect(readRecentOrderIds()).toEqual([order2.id, order1.id]);
    expect(window.localStorage.getItem(LATEST_ORDER_KEY)).toBe(order2.id);
    expect(readOrderSnapshot(order1.id)?.number).toBe(101);
    expect(readOrderSnapshot(order2.id)?.number).toBe(102);

    const afterDismiss = removeRecentOrderId(order2.id);
    expect(afterDismiss).toEqual([order1.id]);
    expect(window.localStorage.getItem(LATEST_ORDER_KEY)).toBe(order1.id);
  });

  it("saves, updates, and clears remembered customer details locally", () => {
    expect(readSavedCustomerDetails()).toBeNull();

    const saved = saveCustomerDetails({ name: "  Bea Santos ", phone: "0917 123 4567" });
    expect(saved?.name).toBe("Bea Santos");
    expect(saved?.phone).toBe("09171234567");
    expect(window.localStorage.getItem(SAVED_CUSTOMER_KEY)).toBeTruthy();

    const loaded = readSavedCustomerDetails();
    expect(loaded?.name).toBe("Bea Santos");
    expect(loaded?.phone).toBe("09171234567");

    clearSavedCustomerDetails();
    expect(readSavedCustomerDetails()).toBeNull();
    expect(window.localStorage.getItem(SAVED_CUSTOMER_KEY)).toBeNull();
  });

  it("persists guest order proofs and wipes all order history on clear", () => {
    const order1 = makeOrder("11111111-1111-4111-8111-111111111111", 201);
    const order2 = makeOrder("22222222-2222-4222-8222-222222222222", 202);

    saveOrderSnapshot(order1);
    saveOrderSnapshot(order2);
    addRecentOrderId(order1.id);
    addGuestOrderProof({ id: order1.id, token: "token-one-1234567890" });
    addGuestOrderProof({ id: order2.id, token: "token-two-1234567890" });

    expect(readGuestOrderProofs()).toEqual([
      { id: order2.id, token: "token-two-1234567890" },
      { id: order1.id, token: "token-one-1234567890" },
    ]);
    expect(readAllLocalOrderSnapshots()).toHaveLength(2);

    clearAllGuestOrderHistory();
    expect(readGuestOrderProofs()).toEqual([]);
    expect(readRecentOrderIds()).toEqual([]);
    expect(readOrderSnapshot(order1.id)).toBeNull();
    expect(readOrderSnapshot(order2.id)).toBeNull();
    expect(window.localStorage.getItem(GUEST_ORDER_PROOFS_KEY)).toBeNull();
  });
});
