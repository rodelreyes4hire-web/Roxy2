import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { DrinkCustomizerSheet } from "@/components/home/DrinkCustomizerSheet";
import { MenuTab } from "@/components/staff/MenuTab";
import {
  mockDeleteMenuItem,
  mockReadCafe,
  mockReadShop,
  mockResetExamples,
  mockSaveMenuItem,
} from "@/lib/cafe-mock.server";
import { getMenuItemDisplayInfo } from "@/lib/menu-metadata";
import { DEFAULT_HOME_CONTENT, resolveItemDescription } from "@/lib/shop";

afterEach(() => {
  cleanup();
});

describe("custom product descriptions", () => {
  test("resolveItemDescription and getMenuItemDisplayInfo prefer custom copy over defaults", () => {
    const base = {
      id: "spanish-latte",
      name: "Spanish Latte",
      category: "Coffee" as const,
      description: "Double ristretto with velvety sweetened milk and cinnamon.",
    };

    expect(resolveItemDescription(base)).toBe(base.description);
    expect(getMenuItemDisplayInfo(base).description).toBe(base.description);

    // Clearing reverts cleanly to built-in metadata default
    const cleared = { ...base, description: "   " };
    expect(resolveItemDescription(cleared)).toBeUndefined();
    expect(getMenuItemDisplayInfo(cleared).description).toBe(
      "Bold espresso swirled with silky condensed milk",
    );

    // Works for pastries too
    const pastry = {
      id: "ensaymada",
      name: "Ensaymada",
      category: "Pastry" as const,
      description: "Warm brioche topped with cultured butter and aged edam.",
    };
    expect(getMenuItemDisplayInfo(pastry).description).toBe(pastry.description);
  });

  test("mockSaveMenuItem persists, hydrates, clears, and cleans up descriptions", () => {
    mockResetExamples();
    const cafe = mockReadCafe();
    const first = cafe.items[0]!;
    const customCopy = "House signature espresso with toasted brown sugar cream.";

    mockSaveMenuItem({ ...first, description: customCopy });
    expect(mockReadCafe().items.find((i) => i.id === first.id)?.description).toBe(customCopy);
    expect(mockReadShop().items.find((i) => i.id === first.id)?.description).toBe(customCopy);
    expect(mockReadCafe().settings.homeContent?.itemDescriptions?.[first.id]).toBe(customCopy);

    // Clearing removes the override cleanly
    mockSaveMenuItem({ ...first, description: "" });
    expect(mockReadCafe().items.find((i) => i.id === first.id)?.description).toBeUndefined();
    expect(mockReadCafe().settings.homeContent?.itemDescriptions?.[first.id]).toBeUndefined();

    // Deleting an item removes any stored description
    mockSaveMenuItem({ ...first, description: customCopy });
    mockDeleteMenuItem(first.id);
    expect(mockReadCafe().settings.homeContent?.itemDescriptions?.[first.id]).toBeUndefined();
  });

  test("MenuTab lets owner edit, clear, and save a custom product description", () => {
    mockResetExamples();
    const base = mockReadCafe();
    const first = base.items[0]!;
    const onSaveItem = vi.fn();
    const cafe = {
      ...base,
      items: [{ ...first, description: "Saved tasting note." }, ...base.items.slice(1)],
      settings: {
        ...base.settings,
        homeContent: {
          ...(base.settings.homeContent ?? DEFAULT_HOME_CONTENT),
          itemDescriptions: { [first.id]: "Saved tasting note." },
        },
      },
    };

    render(
      <MenuTab
        cafe={cafe}
        busy={false}
        onSaveItem={onSaveItem}
        onDeleteItem={vi.fn()}
        onSaveCategories={vi.fn()}
      />,
    );

    const textarea = screen.getByLabelText("Description") as HTMLTextAreaElement;
    expect(textarea.value).toBe("Saved tasting note.");

    fireEvent.change(textarea, {
      target: { value: "Silky espresso with roasted hazelnut finish." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveItem).toHaveBeenCalledWith(
      expect.objectContaining({
        id: first.id,
        description: "Silky espresso with roasted hazelnut finish.",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Clear description" }));
    expect(textarea.value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSaveItem).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: first.id,
        description: "",
      }),
    );
  });

  test("DrinkCustomizerSheet renders custom product description", () => {
    const customCopy = "Bright citrus espresso over crystal ice.";
    render(
      <DrinkCustomizerSheet
        item={{
          id: "citrus-espresso",
          name: "Citrus Espresso",
          category: "Coffee",
          description: customCopy,
          price: 145,
          image: null,
          soldOut: false,
        }}
        currency="₱"
        onClose={vi.fn()}
        onAddToCart={vi.fn()}
      />,
    );
    expect(screen.getByText(customCopy)).toBeInTheDocument();
  });
});
