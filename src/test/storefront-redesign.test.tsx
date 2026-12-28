import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => (
    <a href={to} className={className}>
      {children}
    </a>
  ),
}));

import { CustomerUtilityBar } from "@/components/home/CustomerUtilityBar";
import { DrinkCustomizerSheet } from "@/components/home/DrinkCustomizerSheet";
import { MenuQuantityStepper, MenuViewModeSwitcher } from "@/components/MenuViewControls";
import { MenuTab } from "@/components/staff/MenuTab";
import { TillTab } from "@/components/staff/TillTab";
import {
  mockCreateSale,
  mockPlaceOrder,
  mockReadCafe,
  mockReadShop,
  mockSaveMenuItem,
} from "@/lib/cafe-mock.server";
import {
  buildCartEntryKey,
  cartEntryToAddons,
  formatCartEntrySubtitle,
  getMenuItemDisplayInfo,
  isDrinkMenuItem,
} from "@/lib/menu-metadata";
import {
  DEFAULT_LOYALTY_SETTINGS,
  buildPreviousOrderSummary,
  orderInput,
  type ShopItem,
} from "@/lib/shop";

const spanishLatte: ShopItem = {
  id: "spanish-latte",
  name: "Spanish Latte",
  category: "Coffee",
  price: 145,
  image: null,
  soldOut: false,
};

const caramelMacchiato: ShopItem = {
  id: "caramel-macchiato",
  name: "Iced Caramel Macchiato",
  category: "Coffee",
  price: 155,
  image: null,
  soldOut: false,
};

const ensaymada: ShopItem = {
  id: "ensaymada",
  name: "Butter Ensaymada",
  category: "Pastry",
  price: 95,
  image: null,
  soldOut: false,
};

describe("menu-metadata helpers", () => {
  it("classifies drinks vs pastries and exposes ordering cues", () => {
    expect(isDrinkMenuItem(spanishLatte)).toBe(true);
    expect(isDrinkMenuItem(ensaymada)).toBe(false);

    const spanishInfo = getMenuItemDisplayInfo(spanishLatte);
    expect(spanishInfo.allowedTemperatures).toEqual(["Hot", "Iced"]);
    expect(spanishInfo.orderingCue).toContain("Hot / Iced");

    const icedInfo = getMenuItemDisplayInfo(caramelMacchiato);
    expect(icedInfo.allowedTemperatures).toEqual(["Iced"]);
    expect(icedInfo.orderingCue).toContain("Iced only");

    const pastryInfo = getMenuItemDisplayInfo(ensaymada);
    expect(pastryInfo.orderingCue).toBe("Freshly baked");
  });

  it("formats cart entry keys, subtitles, and addons consistently", () => {
    const key1 = buildCartEntryKey({
      itemId: "spanish-latte",
      temperature: "Hot",
      size: "12oz Regular",
      sweetness: "100%",
    });
    const key2 = buildCartEntryKey({
      itemId: "spanish-latte",
      temperature: "Iced",
      size: "16oz Large",
      sweetness: "75%",
    });
    expect(key1).not.toBe(key2);

    expect(
      formatCartEntrySubtitle({
        temperature: "Iced",
        size: "16oz Large",
        sweetness: "75%",
      }),
    ).toBe("Iced · 16oz Large · 75% sweetness");

    expect(cartEntryToAddons({ temperature: "Iced", sweetness: "50%" })).toEqual([
      "Iced",
      "50% sweetness",
    ]);
  });
});

describe("DrinkCustomizerSheet", () => {
  it("disables Hot for iced-only drinks and updates live price with cup size and quantity", () => {
    const onClose = vi.fn();
    const onAddToCart = vi.fn();

    render(
      <DrinkCustomizerSheet
        item={caramelMacchiato}
        currency="₱"
        onClose={onClose}
        onAddToCart={onAddToCart}
      />,
    );

    const hotButton = screen.getByRole("button", { name: /Hot/i });
    const icedButton = screen.getByRole("button", { name: /Iced/i });
    expect(hotButton).toBeDisabled();
    expect(icedButton).toHaveAttribute("aria-pressed", "true");

    // Base price ₱155 -> 16oz Large (+₱20) = ₱175 -> qty 2 = ₱350
    fireEvent.click(screen.getByRole("button", { name: /16oz Large/i }));
    fireEvent.click(screen.getByRole("button", { name: "75%" }));
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));

    const addButton = screen.getByRole("button", { name: /Add to Cart/i });
    expect(addButton).toHaveTextContent("₱350");

    fireEvent.click(addButton);
    expect(onAddToCart).toHaveBeenCalledWith({
      item: caramelMacchiato,
      temperature: "Iced",
      size: "16oz Large",
      sweetness: "75%",
      qty: 2,
    });
    expect(onClose).toHaveBeenCalled();
  });
});

