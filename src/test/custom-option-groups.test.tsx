import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { DrinkCustomizerSheet } from "@/components/home/DrinkCustomizerSheet";
import { MenuTab } from "@/components/staff/MenuTab";
import { mockReadCafe, mockResetExamples, mockSaveMenuItem } from "@/lib/cafe-mock.server";
import { buildCartEntryKey, cartEntryToAddons, formatCartEntrySubtitle } from "@/lib/menu-metadata";
import {
  resolveCustomAddonsUpcharge,
  resolveOrderLineUnitPrice,
  type DrinkOptionsConfig,
} from "@/lib/shop";

afterEach(() => {
  cleanup();
});

const SAMPLE_OPTIONS: DrinkOptionsConfig = {
  temperatureEnabled: true,
  hotAvailable: true,
  icedAvailable: true,
  cupSizeEnabled: true,
  regularSizeAvailable: true,
  largeSizeAvailable: true,
  sweetnessEnabled: true,
  sweetnessLevels: ["100%", "75%", "50%"],
  customGroups: [
    {
      id: "ice",
      name: "Ice Level",
      multiSelect: false,
      options: [
        { id: "ice-reg", label: "Regular Ice", price: 0 },
        { id: "ice-less", label: "Less Ice", price: 0 },
        { id: "ice-extra", label: "Extra Ice", price: 0 },
      ],
    },
    {
      id: "shot",
      name: "Espresso Shot",
      multiSelect: false,
      options: [
        { id: "shot-1", label: "Single Shot", price: 0 },
        { id: "shot-2", label: "Double Shot", price: 30 },
        { id: "shot-3", label: "Triple Shot", price: 55 },
      ],
    },
    {
      id: "addons",
      name: "Add-ons",
      multiSelect: true,
      options: [
        { id: "ao-oat", label: "Oat Milk", price: 30 },
        { id: "ao-syrup", label: "Vanilla Syrup", price: 20 },
      ],
    },
  ],
};

describe("custom option groups pricing and cart helpers", () => {
  test("resolveCustomAddonsUpcharge and resolveOrderLineUnitPrice compute upcharges safely", () => {
    const item = { price: 120, drinkOptions: SAMPLE_OPTIONS };

    // Cup size (16oz = +20) + Double Shot (+30) + Oat Milk (+30) + Vanilla Syrup (+20) = 220
    const addons = [
      "Iced",
      "Ice Level: Less Ice",
      "Espresso Shot: Double Shot",
      "Add-ons: Oat Milk",
      "Add-ons: Vanilla Syrup",
      "Note: Double Shot please",
    ];
    expect(resolveCustomAddonsUpcharge(item, addons)).toBe(80);
    expect(resolveOrderLineUnitPrice(item, "16oz Large", addons)).toBe(220);

    // Single-select group prevents duplicate charging
    const tampered = ["Espresso Shot: Double Shot", "Espresso Shot: Triple Shot"];
    expect(resolveCustomAddonsUpcharge(item, tampered)).toBe(30);
  });

  test("cart key, subtitle, and addons include custom selections", () => {
    const selections = ["Ice Level: Less Ice", "Espresso Shot: Double Shot"];
    const key1 = buildCartEntryKey({
      itemId: "spanish-latte",
      temperature: "Iced",
      size: "12oz Regular",
      customSelections: selections,
    });
    const key2 = buildCartEntryKey({
      itemId: "spanish-latte",
      temperature: "Iced",
      size: "12oz Regular",
      customSelections: ["Ice Level: Extra Ice", "Espresso Shot: Single Shot"],
    });
    expect(key1).not.toBe(key2);

    const subtitle = formatCartEntrySubtitle({
      temperature: "Iced",
      size: "12oz Regular",
      customSelections: selections,
    });
    expect(subtitle).toContain("Ice Level: Less Ice");
    expect(subtitle).toContain("Espresso Shot: Double Shot");

    expect(cartEntryToAddons({ temperature: "Iced", customSelections: selections })).toEqual([
      "Iced",
      "Ice Level: Less Ice",
      "Espresso Shot: Double Shot",
    ]);
  });

  test("mockSaveMenuItem persists customGroups for drinks and pastries", () => {
    mockResetExamples();
    const cafe = mockReadCafe();
    const drink = cafe.items.find((i) => i.category === "Coffee")!;
    const pastry = cafe.items.find((i) => i.category === "Pastry")!;

    mockSaveMenuItem({ ...drink, drinkOptions: SAMPLE_OPTIONS });
    const savedDrink = mockReadCafe().items.find((i) => i.id === drink.id)!;
    expect(savedDrink.drinkOptions?.customGroups?.map((g) => g.name)).toEqual([
      "Ice Level",
      "Espresso Shot",
      "Add-ons",
    ]);

    const pastryGroup = [
      {
        id: "prep",
        name: "Preparation",
        multiSelect: false,
        options: [
          { id: "warm", label: "Warmed", price: 0 },
          { id: "butter", label: "Extra Butter", price: 15 },
        ],
      },
    ];
    mockSaveMenuItem({
      ...pastry,
      drinkOptions: {
        ...SAMPLE_OPTIONS,
        temperatureEnabled: false,
        cupSizeEnabled: false,
        sweetnessEnabled: false,
        customGroups: pastryGroup,
      },
    });
    const savedPastry = mockReadCafe().items.find((i) => i.id === pastry.id)!;
    expect(savedPastry.drinkOptions?.temperatureEnabled).toBe(false);
    expect(savedPastry.drinkOptions?.customGroups?.[0]?.name).toBe("Preparation");
  });
});

