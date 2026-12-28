import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { OrdersTab } from "@/components/staff/OrdersTab";
import { CASHIER_ALLOWED_TABS, isTabAllowedForRole } from "@/components/staff/StaffNavigation";
import {
  mockCreateSale,
  mockReadCafe,
  mockResetExamples,
  mockSetOrderStatus,
} from "@/lib/cafe-mock.server";
import {
  enqueueOfflineOrder,
  generateOfflineOrderId,
  loadOfflineOrderQueue,
  loadParkedOrders,
  removeOfflineOrder,
  removeParkedOrder,
  saveParkedOrder,
} from "@/lib/pos-offline";
import {
  appendPosAuditLog,
  buildAuditActionLabel,
  createManagerPinRecord,
  emptyStoredPosOpsData,
  isValidManagerPin,
  verifyManagerPinAgainstStore,
} from "@/lib/pos-security.server";
import {
  DEFAULT_LOYALTY_SETTINGS,
  computeCounterTicketPricing,
  type CafeSnapshot,
  type LoyaltyCustomer,
  type Sale,
} from "@/lib/shop";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children?: React.ReactNode; [k: string]: unknown }) => (
    <a {...props}>{children}</a>
  ),
}));

beforeEach(() => {
  mockResetExamples();
  window.localStorage.clear();
});