describe("CustomerUtilityBar", () => {
  it("renders unified greeting + stamp progress and saves normalized mobile details", () => {
    const onSaveDetails = vi.fn();
    const onOrderAgain = vi.fn();
    const onStampModalOpenChange = vi.fn();

    const samplePreviousOrder = buildPreviousOrderSummary(
      {
        id: "ord-1",
        number: 42,
        at: "2026-01-01T08:00:00.000Z",
        status: "done",
        payment: "GCash",
        total: 165,
        lines: [
          {
            itemId: "spanish-latte",
            name: "Spanish Latte",
            qty: 1,
            price: 165,
            size: "16oz Large",
            addons: ["Iced", "75% sweetness"],
          },
        ],
      },
      [spanishLatte],
    );

    render(
      <CustomerUtilityBar
        savedDetails={{
          name: "Maria Santos",
          phone: "09171234567",
          updatedAt: Date.now(),
        }}
        loyaltySettings={{ ...DEFAULT_LOYALTY_SETTINGS, enabled: true, stampsNeeded: 8 }}
        loyaltyCustomer={{
          phone: "09171234567",
          name: "Maria Santos",
          stamps: 2,
          points: 0,
          lifetimeVisits: 2,
          rewardsEarned: 0,
          rewardsRedeemed: 0,
          updatedAt: "2026-01-01T00:00:00.000Z",
          hasPin: false,
        }}
        stampModalOpen={false}
        onStampModalOpenChange={onStampModalOpenChange}
        onLookupLoyalty={vi.fn(async () => null)}
        onSetPin={vi.fn(async () => ({ ok: false as const, reason: "n/a" }))}
        onGenerateClaimCode={vi.fn(async () => ({ ok: false as const, reason: "n/a" }))}
        onSaveDetails={onSaveDetails}
        onClearDetails={vi.fn()}
        previousOrders={[samplePreviousOrder]}
        currency="₱"
        shopOpen
        onOrderAgain={onOrderAgain}
        onClearHistory={vi.fn()}
      />,
    );

    expect(screen.getByText("Hi Maria · 2/8 stamps")).toBeInTheDocument();
    expect(screen.getByText("6 stamps to free drink")).toBeInTheDocument();
    expect(
      screen.getByText(/1× Spanish Latte \(16oz Large, Iced, 75% sweetness\)/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Stamp card/i }));
    expect(onStampModalOpenChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: /Order again/i }));
    expect(onOrderAgain).toHaveBeenCalledWith(samplePreviousOrder);

    fireEvent.click(screen.getByRole("button", { name: /^Edit$/i }));
    fireEvent.change(screen.getByLabelText("Your name"), {
      target: { value: "Maria Clara" },
    });
    fireEvent.change(screen.getByLabelText("Mobile number"), {
      target: { value: "+63 917 555 1234" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));

    expect(onSaveDetails).toHaveBeenCalledWith({
      name: "Maria Clara",
      phone: "09175551234",
    });
  });

  it("renders points progress bar instead of stamp circles when Points mode is active", () => {
    const onStampModalOpenChange = vi.fn();

    render(
      <CustomerUtilityBar
        savedDetails={{
          name: "Rodel Reyes",
          phone: "09171234567",
          updatedAt: Date.now(),
        }}
        loyaltySettings={{
          ...DEFAULT_LOYALTY_SETTINGS,
          enabled: true,
          mode: "points",
          pointsPerPeso: 10,
          pointsToRedeem: 100,
          rewardLabel: "Free 250ml Vietnamese Spanish Latte",
        }}
        loyaltyCustomer={{
          phone: "09171234567",
          name: "Rodel Reyes",
          stamps: 3,
          points: 41,
          lifetimeVisits: 4,
          rewardsEarned: 0,
          rewardsRedeemed: 0,
          updatedAt: "2026-01-01T00:00:00.000Z",
          hasPin: false,
        }}
        stampModalOpen={false}
        onStampModalOpenChange={onStampModalOpenChange}
        onLookupLoyalty={vi.fn(async () => null)}
        onSetPin={vi.fn(async () => ({ ok: false as const, reason: "n/a" }))}
        onGenerateClaimCode={vi.fn(async () => ({ ok: false as const, reason: "n/a" }))}
        onSaveDetails={vi.fn()}
        onClearDetails={vi.fn()}
        previousOrders={[]}
        currency="₱"
        shopOpen
        onOrderAgain={vi.fn()}
        onClearHistory={vi.fn()}
      />,
    );

    expect(screen.getByText("Hi Rodel · 41/100 pts")).toBeInTheDocument();
    expect(screen.getByText("41% of 100 pts")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Stamp card/i })).not.toBeInTheDocument();
    expect(screen.queryByText("4")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Points card/i }));
    expect(onStampModalOpenChange).toHaveBeenCalledWith(true);
  });
});

