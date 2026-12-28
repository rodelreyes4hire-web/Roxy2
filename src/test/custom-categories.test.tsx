import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { MenuTab } from "@/components/staff/MenuTab";
import { TillTab } from "@/components/staff/TillTab";
import {
  mockReadCafe,
  mockResetExamples,
  mockSaveMenuItem,
  mockUpdateSettings,
} from "@/lib/cafe-mock.server";
import {
  DEFAULT_HOME_CONTENT,
  isBuiltInCategory,
  itemMatchesCategory,
  resolveItemCategories,
  resolveMenuCategories,
  toDbCategory,
} from "@/lib/shop";
import { mockReadShop } from "@/lib/cafe-mock.server";

afterEach(() => {
  cleanup();
});

describe("custom menu categories helpers", () => {
  test("resolveMenuCategories combines defaults, custom categories, and item categories uniquely", () => {
    const cats = resolveMenuCategories(
      { ...DEFAULT_HOME_CONTENT, customCategories: ["Matcha", "coffee", "Frappes"] },
      [
        { category: "Tea" },
        { category: "matcha", categories: ["matcha", "Ube Series"] },
        { category: "Pastry" },
      ],
    );
    expect(cats).toEqual([
      "Coffee",
      "Not coffee",
      "Pastry",
      "Matcha",
      "Frappes",
      "Tea",
      "Ube Series",
    ]);
  });

  test("resolveItemCategories and itemMatchesCategory keep primary first and match case-insensitively", () => {
    const item = {
      id: "espresso",
      category: "Coffee",
      categories: ["Ube Series", "coffee", "UBE SERIES"],
    };
    const homeContent = {
      ...DEFAULT_HOME_CONTENT,
      itemCategoryLists: { espresso: ["Coffee", "Ube Series", "Signature"] },
    };

    expect(resolveItemCategories(item)).toEqual(["Coffee", "Ube Series"]);
    expect(resolveItemCategories(item, homeContent)).toEqual(["Coffee", "Ube Series", "Signature"]);
    expect(itemMatchesCategory(item, "ube series")).toBe(true);
    expect(itemMatchesCategory(item, "Coffee")).toBe(true);
    expect(itemMatchesCategory(item, "Pastry")).toBe(false);
    expect(itemMatchesCategory(item, "signature", homeContent)).toBe(true);
  });

  test("toDbCategory maps custom categories safely to built-in DB enum value", () => {
    expect(isBuiltInCategory("Coffee")).toBe(true);
    expect(isBuiltInCategory("Not coffee")).toBe(true);
    expect(isBuiltInCategory("Pastry")).toBe(true);
    expect(isBuiltInCategory("Matcha")).toBe(false);
    expect(toDbCategory("Pastry")).toBe("Pastry");
    expect(toDbCategory("Matcha")).toBe("Coffee");
  });

  test("mockSaveMenuItem and mockUpdateSettings persist and cleanly remove custom categories", () => {
    mockResetExamples();
    const cafe = mockReadCafe();
    const item = cafe.items[0]!;
    mockSaveMenuItem({ ...item, category: "Matcha" });
    const afterSave = mockReadCafe();
    expect(afterSave.items.find((i) => i.id === item.id)?.category).toBe("Matcha");
    expect(afterSave.settings.homeContent?.customCategories).toContain("Matcha");

    mockUpdateSettings({
      homeContent: {
        ...(afterSave.settings.homeContent ?? DEFAULT_HOME_CONTENT),
        customCategories: [],
        itemCategories: {},
      },
    });
    const afterRemove = mockReadCafe();
    expect(afterRemove.items.find((i) => i.id === item.id)?.category).toBe("Coffee");
  });

  test("mockSaveMenuItem persists multi-category items across shop and cafe reads and strips removed categories", () => {
    mockResetExamples();
    const cafe = mockReadCafe();
    const espresso = cafe.items[0]!;
    mockSaveMenuItem({
      ...espresso,
      category: "Coffee",
      categories: ["Coffee", "Ube Series"],
    });

    const afterCafe = mockReadCafe();
    const afterShop = mockReadShop();
    expect(afterCafe.items.find((i) => i.id === espresso.id)?.categories).toEqual([
      "Coffee",
      "Ube Series",
    ]);
    expect(afterShop.items.find((i) => i.id === espresso.id)?.categories).toEqual([
      "Coffee",
      "Ube Series",
    ]);
    expect(afterCafe.settings.homeContent?.customCategories).toContain("Ube Series");

    mockUpdateSettings({
      homeContent: {
        ...(afterCafe.settings.homeContent ?? DEFAULT_HOME_CONTENT),
        customCategories: [],
      },
    });
    const afterRemove = mockReadCafe();
    expect(afterRemove.items.find((i) => i.id === espresso.id)?.categories).toEqual(["Coffee"]);
    expect(afterRemove.items.find((i) => i.id === espresso.id)?.category).toBe("Coffee");
  });
});