describe("custom option groups UI", () => {
  test("DrinkCustomizerSheet renders custom groups, updates live price, and submits selections", () => {
    const onAddToCart = vi.fn();
    render(
      <DrinkCustomizerSheet
        item={{
          id: "spanish-latte",
          name: "Spanish Latte",
          category: "Coffee",
          price: 120,
          image: null,
          soldOut: false,
          drinkOptions: SAMPLE_OPTIONS,
        }}
        currency="₱"
        onClose={vi.fn()}
        onAddToCart={onAddToCart}
      />,
    );

    expect(screen.getByText("Ice Level")).toBeInTheDocument();
    expect(screen.getByText("Espresso Shot")).toBeInTheDocument();
    expect(screen.getByText("Add-ons")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Less Ice/i }));
    fireEvent.click(screen.getByRole("button", { name: /Double Shot/i }));
    fireEvent.click(screen.getByRole("button", { name: /Oat Milk/i }));

    // Base 120 + Double Shot 30 + Oat Milk 30 = ₱180
    expect(screen.getByRole("button", { name: /Add to Cart · ₱180/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Add to Cart · ₱180/i }));
    expect(onAddToCart).toHaveBeenCalledWith(
      expect.objectContaining({
        customSelections: [
          "Ice Level: Less Ice",
          "Espresso Shot: Double Shot",
          "Add-ons: Oat Milk",
        ],
      }),
    );
  });

  test("MenuTab lets owner quick-add Ice Level and Espresso Shot presets and save", () => {
    mockResetExamples();
    const cafe = mockReadCafe();
    const onSaveItem = vi.fn();

    render(
      <MenuTab
        cafe={cafe}
        busy={false}
        onSaveItem={onSaveItem}
        onDeleteItem={vi.fn()}
        onSaveCategories={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "+ Ice Level" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Espresso Shot" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSaveItem).toHaveBeenCalledWith(
      expect.objectContaining({
        drinkOptions: expect.objectContaining({
          customGroups: expect.arrayContaining([
            expect.objectContaining({ name: "Ice Level", multiSelect: false }),
            expect.objectContaining({ name: "Espresso Shot", multiSelect: false }),
          ]),
        }),
      }),
    );
  });
});