describe("customized drink checkout pricing", () => {
  it("validates drink size and addons and applies server-authoritative +₱20 large upcharge", () => {
    const parsed = orderInput.safeParse({
      name: "Juan Dela Cruz",
      phone: "+63 917 123 4567",
      payment: "GCash",
      lines: [
        {
          itemId: "spanish-latte",
          qty: 2,
          size: "16oz Large",
          addons: ["Iced", "75% sweetness"],
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const placed = mockPlaceOrder(parsed.data);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;

    // Seed Spanish Latte base price is ₱150; 16oz Large adds +₱20 => ₱170 each × 2 = ₱340
    expect(placed.order.lines[0]?.size).toBe("16oz Large");
    expect(placed.order.lines[0]?.addons).toEqual(["Iced", "75% sweetness"]);
    expect(placed.order.lines[0]?.price).toBe(170);
    expect(placed.order.total).toBe(340);
  });
});

describe("admin drink options & availability", () => {
  it("hides sweetness and disables unavailable temperature and cup size in DrinkCustomizerSheet", () => {
    const onAddToCart = vi.fn();
    const americanoWithRestrictedOptions: ShopItem = {
      id: "americano",
      name: "Americano",
      category: "Coffee",
      price: 110,
      image: null,
      soldOut: false,
      drinkOptions: {
        temperatureEnabled: true,
        hotAvailable: false,
        icedAvailable: true,
        cupSizeEnabled: true,
        regularSizeAvailable: true,
        largeSizeAvailable: false,
        sweetnessEnabled: false,
        sweetnessLevels: ["100%", "75%", "50%"],
      },
    };

    render(
      <DrinkCustomizerSheet
        item={americanoWithRestrictedOptions}
        currency="₱"
        onClose={vi.fn()}
        onAddToCart={onAddToCart}
      />,
    );

    expect(screen.getByRole("button", { name: /Hot/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Iced/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /16oz Large/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /12oz Regular/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText(/Sweetness/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Add to Cart/i }));
    expect(onAddToCart).toHaveBeenCalledWith({
      item: americanoWithRestrictedOptions,
      temperature: "Iced",
      size: "12oz Regular",
      sweetness: undefined,
      qty: 1,
    });
  });

  it("lets admins mark Hot and 16oz Large not available and turn off Sweetness in MenuTab", () => {
    const cafe = mockReadCafe();
    const onSaveItem = vi.fn();

    render(<MenuTab cafe={cafe} busy={false} onSaveItem={onSaveItem} onDeleteItem={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /Spanish Latte/i }));

    // Turn Hot -> Not available, 16oz Large -> Not available, Sweetness -> Off
    fireEvent.click(screen.getByRole("button", { name: /^Hot/i }));
    fireEvent.click(screen.getByRole("button", { name: /^16oz Large/i }));
    fireEvent.click(screen.getByRole("switch", { name: "Enable sweetness options" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSaveItem).toHaveBeenCalledTimes(1);
    const saved = onSaveItem.mock.calls[0]?.[0];
    expect(saved.id).toBe("spanish-latte");
    expect(saved.drinkOptions).toEqual({
      temperatureEnabled: true,
      hotAvailable: false,
      icedAvailable: true,
      cupSizeEnabled: true,
      regularSizeAvailable: true,
      largeSizeAvailable: false,
      sweetnessEnabled: false,
      sweetnessLevels: ["100%", "75%", "50%"],
    });

    // Verify persistence round-trip in mock store
    mockSaveMenuItem(saved);
    const reloadedShop = mockReadShop();
    const reloadedLatte = reloadedShop.items.find((i) => i.id === "spanish-latte");
    expect(reloadedLatte?.drinkOptions?.hotAvailable).toBe(false);
    expect(reloadedLatte?.drinkOptions?.largeSizeAvailable).toBe(false);
    expect(reloadedLatte?.drinkOptions?.sweetnessEnabled).toBe(false);
  });

  it("lets customers pick Bottle with custom ml sizes and special instructions in DrinkCustomizerSheet", () => {
    const onClose = vi.fn();
    const onAddToCart = vi.fn();
    const brewedWithCustomBottles: ShopItem = {
      id: "brewed-bottle-test",
      name: "Brewed",
      category: "Coffee",
      price: 110,
      image: null,
      soldOut: false,
      drinkOptions: {
        temperatureEnabled: true,
        hotAvailable: true,
        icedAvailable: true,
        bottleAvailable: true,
        bottleSizes: [
          { id: "b-350", ml: 350, price: 155 },
          { id: "b-750", ml: 750, price: 230, label: "750ml Bottle" },
          { id: "b-1000", ml: 1000, price: 290, label: "1 Liter" },
        ],
        cupSizeEnabled: true,
        regularSizeAvailable: true,
        largeSizeAvailable: true,
        sweetnessEnabled: true,
        sweetnessLevels: ["100%", "75%", "50%"],
      },
    };

    render(
      <DrinkCustomizerSheet
        item={brewedWithCustomBottles}
        currency="₱"
        onClose={onClose}
        onAddToCart={onAddToCart}
      />,
    );

    // Switch to Bottle serving type
    fireEvent.click(screen.getByRole("button", { name: /^Bottle$/i }));
    expect(screen.getByRole("button", { name: /^Bottle$/i })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    // Cup sizes are replaced by custom ml bottle sizes
    expect(screen.queryByRole("button", { name: /16oz Large/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /750ml Bottle/i }));
    fireEvent.change(screen.getByLabelText(/Special Instructions/i), {
      target: { value: "less ice" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Increase quantity" }));

    // 750ml Bottle is ₱230 × 2 = ₱460
    const addButton = screen.getByRole("button", { name: /Add to Cart/i });
    expect(addButton).toHaveTextContent("₱460");

    fireEvent.click(addButton);
    expect(onAddToCart).toHaveBeenCalledWith({
      item: brewedWithCustomBottles,
      temperature: "Bottle",
      size: "750ml Bottle",
      sweetness: "100%",
      notes: "less ice",
      qty: 2,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("lets staff customize bottle ml & price in MenuTab and applies server-authoritative bottle pricing", () => {
    const cafe = mockReadCafe();
    const onSaveItem = vi.fn();

    render(<MenuTab cafe={cafe} busy={false} onSaveItem={onSaveItem} onDeleteItem={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /Americano/i }));

    // Change first bottle option to custom 750ml at ₱245
    fireEvent.change(screen.getByLabelText("Bottle volume 1 (ml)"), {
      target: { value: "750" },
    });
    fireEvent.change(screen.getByLabelText("Bottle price 1"), {
      target: { value: "245" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSaveItem).toHaveBeenCalledTimes(1);
    const saved = onSaveItem.mock.calls[0]?.[0];
    expect(saved.id).toBe("americano");
    expect(saved.drinkOptions?.bottleAvailable).toBe(true);
    expect(saved.drinkOptions?.bottleSizes?.[0]?.ml).toBe(750);
    expect(saved.drinkOptions?.bottleSizes?.[0]?.price).toBe(245);

    // Persist in mock store and verify online checkout + POS counter sale pricing
    mockSaveMenuItem(saved);

    const parsed = orderInput.safeParse({
      name: "Ana Reyes",
      phone: "09171234567",
      payment: "GCash",
      lines: [
        {
          itemId: "americano",
          qty: 2,
          size: "750ml",
          addons: ["Bottle", "100% sweetness", "Note: extra bold"],
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    const placed = mockPlaceOrder(parsed.data);
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.order.lines[0]?.price).toBe(245);
    expect(placed.order.total).toBe(490);

    const posSale = mockCreateSale({
      payment: "Cash",
      lines: [
        {
          itemId: "americano",
          qty: 1,
          size: "750ml",
          addons: ["Bottle"],
        },
      ],
    });
    expect(posSale.lines[0]?.price).toBe(245);
    expect(posSale.total).toBe(245);
  });
});

describe("Menu view modes and inline quantity stepper", () => {
  it("renders + Add at qty 0 and - qty + stepper when added", () => {
    const onAdd = vi.fn();
    const onIncrement = vi.fn();
    const onDecrement = vi.fn();

    const { rerender } = render(
      <MenuQuantityStepper
        qty={0}
        itemName="Spanish Latte"
        onAdd={onAdd}
        onIncrement={onIncrement}
        onDecrement={onDecrement}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add Spanish Latte" }));
    expect(onAdd).toHaveBeenCalledTimes(1);

    rerender(
      <MenuQuantityStepper
        qty={3}
        itemName="Spanish Latte"
        onAdd={onAdd}
        onIncrement={onIncrement}
        onDecrement={onDecrement}
      />,
    );

    expect(screen.getByText("3")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "One more Spanish Latte" }));
    fireEvent.click(screen.getByRole("button", { name: "One less Spanish Latte" }));
    expect(onIncrement).toHaveBeenCalledTimes(1);
    expect(onDecrement).toHaveBeenCalledTimes(1);
  });

  it("switches Grid, List, and Compact view modes in MenuViewModeSwitcher and MenuTab", () => {
    const onChange = vi.fn();
    render(<MenuViewModeSwitcher value="grid" onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(onChange).toHaveBeenCalledWith("list");
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    expect(onChange).toHaveBeenCalledWith("compact");

    const cafe = mockReadCafe();
    render(<MenuTab cafe={cafe} busy={false} onSaveItem={vi.fn()} onDeleteItem={vi.fn()} />);

    const gridBtn = screen.getAllByRole("button", { name: "Grid" })[1]!;
    const compactBtn = screen.getAllByRole("button", { name: "Compact" })[1]!;
    fireEvent.click(gridBtn);
    expect(gridBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(compactBtn);
    expect(compactBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("lets staff switch TillTab view modes and adjust order quantities inline with + and -", () => {
    const cafe = mockReadCafe();
    render(<TillTab cafe={cafe} busy={false} onCharge={vi.fn(async () => null)} />);

    // Switch to List and Compact views
    const listBtn = screen.getByRole("button", { name: "List" });
    fireEvent.click(listBtn);
    expect(listBtn).toHaveAttribute("aria-pressed", "true");

    const compactBtn = screen.getByRole("button", { name: "Compact" });
    fireEvent.click(compactBtn);
    expect(compactBtn).toHaveAttribute("aria-pressed", "true");

    // Pick a pastry (non-drink) so tapping + Add adds directly and switches to - 1 + stepper
    const pastry = cafe.items.find((i) => i.category === "Pastry")!;
    fireEvent.click(screen.getByRole("button", { name: `Add ${pastry.name} to ticket` }));

    const plusBtns = screen.getAllByRole("button", { name: `One more ${pastry.name}` });
    expect(plusBtns.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(plusBtns[0]!);
    expect(screen.getAllByText("2").length).toBeGreaterThanOrEqual(1);

    const minusBtns = screen.getAllByRole("button", { name: `One less ${pastry.name}` });
    fireEvent.click(minusBtns[0]!);
    fireEvent.click(screen.getAllByRole("button", { name: `One less ${pastry.name}` })[0]!);

    // Back to + Add once quantity reaches 0
    expect(
      screen.getByRole("button", { name: `Add ${pastry.name} to ticket` }),
    ).toBeInTheDocument();
  });
});