describe("Pillar 1: Automated capped reward redemption & void reversal", () => {
  test("applies capped credit (₱95 cap on ₱135 drink leaves ₱40 due) and prevents double-dipping", () => {
    const eligibleMember: LoyaltyCustomer = {
      phone: "09171234567",
      name: "Migs",
      stamps: 8,
      points: 200,
      rewardsRedeemed: 0,
      totalSpent: 1200,
      ordersCount: 8,
      lastVisitAt: new Date().toISOString(),
    };

    const stampsPricing = computeCounterTicketPricing({
      lines: [{ itemId: "iced-matcha", name: "Iced Matcha", qty: 1, price: 135 }],
      loyalty: {
        ...DEFAULT_LOYALTY_SETTINGS,
        enabled: true,
        mode: "stamps",
        stampsNeeded: 8,
        maxRewardValue: 95,
      },
      customer: eligibleMember,
      redeemReward: true,
    });

    expect(stampsPricing.rewardEligible).toBe(true);
    expect(stampsPricing.rewardDiscount).toBe(95);
    expect(stampsPricing.netTotal).toBe(40);
    // No double-dipping: the 1 redeemed drink does not earn a new stamp
    expect(stampsPricing.earnedStamps).toBe(0);
    // Points earned only from the net cash paid (₱40 / 10 = 4), NOT from ₱135 (13)
    expect(stampsPricing.earnedPoints).toBe(4);

    // When a second drink is on the same ticket, only the non-redeemed drink earns a stamp
    const twoDrinkPricing = computeCounterTicketPricing({
      lines: [{ itemId: "iced-matcha", name: "Iced Matcha", qty: 2, price: 135 }],
      loyalty: {
        ...DEFAULT_LOYALTY_SETTINGS,
        enabled: true,
        mode: "stamps",
        stampsNeeded: 8,
        maxRewardValue: 95,
      },
      customer: eligibleMember,
      redeemReward: true,
    });
    expect(twoDrinkPricing.rewardDiscount).toBe(95);
    expect(twoDrinkPricing.netTotal).toBe(175);
    expect(twoDrinkPricing.earnedStamps).toBe(1);
    expect(twoDrinkPricing.earnedPoints).toBe(17);
  });

  test("caps discount to the drink price when drink is cheaper than maxRewardValue", () => {
    const eligibleMember: LoyaltyCustomer = {
      phone: "09171234567",
      name: "Migs",
      stamps: 10,
      points: 100,
      rewardsRedeemed: 0,
      totalSpent: 800,
      ordersCount: 10,
      lastVisitAt: new Date().toISOString(),
    };

    const pricing = computeCounterTicketPricing({
      lines: [{ itemId: "americano", name: "Americano", qty: 1, price: 80 }],
      loyalty: { ...DEFAULT_LOYALTY_SETTINGS, maxRewardValue: 95 },
      customer: eligibleMember,
      redeemReward: true,
    });

    expect(pricing.rewardDiscount).toBe(80);
    expect(pricing.netTotal).toBe(0);
    expect(pricing.earnedPoints).toBe(0);
    expect(pricing.earnedStamps).toBe(0);
  });

  test("blocks partial redemption when customer is below threshold", () => {
    const partialMember: LoyaltyCustomer = {
      phone: "09170000001",
      name: "Ria",
      stamps: 5,
      points: 40,
      rewardsRedeemed: 0,
      totalSpent: 500,
      ordersCount: 5,
      lastVisitAt: new Date().toISOString(),
    };

    const pricing = computeCounterTicketPricing({
      lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 135 }],
      loyalty: { ...DEFAULT_LOYALTY_SETTINGS, mode: "stamps", stampsNeeded: 8, maxRewardValue: 95 },
      customer: partialMember,
      redeemReward: true,
    });

    expect(pricing.rewardEligible).toBe(false);
    expect(pricing.rewardDiscount).toBe(0);
    expect(pricing.netTotal).toBe(135);
  });

  test("deducts reward on counter checkout and reverses redeemed + earned balances idempotently on void", () => {
    // Seeded member Migs (09185550199) starts with 8 stamps
    const before = mockReadCafe().customers?.find((c) => c.phone === "09185550199");
    expect(before).toBeDefined();
    const initialStamps = before!.stamps;
    const initialPoints = before!.points;
    const initialRedeemed = before!.rewardsRedeemed;
    expect(initialStamps).toBeGreaterThanOrEqual(8);

    // Spanish Latte costs ₱150 (or >= ₱95) -> capped at ₱95 reward credit
    const sale = mockCreateSale({
      lines: [{ itemId: "spanish-latte", qty: 1 }],
      payment: "Cash",
      phone: "09185550199",
      customer: "Migs",
      redeemFree: true,
    });

    expect(sale.rewardDiscount).toBeGreaterThan(0);
    expect(sale.rewardDiscount).toBeLessThanOrEqual(95);
    expect(sale.total).toBe((sale.subtotal ?? 0) - (sale.rewardDiscount ?? 0));
    expect(sale.rewardStampsDeducted).toBe(8);

    const afterPay = mockReadCafe().customers?.find((c) => c.phone === "09185550199");
    expect(afterPay!.stamps).toBe(initialStamps - 8);
    expect(afterPay!.rewardsRedeemed).toBe(initialRedeemed + 1);

    // Voiding the paid order automatically refunds the redeemed stamps and reverses earned points
    const voided = mockSetOrderStatus({ id: sale.id, status: "voided", note: "Wrong milk" });
    expect(voided?.status).toBe("voided");
    expect(voided?.rewardReversed).toBe(true);

    const afterVoid = mockReadCafe().customers?.find((c) => c.phone === "09185550199");
    expect(afterVoid!.stamps).toBe(initialStamps);
    expect(afterVoid!.points).toBe(initialPoints);
    expect(afterVoid!.rewardsRedeemed).toBe(initialRedeemed);

    // Re-voiding the same order must NOT double-refund stamps
    mockSetOrderStatus({ id: sale.id, status: "voided", note: "Duplicate click" });
    const afterSecondVoid = mockReadCafe().customers?.find((c) => c.phone === "09185550199");
    expect(afterSecondVoid!.stamps).toBe(initialStamps);
    expect(afterSecondVoid!.rewardsRedeemed).toBe(initialRedeemed);
  });
});

