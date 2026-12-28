import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OrderAgainSection } from "@/components/home/OrderAgainSection";
import {
  mockPlaceOrder,
  mockReadGuestPreviousOrders,
  mockResetExamples,
  mockSaveMenuItem,
} from "@/lib/cafe-mock.server";
import {
  GUEST_HISTORY_COOKIE,
  buildClearGuestHistoryCookieHeader,
  buildGuestHistoryCookieHeader,
  mergeVerifiedGuestOrderIds,
  readGuestCookieOrderIds,
  signGuestHistoryCookieValue,
  signGuestOrderToken,
  verifyGuestHistoryCookieValue,
  verifyGuestOrderToken,
} from "@/lib/guest-history.server";
import {
  buildPreviousOrderSummary,
  buildReorderCartPlan,
  type PreviousOrder,
  type ShopItem,
} from "@/lib/shop";

const SAMPLE_SHOP_ITEMS: ShopItem[] = [
  {
    id: "spanish-latte",
    name: "Spanish Latte",
    category: "Coffee",
    price: 160,
    image: null,
    soldOut: false,
  },
  {
    id: "americano",
    name: "Americano",
    category: "Coffee",
    price: 110,
    image: null,
    soldOut: true,
  },
  {
    id: "ensaymada",
    name: "Ensaymada",
    category: "Pastry",
    price: 85,
    image: null,
    soldOut: false,
  },
];

describe("secure guest order history tokens & cookies", () => {
  const orderIdA = "11111111-1111-4111-8111-111111111111";
  const orderIdB = "22222222-2222-4222-8222-222222222222";
  const otherCustomerOrderId = "33333333-3333-4333-8333-333333333333";

  it("verifies valid HMAC order tokens and rejects forged or swapped IDs", () => {
    const tokenA = signGuestOrderToken(orderIdA);
    expect(verifyGuestOrderToken(orderIdA, tokenA)).toBe(true);
    expect(verifyGuestOrderToken(orderIdB, tokenA)).toBe(false);
    expect(verifyGuestOrderToken(orderIdA, `${tokenA}tampered`)).toBe(false);
    expect(verifyGuestOrderToken("not-a-uuid", tokenA)).toBe(false);
  });

  it("signs and verifies HttpOnly guest history cookies and blocks tampering", () => {
    const cookieVal = signGuestHistoryCookieValue([orderIdA, orderIdB, orderIdA]);
    expect(verifyGuestHistoryCookieValue(cookieVal)).toEqual([orderIdA, orderIdB]);
    expect(verifyGuestHistoryCookieValue(`${cookieVal}x`)).toEqual([]);

    const httpsReq = new Request("https://roxpresso.example.com/", {
      headers: { Cookie: `${GUEST_HISTORY_COOKIE}=${cookieVal}` },
    });
    expect(readGuestCookieOrderIds(httpsReq)).toEqual([orderIdA, orderIdB]);

    const setHeader = buildGuestHistoryCookieHeader([orderIdA], httpsReq);
    expect(setHeader).toContain("HttpOnly");
    expect(setHeader).toContain("Secure");
    expect(setHeader).toContain("SameSite=None");
    expect(setHeader).toContain("Partitioned");

    const clearHeader = buildClearGuestHistoryCookieHeader(httpsReq);
    expect(clearHeader).toContain("Max-Age=0");
  });

  it("only merges cryptographically verified proofs and never exposes unverified order IDs", () => {
    const validTokenA = signGuestOrderToken(orderIdA);
    const merged = mergeVerifiedGuestOrderIds(
      [orderIdB],
      [
        { id: orderIdA, token: validTokenA },
        { id: otherCustomerOrderId, token: "forged-token-value-1234567890" },
      ],
    );
    expect(merged).toEqual([orderIdA, orderIdB]);
    expect(merged).not.toContain(otherCustomerOrderId);
  });

  it("returns only verified guest orders with live prices and never leaks customer PII", () => {
    mockResetExamples();
    const orderBea = mockPlaceOrder({
      name: "Bea Santos",
      phone: "09171234567",
      payment: "GCash",
      lines: [{ itemId: "spanish-latte", qty: 2 }],
    });
    const orderOther = mockPlaceOrder({
      name: "Secret Customer",
      phone: "09998887777",
      payment: "Cash",
      lines: [{ itemId: "americano", qty: 1 }],
    });
    expect(orderBea.ok).toBe(true);
    expect(orderOther.ok).toBe(true);
    if (!orderBea.ok || !orderOther.ok) return;

    // Update Spanish Latte price to verify live price check on previous orders
    mockSaveMenuItem({
      id: "spanish-latte",
      name: "Spanish Latte",
      category: "Coffee",
      price: 165,
      image: "spanish-latte",
      online: true,
      recipe: [],
    });

    const history = mockReadGuestPreviousOrders([orderBea.order.id]);
    expect(history).toHaveLength(1);
    expect(history[0]?.id).toBe(orderBea.order.id);
    expect(history[0]?.hasPriceChanges).toBe(true);
    expect(history[0]?.currentTotal).toBe(330);
    expect(history[0]?.total).toBe(300);

    // Ensure no customer PII is exposed on the returned payload
    const serialized = JSON.stringify(history[0]);
    expect(serialized).not.toContain("09171234567");
    expect(serialized).not.toContain("Bea Santos");
    expect(serialized).not.toContain("Secret Customer");
  });
});

