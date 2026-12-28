import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { DashboardTab } from "@/components/staff/DashboardTab";
import { MenuTab } from "@/components/staff/MenuTab";
import { SalesTab } from "@/components/staff/SalesTab";
import { StockTab } from "@/components/staff/StockAndCostsTabs";
import { mockReadCafe } from "@/lib/cafe-mock.server";
import {
  DEFAULT_HOME_CONTENT,
  parseStockSpendDateMs,
  resolveMenuItemBadge,
  stockRestockSummary,
  stockValueOnHand,
  unitCost,
} from "@/lib/shop";

afterEach(() => {
  cleanup();
});

function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

describe("resolveMenuItemBadge", () => {
  test("falls back to Favorite on featured item when menuBadges is unset", () => {
    expect(resolveMenuItemBadge(undefined, "spanish-latte", "spanish-latte")).toBe("Favorite");
    expect(resolveMenuItemBadge(undefined, "americano", "spanish-latte")).toBeNull();
  });

  test("supports multiple custom badges when menuBadges is configured", () => {
    const hc = {
      ...DEFAULT_HOME_CONTENT,
      menuBadges: {
        "spanish-latte": "Favorite",
        americano: "Best Seller",
        matcha: "New",
      },
    };
    expect(resolveMenuItemBadge(hc, "spanish-latte", "spanish-latte")).toBe("Favorite");
    expect(resolveMenuItemBadge(hc, "americano", "spanish-latte")).toBe("Best Seller");
    expect(resolveMenuItemBadge(hc, "matcha", "spanish-latte")).toBe("New");
    expect(resolveMenuItemBadge(hc, "latte", "spanish-latte")).toBeNull();
  });

  test("hides former featured item badge when menuBadges explicitly omits it", () => {
    const hc = { ...DEFAULT_HOME_CONTENT, menuBadges: {} };
    expect(resolveMenuItemBadge(hc, "spanish-latte", "spanish-latte")).toBeNull();
  });
});

describe("stock spend helpers", () => {
  test("parseStockSpendDateMs parses YYYY-MM-DD in local time", () => {
    const ms = parseStockSpendDateMs("2026-12-26");
    expect(ms).not.toBeNull();
    const d = new Date(ms!);
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(11);
    expect(d.getDate()).toBe(26);
    expect(parseStockSpendDateMs("not-a-date")).toBeNull();
  });

  test("stockValueOnHand sums only positive stock balances", () => {
    const cafe = mockReadCafe();
    const [first, second] = cafe.ingredients;
    if (!first || !second) return;
    const sample = [
      { ...first, stock: 100 },
      { ...second, stock: -25 },
    ];
    expect(stockValueOnHand(sample)).toBeCloseTo(100 * unitCost(first), 4);
  });

  test("stockRestockSummary computes value on hand, full restock price, and low/out reorder cost", () => {
    const cafe = mockReadCafe();
    const [first, second, third] = cafe.ingredients;
    if (!first || !second || !third) return;
    const sample = [
      { ...first, stock: 0, lowAt: 100, packSize: 1000, packCost: 850 },
      { ...second, stock: 50, lowAt: 200, packSize: 1000, packCost: 200 },
      { ...third, stock: 900, lowAt: 200, packSize: 1000, packCost: 300 },
    ];
    const summary = stockRestockSummary(sample);
    expect(summary.ingredientCount).toBe(3);
    expect(summary.outCount).toBe(1);
    expect(summary.reorderCount).toBe(2);
    expect(summary.fullRestockCost).toBe(1350);
    expect(summary.reorderCost).toBe(1050);
    expect(summary.stockValueOnHand).toBeCloseTo(50 * 0.2 + 900 * 0.3, 4);
  });
});