describe("Pillar 2: Role-based permissions, Manager PIN override & permanent audit log", () => {
  test("hashes Manager PINs with scrypt, verifies matching PINs, and rejects invalid/wrong PINs", () => {
    expect(isValidManagerPin("1234")).toBe(true);
    expect(isValidManagerPin("482910")).toBe(true);
    expect(isValidManagerPin("123")).toBe(false);
    expect(isValidManagerPin("1234567")).toBe(false);
    expect(isValidManagerPin("12ab")).toBe(false);

    const store = emptyStoredPosOpsData();
    const emptyCheck = verifyManagerPinAgainstStore(store, "2468");
    expect(emptyCheck.ok).toBe(false);
    if (!emptyCheck.ok) {
      expect(emptyCheck.needsPinSetup).toBe(true);
    }

    const created = createManagerPinRecord({ name: "Rodel (Owner)", pin: "246810" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    // Hash must never store raw PIN plaintext
    expect(created.record.hash).not.toContain("246810");
    store.managerPins.push(created.record);

    const wrong = verifyManagerPinAgainstStore(store, "999999");
    expect(wrong.ok).toBe(false);

    const valid = verifyManagerPinAgainstStore(store, "246810");
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.manager.name).toBe("Rodel (Owner)");
    }
  });

  test("appends permanent audit logs with Timestamp, Action, Cashier, Approving Manager & Reason", () => {
    const store = emptyStoredPosOpsData();
    const entry = appendPosAuditLog(store, {
      action: "void_order",
      actionLabel: buildAuditActionLabel({ action: "void_order", orderNumber: 1042 }),
      cashierOnDuty: "Barista Ana",
      approvingManager: "Rodel (Owner)",
      reason: "Wrong milk",
      orderId: "sale-1042",
      orderNumber: 1042,
      amount: 155,
    });

    expect(entry.actionLabel).toBe("Void Order #1042");
    expect(entry.cashierOnDuty).toBe("Barista Ana");
    expect(entry.approvingManager).toBe("Rodel (Owner)");
    expect(entry.reason).toBe("Wrong milk");
    expect(Date.parse(entry.at)).not.toBeNaN();
    expect(store.auditLogs).toHaveLength(1);
  });

  test("restricts Barista/Cashier mode to Till & Orders and hides COGS, Reports, Menu & Settings", () => {
    expect(CASHIER_ALLOWED_TABS).toContain("till");
    expect(CASHIER_ALLOWED_TABS).toContain("orders");
    expect(isTabAllowedForRole("till", "cashier")).toBe(true);
    expect(isTabAllowedForRole("orders", "cashier")).toBe(true);
    expect(isTabAllowedForRole("costs", "cashier")).toBe(false);
    expect(isTabAllowedForRole("sales", "cashier")).toBe(false);
    expect(isTabAllowedForRole("menu", "cashier")).toBe(false);
    expect(isTabAllowedForRole("stock", "cashier")).toBe(false);
    expect(isTabAllowedForRole("settings", "cashier")).toBe(false);
    expect(isTabAllowedForRole("costs", "owner")).toBe(true);
  });
});

describe("Pillar 3: Offline mode, chronological queue & idempotent auto-sync", () => {
  test("generates unique ROX-OFF IDs and sorts pending offline queue chronologically", () => {
    const id1 = generateOfflineOrderId();
    const id2 = generateOfflineOrderId();
    expect(id1.startsWith("ROX-OFF-")).toBe(true);
    expect(id2.startsWith("ROX-OFF-")).toBe(true);
    expect(id1).not.toBe(id2);

    enqueueOfflineOrder({
      clientOrderId: "ROX-OFF-LATER",
      createdAt: "2026-12-26T10:05:00.000Z",
      lines: [{ itemId: "americano", qty: 1 }],
      payment: "Cash",
    });
    enqueueOfflineOrder({
      clientOrderId: "ROX-OFF-EARLIER",
      createdAt: "2026-12-26T10:01:00.000Z",
      lines: [{ itemId: "spanish-latte", qty: 1 }],
      payment: "GCash",
    });

    const queue = loadOfflineOrderQueue();
    expect(queue.map((q) => q.clientOrderId)).toEqual(["ROX-OFF-EARLIER", "ROX-OFF-LATER"]);

    removeOfflineOrder("ROX-OFF-EARLIER");
    expect(loadOfflineOrderQueue().map((q) => q.clientOrderId)).toEqual(["ROX-OFF-LATER"]);
  });

  test("server sync is idempotent by clientOrderId (never creates duplicate orders)", () => {
    const clientOrderId = "ROX-OFF-1703600000000-ABCD";
    const first = mockCreateSale({
      lines: [{ itemId: "spanish-latte", qty: 1 }],
      payment: "Cash",
      clientOrderId,
      syncedOffline: true,
      at: "2026-12-26T09:15:00.000Z",
    });
    const countAfterFirst = mockReadCafe().sales.length;

    const retry = mockCreateSale({
      lines: [{ itemId: "spanish-latte", qty: 1 }],
      payment: "Cash",
      clientOrderId,
      syncedOffline: true,
      at: "2026-12-26T09:15:00.000Z",
    });

    expect(retry.id).toBe(first.id);
    expect(retry.number).toBe(first.number);
    expect(mockReadCafe().sales.length).toBe(countAfterFirst);
  });

  test("parks and resumes orders cleanly in browser storage", () => {
    saveParkedOrder({
      id: "park-1",
      label: "Table 3 · Iced Latte",
      parkedAt: new Date().toISOString(),
      lines: [{ key: "k1", itemId: "spanish-latte", qty: 2, temperature: "Iced" }],
    });
    expect(loadParkedOrders()).toHaveLength(1);
    removeParkedOrder("park-1");
    expect(loadParkedOrders()).toHaveLength(0);
  });
});

