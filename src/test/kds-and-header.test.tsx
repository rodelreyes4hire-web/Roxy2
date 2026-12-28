import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { BaristaKdsView } from "@/components/staff/BaristaKdsView";
import { OrdersTab } from "@/components/staff/OrdersTab";
import { mockReadCafe } from "@/lib/cafe-mock.server";
import {
  DEFAULT_HOME_CONTENT,
  resolveHeaderMetrics,
  type CafeSnapshot,
  type Sale,
} from "@/lib/shop";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...props }: { children?: React.ReactNode; [k: string]: unknown }) => (
    <a {...props}>{children}</a>
  ),
}));

describe("Barista Kitchen Display Screen (KDS)", () => {
  test("groups tickets into New, Making, and Ready lanes with batching summary and urgency labels", () => {
    const now = Date.now();
    const freshNew: Sale = {
      id: "kds-1",
      number: 1101,
      at: new Date(now - 60_000).toISOString(), // 1m ago -> On time
      lines: [
        { itemId: "spanish-latte", name: "Spanish Latte", qty: 2, price: 150, size: "16oz" },
        { itemId: "americano", name: "Americano", qty: 1, price: 110, addons: ["Note: Less ice"] },
      ],
      total: 410,
      payment: "Cash",
      source: "counter",
      status: "new",
      customer: "Mara",
    };
    const cautionMaking: Sale = {
      id: "kds-2",
      number: 1102,
      at: new Date(now - 4 * 60_000).toISOString(), // 4m ago -> Caution
      lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 150 }],
      total: 150,
      payment: "GCash",
      source: "online",
      status: "preparing",
      customer: "Leo",
    };
    const urgentReady: Sale = {
      id: "kds-3",
      number: 1103,
      at: new Date(now - 8 * 60_000).toISOString(), // 8m ago -> Urgent
      lines: [{ itemId: "matcha", name: "Iced Matcha Latte", qty: 1, price: 180 }],
      total: 180,
      payment: "Cash",
      source: "counter",
      status: "ready",
      customer: "Ben",
    };

    const cafe: CafeSnapshot = {
      ...mockReadCafe(),
      sales: [freshNew, cautionMaking, urgentReady],
    };

    const onChangeStatus = vi.fn();
    const onExit = vi.fn();

    render(
      <BaristaKdsView
        cafe={cafe}
        busy={false}
        onExit={onExit}
        onChangeStatus={onChangeStatus}
        onVerifyPayment={() => {}}
      />,
    );

    // Ticket numbers and urgency labels render clearly (color + text)
    expect(screen.getByText("#1101")).toBeInTheDocument();
    expect(screen.getByText("#1102")).toBeInTheDocument();
    expect(screen.getByText("#1103")).toBeInTheDocument();
    expect(screen.getByText("On time")).toBeInTheDocument();
    expect(screen.getByText("Caution")).toBeInTheDocument();
    expect(screen.getByText("Urgent")).toBeInTheDocument();

    // Notes stand out clearly
    expect(screen.getByText("Note: Less ice")).toBeInTheDocument();

    // Batch summary shows 3× Spanish Latte across New + Making
    expect(screen.getByText("To make")).toBeInTheDocument();
    expect(screen.getByText("3×")).toBeInTheDocument();

    // One-tap status progression buttons
    fireEvent.click(screen.getByRole("button", { name: /Start Making/i }));
    expect(onChangeStatus).toHaveBeenCalledWith(freshNew, "preparing");

    fireEvent.click(screen.getByRole("button", { name: /Mark Ready/i }));
    expect(onChangeStatus).toHaveBeenCalledWith(cautionMaking, "ready");

    fireEvent.click(screen.getByRole("button", { name: /Complete Pickup/i }));
    expect(onChangeStatus).toHaveBeenCalledWith(urgentReady, "done");

    // Sound mute toggle works
    const chimeBtn = screen.getByRole("button", { name: /Mute new order chimes/i });
    fireEvent.click(chimeBtn);
    expect(screen.getByRole("button", { name: /Enable new order chimes/i })).toBeInTheDocument();

    // Exit button closes KDS
    fireEvent.click(screen.getByRole("button", { name: /Exit KDS/i }));
    expect(onExit).toHaveBeenCalled();
  });

  test("OrdersTab launches Kitchen Display view on click", () => {
    const cafe: CafeSnapshot = {
      ...mockReadCafe(),
      sales: [],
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

    fireEvent.click(screen.getByRole("button", { name: /Kitchen Display/i }));
    expect(screen.getByTestId("barista-kds-view")).toBeInTheDocument();
  });
});

describe("Resizable storefront header & logo scaling", () => {
  test("computes safe, proportional header and logo sizes without clipping wide logos", () => {
    const defaults = resolveHeaderMetrics(DEFAULT_HOME_CONTENT, "medium");
    expect(defaults.headerHeightPx).toBe(64);
    expect(defaults.logoHeightPx).toBe(36);
    expect(defaults.logoMaxWidthPx).toBeGreaterThanOrEqual(180);

    // Enlarging the logo expands the header automatically so the mascot never clips
    const enlarged = resolveHeaderMetrics(
      { ...DEFAULT_HOME_CONTENT, logoHeightPx: 84, headerHeightPx: 64 },
      "medium",
    );
    expect(enlarged.logoHeightPx).toBe(84);
    expect(enlarged.headerHeightPx).toBeGreaterThanOrEqual(96);
    expect(enlarged.logoMaxWidthPx).toBeGreaterThan(360);
    // Mobile stays safely capped
    expect(enlarged.mobileHeaderHeightPx).toBeLessThanOrEqual(84);
    expect(enlarged.mobileLogoHeightPx).toBeLessThanOrEqual(64);
  });

  test("clamps out-of-range header and logo values safely", () => {
    const tooBig = resolveHeaderMetrics(
      { ...DEFAULT_HOME_CONTENT, headerHeightPx: 500, logoHeightPx: 300, brandTextSizePx: 120 },
      "large",
    );
    expect(tooBig.headerHeightPx).toBe(140);
    expect(tooBig.logoHeightPx).toBe(116);
    expect(tooBig.brandTextSizePx).toBe(40);

    const tooSmall = resolveHeaderMetrics(
      { ...DEFAULT_HOME_CONTENT, headerHeightPx: 10, logoHeightPx: 5, brandTextSizePx: 4 },
      "small",
    );
    expect(tooSmall.headerHeightPx).toBe(56);
    expect(tooSmall.logoHeightPx).toBe(24);
    expect(tooSmall.brandTextSizePx).toBe(16);
  });
});
