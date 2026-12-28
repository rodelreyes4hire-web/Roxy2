import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { OrdersTab } from "@/components/staff/OrdersTab";
import {
  mockPlaceOrder,
  mockReadCafe,
  mockReadOrder,
  mockVerifyOrderGcashPayment,
} from "@/lib/cafe-mock.server";
import type { CafeSnapshot, Sale } from "@/lib/shop";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children: React.ReactNode; [key: string]: unknown }) => (
    <a {...props}>{children}</a>
  ),
}));

describe("Cash / Pay-at-counter payment confirmation & receipt generation", () => {
  it("keeps new Cash online orders unconfirmed until cashier confirms payment", () => {
    const placed = mockPlaceOrder({
      name: "Juan",
      phone: "09171234567",
      payment: "Cash",
      lines: [{ itemId: "spanish-latte", qty: 1 }],
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;

    const before = mockReadOrder(placed.order.id);
    expect(before?.gcashPayment?.status).not.toBe("verified");

    const confirmed = mockVerifyOrderGcashPayment({ orderId: placed.order.id, verified: true });
    expect(confirmed.ok).toBe(true);
    if (!confirmed.ok) return;
    expect(confirmed.notice.status).toBe("verified");
    expect(confirmed.notice.verifiedAt).toBeTruthy();

    const after = mockReadOrder(placed.order.id);
    expect(after?.gcashPayment?.status).toBe("verified");

    const undone = mockVerifyOrderGcashPayment({ orderId: placed.order.id, verified: false });
    expect(undone.ok).toBe(true);
    if (!undone.ok) return;
    expect(undone.notice.status).toBe("unpaid");
  });

  it("shows Confirm payment before paid and unlocks Receipt button after cashier confirms payment", () => {
    const baseCafe = mockReadCafe();
    const unpaidCashSale: Sale = {
      id: "11111111-1111-4111-8111-111111111111",
      number: 1014,
      at: new Date().toISOString(),
      lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 95 }],
      total: 95,
      payment: "Cash",
      source: "online",
      status: "new",
      customer: "Rodel",
      phone: "09171234567",
    };
    const unpaidCafe: CafeSnapshot = {
      ...baseCafe,
      sales: [unpaidCashSale],
    };

    const onVerifyPayment = vi.fn();
    const { rerender } = render(
      <OrdersTab
        cafe={unpaidCafe}
        busy={false}
        onToggleShopOpen={vi.fn()}
        onChangeStatus={vi.fn()}
        onVerifyPayment={onVerifyPayment}
        onDeleteOrder={vi.fn()}
      />,
    );

    expect(screen.getByText(/Unpaid · Pay at counter/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Receipt$/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Confirm payment/i }));
    expect(onVerifyPayment).toHaveBeenCalledWith(unpaidCashSale, true);

    const paidSale: Sale = {
      ...unpaidCashSale,
      gcashPayment: {
        status: "verified",
        verifiedAt: new Date().toISOString(),
      },
    };
    rerender(
      <OrdersTab
        cafe={{ ...baseCafe, sales: [paidSale] }}
        busy={false}
        onToggleShopOpen={vi.fn()}
        onChangeStatus={vi.fn()}
        onVerifyPayment={onVerifyPayment}
        onDeleteOrder={vi.fn()}
      />,
    );

    expect(screen.getByText(/Cash paid/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Receipt$/i })).toBeTruthy();
  });
});