describe("Counter POS orders visibility on the Orders panel", () => {
  test("live counter POS sales enter the barista queue with status 'new', while backdated/offline-synced stay 'done'", () => {
    const liveCounterSale = mockCreateSale({
      lines: [{ itemId: "americano", qty: 1 }],
      payment: "GCash",
      customer: "Walk-in Juan",
    });
    expect(liveCounterSale.source).toBe("counter");
    expect(liveCounterSale.status).toBe("new");

    const backdatedSale = mockCreateSale({
      lines: [{ itemId: "americano", qty: 1 }],
      payment: "Cash",
      at: "2026-12-20T09:00:00.000Z",
    });
    expect(backdatedSale.status).toBe("done");

    const offlineSyncedSale = mockCreateSale({
      lines: [{ itemId: "americano", qty: 1 }],
      payment: "Cash",
      clientOrderId: "ROX-OFF-1703600001111-EF01",
      syncedOffline: true,
    });
    expect(offlineSyncedSale.status).toBe("done");
  });

  test("OrdersTab displays both live and completed Counter POS orders alongside Online orders", () => {
    const baseCafe = mockReadCafe();
    const livePosOrder: Sale = {
      id: "pos-1038",
      number: 1038,
      at: new Date().toISOString(),
      lines: [{ itemId: "americano", name: "Americano", qty: 1, price: 155, size: "500ml" }],
      total: 155,
      payment: "GCash",
      source: "counter",
      status: "new",
      customer: "Walk-in Alex",
    };
    const completedPosOrder: Sale = {
      id: "pos-1037",
      number: 1037,
      at: new Date(Date.now() - 60_000).toISOString(),
      lines: [{ itemId: "americano", name: "Americano", qty: 1, price: 155, size: "500ml" }],
      total: 155,
      payment: "GCash",
      source: "counter",
      status: "done",
    };

    const cafe: CafeSnapshot = {
      ...baseCafe,
      sales: [livePosOrder, completedPosOrder],
    };

    render(
      <OrdersTab
        cafe={cafe}
        busy={false}
        onToggleShopOpen={() => {}}
        onChangeStatus={() => {}}
        onVerifyPayment={() => {}}
        onDeleteOrder={() => {}}
      />,
    );

    // Live Counter POS order #1038 appears in the active Live Order Queue
    expect(screen.getByText("#1038")).toBeInTheDocument();
    expect(screen.getByText(/Walk-in Alex/)).toBeInTheDocument();
    // Completed Counter POS order #1037 appears under Completed & picked up recently
    expect(screen.getByText("#1037")).toBeInTheDocument();
    // Channel filter button for Counter POS is present
    expect(screen.getByRole("button", { name: /^Counter POS/i })).toBeInTheDocument();
    expect(screen.getAllByText("Counter POS").length).toBeGreaterThanOrEqual(2);
  });
});