describe("buildReorderCartPlan", () => {
  it("checks live stock and prices, skips sold-out/removed items, and merges into cart", () => {
    const prev = buildPreviousOrderSummary(
      {
        id: "11111111-1111-4111-8111-111111111111",
        number: 1045,
        at: new Date().toISOString(),
        status: "done",
        payment: "GCash",
        total: 490,
        lines: [
          {
            itemId: "spanish-latte",
            name: "Spanish Latte",
            qty: 2,
            price: 150,
            size: "16 oz",
            addons: ["Oat milk"],
          },
          { itemId: "americano", name: "Americano", qty: 1, price: 110 },
          { itemId: "removed-item", name: "Seasonal Tart", qty: 1, price: 80 },
        ],
      },
      SAMPLE_SHOP_ITEMS,
    );

    expect(prev.hasUnavailableItems).toBe(true);
    expect(prev.hasPriceChanges).toBe(true);
    expect(prev.currentTotal).toBe(320);
    expect(prev.lines[0]?.size).toBe("16 oz");
    expect(prev.lines[0]?.addons).toEqual(["Oat milk"]);

    const plan = buildReorderCartPlan(prev, SAMPLE_SHOP_ITEMS, { ensaymada: 1 });
    expect(plan.nextBasket).toEqual({ ensaymada: 1, "spanish-latte": 2 });
    expect(plan.addedUnits).toBe(2);
    expect(plan.unavailableNames).toEqual(["Americano", "Seasonal Tart"]);
    expect(plan.priceChanges).toEqual([{ name: "Spanish Latte", oldPrice: 150, newPrice: 160 }]);
  });

  it("enforces the maximum 20 quantity cap per item", () => {
    const prev = buildPreviousOrderSummary(
      {
        id: "22222222-2222-4222-8222-222222222222",
        number: 1046,
        at: new Date().toISOString(),
        status: "done",
        payment: "Cash",
        total: 640,
        lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 4, price: 160 }],
      },
      SAMPLE_SHOP_ITEMS,
    );
    const plan = buildReorderCartPlan(prev, SAMPLE_SHOP_ITEMS, { "spanish-latte": 18 });
    expect(plan.nextBasket["spanish-latte"]).toBe(20);
    expect(plan.addedUnits).toBe(2);
    expect(plan.cappedNames).toEqual(["Spanish Latte"]);
  });
});

describe("OrderAgainSection UI", () => {
  const samplePreviousOrder: PreviousOrder = buildPreviousOrderSummary(
    {
      id: "11111111-1111-4111-8111-111111111111",
      number: 1055,
      at: new Date().toISOString(),
      status: "done",
      payment: "GCash",
      total: 235,
      lines: [
        {
          itemId: "spanish-latte",
          name: "Spanish Latte",
          qty: 1,
          price: 150,
          size: "Iced 16oz",
          addons: ["Extra shot"],
        },
        { itemId: "ensaymada", name: "Ensaymada", qty: 1, price: 85 },
      ],
    },
    SAMPLE_SHOP_ITEMS,
  );

  it("greets returning customers, supports inline edit/clear, and triggers Order Again without auto-checkout", () => {
    const onOrderAgain = vi.fn();
    const onSaveDetails = vi.fn();
    const onClearDetails = vi.fn();
    const onClearHistory = vi.fn();

    render(
      <OrderAgainSection
        savedDetails={{ name: "Bea Santos", phone: "09171234567", updatedAt: Date.now() }}
        previousOrders={[samplePreviousOrder]}
        loadingOrders={false}
        currency="₱"
        shopOpen
        onOrderAgain={onOrderAgain}
        onSaveDetails={onSaveDetails}
        onClearDetails={onClearDetails}
        onClearHistory={onClearHistory}
      />,
    );

    expect(screen.getByText("Welcome back, Bea! Ready for another cup?")).toBeTruthy();
    expect(screen.getByText("Order #1055")).toBeTruthy();
    expect(screen.getByText("Iced 16oz · Extra shot")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Order Again/i }));
    expect(onOrderAgain).toHaveBeenCalledTimes(1);
    expect(onOrderAgain).toHaveBeenCalledWith(samplePreviousOrder);

    fireEvent.click(screen.getByRole("button", { name: /Edit details/i }));
    fireEvent.change(screen.getByLabelText(/Your name/i), { target: { value: "Bea Reyes" } });
    fireEvent.change(screen.getByLabelText(/Mobile number/i), {
      target: { value: "+63 918-555-0199" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save details/i }));
    expect(onSaveDetails).toHaveBeenCalledWith({ name: "Bea Reyes", phone: "09185550199" });
  });
});