describe("MenuTab & TillTab custom categories UI", () => {
  test("lets owner add and remove custom categories in MenuTab and updates dropdown", () => {
    mockResetExamples();
    const base = mockReadCafe();
    const first = base.items[0]!;
    const cafe = {
      ...base,
      items: [{ ...first, category: "Frappes" }, ...base.items.slice(1)],
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          customCategories: ["Frappes"],
          itemCategories: { [first.id]: "Frappes" },
        },
      },
    };
    const onSaveCategories = vi.fn();

    render(
      <MenuTab
        cafe={cafe}
        busy={false}
        onSaveItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onSaveCategories={onSaveCategories}
      />,
    );

    const catSelect = screen.getByLabelText("Category") as HTMLSelectElement;
    const optionLabels = Array.from(catSelect.options).map((o) => o.textContent);
    expect(optionLabels).toContain("Frappes");

    fireEvent.click(screen.getByRole("button", { name: /Categories \(4\)/i }));
    fireEvent.change(screen.getByLabelText("New category name"), {
      target: { value: "Matcha" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Add Category/i }));
    expect(onSaveCategories).toHaveBeenCalledWith(
      ["Frappes", "Matcha"],
      { [first.id]: "Frappes" },
      {},
      {
        categoryOrder: ["Coffee", "Not coffee", "Pastry", "Frappes", "Matcha"],
        hiddenCategories: [],
      },
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove category Frappes" }));
    expect(onSaveCategories).toHaveBeenCalledWith(
      [],
      {},
      {},
      { categoryOrder: ["Coffee", "Not coffee", "Pastry"], hiddenCategories: [] },
    );
  });

  test("lets owner rename, reposition, and delete existing built-in categories in MenuTab", () => {
    mockResetExamples();
    const base = mockReadCafe();
    const coffeeItems = base.items.filter((i) => i.category === "Coffee");
    const onSaveCategories = vi.fn();

    render(
      <MenuTab
        cafe={base}
        busy={false}
        onSaveItem={vi.fn()}
        onDeleteItem={vi.fn()}
        onSaveCategories={onSaveCategories}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Categories \(3\)/i }));

    // Reposition Pastry up above Not coffee
    fireEvent.click(screen.getByRole("button", { name: "Move Pastry up" }));
    expect(onSaveCategories).toHaveBeenCalledWith(
      [],
      {},
      {},
      { categoryOrder: ["Coffee", "Pastry", "Not coffee"], hiddenCategories: [] },
    );

    // Rename Coffee -> Espresso
    fireEvent.click(screen.getByRole("button", { name: "Rename category Coffee" }));
    const renameInput = screen.getByLabelText("Rename Coffee input");
    fireEvent.change(renameInput, { target: { value: "Espresso" } });
    fireEvent.click(screen.getByRole("button", { name: "Save category name" }));

    const expectedOverrides = Object.fromEntries(coffeeItems.map((i) => [i.id, "Espresso"]));
    expect(onSaveCategories).toHaveBeenCalledWith(
      ["Espresso"],
      expectedOverrides,
      {},
      { categoryOrder: ["Espresso", "Not coffee", "Pastry"], hiddenCategories: ["Coffee"] },
    );

    // Delete built-in Not coffee
    const notCoffeeItems = base.items.filter((i) => i.category === "Not coffee");
    fireEvent.click(screen.getByRole("button", { name: "Remove category Not coffee" }));
    expect(onSaveCategories).toHaveBeenCalledWith(
      [],
      Object.fromEntries(notCoffeeItems.map((i) => [i.id, "Coffee"])),
      {},
      { categoryOrder: ["Coffee", "Pastry"], hiddenCategories: ["Not coffee"] },
    );
  });

  test("resolveMenuCategories and mockUpdateSettings respect categoryOrder and hiddenCategories", () => {
    const cats = resolveMenuCategories(
      {
        ...DEFAULT_HOME_CONTENT,
        categoryOrder: ["Pastry", "Espresso", "Not coffee"],
        customCategories: ["Espresso"],
        hiddenCategories: ["Coffee"],
      },
      [{ category: "Coffee" }, { category: "Pastry" }],
    );
    expect(cats).toEqual(["Pastry", "Espresso", "Not coffee"]);

    mockResetExamples();
    const cafe = mockReadCafe();
    const coffeeItems = cafe.items.filter((i) => i.category === "Coffee");
    const pastryItems = cafe.items.filter((i) => i.category === "Pastry");

    mockUpdateSettings({
      homeContent: {
        ...(cafe.settings.homeContent ?? DEFAULT_HOME_CONTENT),
        customCategories: ["Espresso"],
        categoryOrder: ["Espresso", "Not coffee"],
        hiddenCategories: ["Coffee", "Pastry"],
        itemCategories: {
          ...Object.fromEntries(coffeeItems.map((i) => [i.id, "Espresso"])),
          ...Object.fromEntries(pastryItems.map((i) => [i.id, "Espresso"])),
        },
        itemCategoryLists: {},
      },
    });

    const updated = mockReadCafe();
    expect(resolveMenuCategories(updated.settings.homeContent, updated.items)).toEqual([
      "Espresso",
      "Not coffee",
    ]);
    for (const item of [...coffeeItems, ...pastryItems]) {
      expect(updated.items.find((i) => i.id === item.id)?.category).toBe("Espresso");
    }
  });

  test("lets owner toggle additional categories on a drink and displays it under each heading", () => {
    mockResetExamples();
    const base = mockReadCafe();
    const first = base.items[0]!;
    const cafe = {
      ...base,
      items: [
        { ...first, category: "Coffee", categories: ["Coffee", "Ube Series"] },
        ...base.items.slice(1),
      ],
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          customCategories: ["Ube Series", "Matcha"],
          itemCategoryLists: { [first.id]: ["Coffee", "Ube Series"] },
        },
      },
    };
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

    const group = screen.getByRole("group", { name: "Additional categories" });
    const ubeChip = group.querySelector('button[aria-pressed="true"]');
    expect(ubeChip?.textContent).toContain("Ube Series");

    // Item appears in both Coffee and Ube Series sections in the menu list
    expect(
      screen.getAllByRole("button", { name: new RegExp(first.name) }).length,
    ).toBeGreaterThanOrEqual(2);

    const matchaButton = Array.from(group.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Matcha"),
    );
    expect(matchaButton).toBeTruthy();
    fireEvent.click(matchaButton!);
    expect(matchaButton).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: first.id,
        category: "Coffee",
        categories: ["Coffee", "Ube Series", "Matcha"],
      }),
    );
  });

  test("TillTab displays custom category filter buttons and shows multi-category items under both", () => {
    mockResetExamples();
    const base = mockReadCafe();
    const first = base.items[0]!;
    const cafe = {
      ...base,
      items: [
        { ...first, category: "Coffee", categories: ["Coffee", "Ube Series"] },
        ...base.items.slice(1),
      ],
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          customCategories: ["Ube Series", "Matcha", "Refreshers"],
          itemCategoryLists: { [first.id]: ["Coffee", "Ube Series"] },
        },
      },
    };

    render(<TillTab cafe={cafe} busy={false} onCharge={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Matcha" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refreshers" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Coffee" }));
    expect(screen.getByText(first.name)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Ube Series" }));
    expect(screen.getByText(first.name)).toBeInTheDocument();
  });
});
