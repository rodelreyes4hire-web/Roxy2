import { describe, expect, it } from "vitest";

import { mockCreateSale, mockReadCafe, mockUpdateSettings } from "@/lib/cafe-mock.server";
import {
  evaluateCouponPromotion,
  getPromotionStatus,
  normalizePromoCode,
  type MenuItem,
  type Promotion,
} from "@/lib/shop";

const sampleItems: MenuItem[] = [
  {
    id: "latte",
    name: "Iced Latte",
    category: "Coffee",
    price: 150,
    recipe: [],
    online: true,
  },
  {
    id: "matcha",
    name: "Matcha Latte",
    category: "Non-Coffee",
    price: 170,
    recipe: [],
    online: true,
  },
  {
    id: "croissant",
    name: "Butter Croissant",
    category: "Pastries",
    price: 110,
    recipe: [],
    online: true,
  },
];

function makePromo(overrides: Partial<Promotion> = {}): Promotion {
  const now = new Date().toISOString();
  return {
    id: "promo-1",
    name: "Summer Sale 10% Off",
    code: "SUMMER2026",
    type: "percent",
    value: 10,
    appliesTo: "order",
    priority: 0,
    active: true,
    usedCount: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("promotions engine", () => {
  it("calculates percentage off with optional max discount cap", () => {
    const promo = makePromo({ value: 25, maxDiscount: 50 });
    const res = evaluateCouponPromotion({
      promo,
      lines: [
        { itemId: "latte", qty: 2, price: 150 }, // 300 -> 25% = 75 -> capped at 50
      ],
      items: sampleItems,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.discount).toBe(50);
    }
  });

  it("calculates fixed amount off and enforces minimum purchase", () => {
    const promo = makePromo({
      code: "SAVE50",
      type: "fixed",
      value: 50,
      minPurchase: 250,
    });

    const tooSmall = evaluateCouponPromotion({
      promo,
      lines: [{ itemId: "latte", qty: 1, price: 150 }],
      items: sampleItems,
    });
    expect(tooSmall.ok).toBe(false);
    if (!tooSmall.ok) {
      expect(tooSmall.reason).toContain("minimum purchase");
    }

    const ok = evaluateCouponPromotion({
      promo,
      lines: [{ itemId: "latte", qty: 2, price: 150 }],
      items: sampleItems,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.discount).toBe(50);
    }
  });

  it("calculates Buy 2 Get 1 Free discounting the cheapest qualifying unit", () => {
    const promo = makePromo({
      code: "B2G1",
      type: "bogo",
      value: 100,
      buyQty: 2,
      getQty: 1,
    });

    const notEnough = evaluateCouponPromotion({
      promo,
      lines: [{ itemId: "latte", qty: 2, price: 150 }],
      items: sampleItems,
    });
    expect(notEnough.ok).toBe(false);

    const eligible = evaluateCouponPromotion({
      promo,
      lines: [
        { itemId: "matcha", qty: 1, price: 170 },
        { itemId: "latte", qty: 1, price: 150 },
        { itemId: "croissant", qty: 1, price: 110 },
      ],
      items: sampleItems,
    });
    expect(eligible.ok).toBe(true);
    if (eligible.ok) {
      expect(eligible.discount).toBe(110);
    }
  });

  it("targets specific categories and specific menu items", () => {
    const catPromo = makePromo({
      code: "COFFEE20",
      type: "percent",
      value: 20,
      appliesTo: "categories",
      categoryNames: ["Coffee"],
    });
    const catRes = evaluateCouponPromotion({
      promo: catPromo,
      lines: [
        { itemId: "latte", qty: 1, price: 150 },
        { itemId: "croissant", qty: 1, price: 110 },
      ],
      items: sampleItems,
    });
    expect(catRes.ok).toBe(true);
    if (catRes.ok) {
      expect(catRes.eligibleSubtotal).toBe(150);
      expect(catRes.discount).toBe(30);
    }

    const itemPromo = makePromo({
      code: "MATCHA30",
      type: "fixed",
      value: 30,
      appliesTo: "items",
      itemIds: ["matcha"],
    });
    const noMatch = evaluateCouponPromotion({
      promo: itemPromo,
      lines: [{ itemId: "latte", qty: 1, price: 150 }],
      items: sampleItems,
    });
    expect(noMatch.ok).toBe(false);
  });

  it("auto-refuses expired, paused, scheduled, and over-limit promotions and supports reuse when endDate moves forward", () => {
    const fixedNow = new Date(2026, 6, 15, 12, 0, 0); // 2026-07-15

    const expired = makePromo({ endDate: "2026-07-10", active: true });
    expect(getPromotionStatus(expired, fixedNow)).toBe("expired");
    const expiredRes = evaluateCouponPromotion({
      promo: expired,
      lines: [{ itemId: "latte", qty: 1, price: 150 }],
      items: sampleItems,
      now: fixedNow,
    });
    expect(expiredRes.ok).toBe(false);

    // Moving the end date forward and keeping active = true makes it active again
    const reused = { ...expired, endDate: "2026-07-30", active: true };
    expect(getPromotionStatus(reused, fixedNow)).toBe("active");

    const paused = makePromo({ active: false });
    expect(getPromotionStatus(paused, fixedNow)).toBe("paused");

    const scheduled = makePromo({ startDate: "2026-07-20", active: true });
    expect(getPromotionStatus(scheduled, fixedNow)).toBe("scheduled");

    const maxed = makePromo({ usageLimit: 5, usedCount: 5 });
    expect(getPromotionStatus(maxed, fixedNow)).toBe("limit_reached");
  });

  it("enforces per-customer usage limits", () => {
    const promo = makePromo({
      code: "ONCEONLY",
      perCustomerLimit: 1,
      usedByCustomer: { "09171234567": 1 },
    });

    const missingCust = evaluateCouponPromotion({
      promo,
      lines: [{ itemId: "latte", qty: 1, price: 150 }],
      items: sampleItems,
      customerKey: null,
    });
    expect(missingCust.ok).toBe(false);

    const alreadyUsed = evaluateCouponPromotion({
      promo,
      lines: [{ itemId: "latte", qty: 1, price: 150 }],
      items: sampleItems,
      customerKey: "0917-123-4567",
    });
    expect(alreadyUsed.ok).toBe(false);

    const freshCust = evaluateCouponPromotion({
      promo,
      lines: [{ itemId: "latte", qty: 1, price: 150 }],
      items: sampleItems,
      customerKey: "09179998888",
    });
    expect(freshCust.ok).toBe(true);
  });

  it("validates coupon codes server-side on mockCreateSale and increments usedCount", () => {
    const initial = mockReadCafe();
    const firstItem = initial.items[0];
    expect(firstItem).toBeDefined();

    const testCode = normalizePromoCode("TESTPROMO10");
    const testPromo = makePromo({
      id: "promo-server-test",
      name: "Test Promo 10%",
      code: testCode,
      type: "percent",
      value: 10,
      usageLimit: 1,
      usedCount: 0,
    });

    const prevPromos = initial.settings.promotions ?? [];
    mockUpdateSettings({ promotions: [...prevPromos, testPromo] });

    try {
      const sale = mockCreateSale({
        lines: [{ itemId: firstItem.id, qty: 1 }],
        payment: "Cash",
        promoCode: "testpromo10",
      });

      expect(sale.promoCode).toBe(testCode);
      expect(sale.promoDiscount).toBeGreaterThan(0);
      expect(sale.total).toBeLessThan(sale.subtotal ?? firstItem.price + 1);

      const after = mockReadCafe();
      const updatedPromo = after.settings.promotions?.find((p) => p.id === "promo-server-test");
      expect(updatedPromo?.usedCount).toBe(1);

      // Second use must be refused because usageLimit is 1
      expect(() =>
        mockCreateSale({
          lines: [{ itemId: firstItem.id, qty: 1 }],
          payment: "Cash",
          promoCode: testCode,
        }),
      ).toThrow(/usage limit/i);
    } finally {
      mockUpdateSettings({ promotions: prevPromos });
    }
  });
});