describe("MenuTab custom badges", () => {
  test("renders multiple active badges and triggers onSaveMenuBadge for preset, custom, and clear", () => {
    const base = mockReadCafe();
    const first = base.items[0]!;
    const second = base.items[1]!;
    const cafe = {
      ...base,
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          menuBadges: {
            [first.id]: "Favorite",
            [second.id]: "Best Seller",
          },
        },
      },
    };
    const onSaveMenuBadge = vi.fn();

    render(
      <MenuTab
        cafe={cafe}
        busy={false}
        onSaveItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onSaveMenuBadge={onSaveMenuBadge}
      />,
    );

    expect(screen.getAllByText("Favorite").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Best Seller").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: new RegExp(first.name, "i") }));

    const badgeInput = screen.getByLabelText(/Menu badge text/i);
    fireEvent.change(badgeInput, { target: { value: "House Pick" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(onSaveMenuBadge).toHaveBeenCalledWith(first.id, "House Pick");

    fireEvent.click(screen.getByRole("button", { name: "Must Try" }));
    expect(onSaveMenuBadge).toHaveBeenCalledWith(first.id, "Must Try");

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(onSaveMenuBadge).toHaveBeenCalledWith(first.id, null);
  });
});

describe("Sales vs. Stock Spend views", () => {
  test("SalesTab shows comparison card and logs/deletes stock purchases", () => {
    const base = mockReadCafe();
    const today = todayIsoDate();
    const cafe = {
      ...base,
      sales: [
        {
          id: "sale-today-1",
          number: 2001,
          at: new Date().toISOString(),
          channel: "counter" as const,
          status: "done" as const,
          customer: "Walk-in",
          payment: "Cash" as const,
          total: 500,
          lines: [
            {
              itemId: base.items[0]?.id ?? "spanish-latte",
              name: base.items[0]?.name ?? "Spanish Latte",
              qty: 2,
              price: 250,
              unitCost: 80,
            },
          ],
        },
      ],
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          stockSpendEntries: [{ id: "sp-existing", date: today, label: "Fresh milk", amount: 200 }],
        },
      },
    };

    const onSaveStockSpendEntries = vi.fn();

    render(
      <SalesTab
        cafe={cafe}
        busy={false}
        onChangeStatus={vi.fn()}
        onDeleteOrder={vi.fn()}
        onSaveStockSpendEntries={onSaveStockSpendEntries}
      />,
    );

    expect(screen.getByText("Sales vs. Stock Spend")).toBeInTheDocument();
    expect(screen.getAllByText("Fresh milk").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Logged Stock Spend")).toBeInTheDocument();
    expect(screen.getByText("Current Stock Value on Hand")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Log Stock Purchase/i }));
    fireEvent.change(screen.getByLabelText("Stock purchase description"), {
      target: { value: "Espresso beans 1kg" },
    });
    fireEvent.change(screen.getByLabelText("Stock purchase amount"), {
      target: { value: "850" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Save Purchase/i }));

    expect(onSaveStockSpendEntries).toHaveBeenCalledTimes(1);
    const saved = onSaveStockSpendEntries.mock.calls[0]?.[0];
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ label: "Espresso beans 1kg", amount: 850, date: today });

    fireEvent.click(screen.getByRole("button", { name: /Delete purchase Fresh milk/i }));
    expect(onSaveStockSpendEntries).toHaveBeenCalledTimes(2);
    expect(onSaveStockSpendEntries.mock.calls[1]?.[0]).toEqual([]);
  });

  test("DashboardTab shows Sales vs. Stock Spend and links to sales reports", () => {
    const base = mockReadCafe();
    const today = todayIsoDate();
    const cafe = {
      ...base,
      sales: [
        {
          id: "sale-dash-1",
          number: 2002,
          at: new Date().toISOString(),
          channel: "counter" as const,
          status: "done" as const,
          customer: "Walk-in",
          payment: "Cash" as const,
          total: 400,
          lines: [],
        },
      ],
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          stockSpendEntries: [{ id: "sp-1", date: today, label: "Oat milk", amount: 150 }],
        },
      },
    };
    const onNavigate = vi.fn();

    render(<DashboardTab cafe={cafe} onNavigate={onNavigate} />);

    expect(screen.getByText("Sales vs. Stock Spend")).toBeInTheDocument();
    expect(screen.getByText("Logged Stock Spend")).toBeInTheDocument();
    expect(screen.getByText("Current Stock Value on Hand")).toBeInTheDocument();
    expect(screen.getByText(/Full Restock Price/i)).toBeInTheDocument();
    expect(screen.getByText(/Low\/Out Reorder/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Log purchases" }));
    expect(onNavigate).toHaveBeenCalledWith("sales");
  });

  test("SalesTab shows Total Stocks & Restock Prices table and supports quick + Log", () => {
    const base = mockReadCafe();
    const firstIng = base.ingredients[0]!;
    const cafe = {
      ...base,
      ingredients: [{ ...firstIng, stock: 50, lowAt: 200, packSize: 1000, packCost: 800 }],
      sales: [
        {
          id: "sale-restock-1",
          number: 2003,
          at: new Date().toISOString(),
          channel: "counter" as const,
          status: "done" as const,
          customer: "Walk-in",
          payment: "Cash" as const,
          total: 500,
          lines: [],
        },
      ],
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          stockSpendEntries: [],
        },
      },
    };
    const onSaveStockSpendEntries = vi.fn();

    render(
      <SalesTab
        cafe={cafe}
        busy={false}
        onChangeStatus={vi.fn()}
        onDeleteOrder={vi.fn()}
        onSaveStockSpendEntries={onSaveStockSpendEntries}
      />,
    );

    expect(screen.getByText(/Total Stocks & Restock Prices \(1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/more sales needed to break even/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ Log" }));
    expect(onSaveStockSpendEntries).toHaveBeenCalledTimes(1);
    expect(onSaveStockSpendEntries.mock.calls[0]?.[0]?.[0]).toMatchObject({
      amount: 800,
    });
  });

  test("StockTab shows Restock vs. Sales KPI card", () => {
    const base = mockReadCafe();
    render(
      <StockTab cafe={base} busy={false} onSaveIngredient={vi.fn()} onDeleteIngredient={vi.fn()} />,
    );
    expect(screen.getByText("Restock vs. Sales")).toBeInTheDocument();
  });
});
