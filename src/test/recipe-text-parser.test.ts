import { describe, expect, it } from "vitest";

import { buildIngredientId, parseRecipeText } from "@/lib/recipe-text-parser";
import type { Ingredient } from "@/lib/shop";

const SAMPLE_STOCK: Ingredient[] = [
  {
    id: "coffee-beans",
    name: "Coffee Beans",
    unit: "g",
    packSize: 1000,
    packCost: 850,
    stock: 2000,
    lowAt: 300,
  },
  {
    id: "fresh-milk",
    name: "Emborg Fresh Milk (Full Cream)",
    unit: "ml",
    packSize: 1000,
    packCost: 110,
    stock: 5000,
    lowAt: 1000,
  },
  {
    id: "vanilla-syrup",
    name: "TS Creamy Vanilla Syrup",
    unit: "ml",
    packSize: 750,
    packCost: 420,
    stock: 1500,
    lowAt: 250,
  },
  {
    id: "bottle-250",
    name: "Bottle",
    unit: "pc",
    packSize: 100,
    packCost: 600,
    stock: 100,
    lowAt: 20,
  },
];

describe("parseRecipeText", () => {
  it("extracts the exact tab-separated Caramel latte recipe and matches stock safely", () => {
    const input = `Caramel latte
ingredient\tMeasurement
Caramel syrup\t10 ml
Chocolate sauce\t20 g
Double espresso\t36 g
Full-cream milk\t180 ml
Total\tApprox. 250 ml`;

    const result = parseRecipeText(input, SAMPLE_STOCK);

    expect(result.name).toBe("Caramel latte");
    expect(result.reportedTotal).toBe("Approx. 250 ml");
    expect(result.rows).toHaveLength(4);

    // Caramel syrup must NOT falsely match Vanilla syrup
    expect(result.rows[0]).toMatchObject({
      name: "Caramel syrup",
      qty: 10,
      unit: "ml",
      matchedIngredientId: null,
    });

    expect(result.rows[1]).toMatchObject({
      name: "Chocolate sauce",
      qty: 20,
      unit: "g",
      matchedIngredientId: null,
    });

    // Double espresso (g) should fuzzy-match Coffee Beans (g)
    expect(result.rows[2]).toMatchObject({
      name: "Double espresso",
      qty: 36,
      unit: "g",
      matchedIngredientId: "coffee-beans",
    });

    // Full-cream milk (ml) should fuzzy-match Emborg Fresh Milk (Full Cream) (ml)
    expect(result.rows[3]).toMatchObject({
      name: "Full-cream milk",
      qty: 180,
      unit: "ml",
      matchedIngredientId: "fresh-milk",
    });
  });

  it("handles bulleted, colon-separated, leading-qty, price lines, and unit conversions", () => {
    const input = `Recipe: Iced Matcha
Price: ₱165
- Vanilla syrup: 15ml
- 0.2 L Full-cream milk
* 2 pcs Bottle`;

    const result = parseRecipeText(input, SAMPLE_STOCK);

    expect(result.name).toBe("Iced Matcha");
    expect(result.price).toBe(165);
    expect(result.rows).toHaveLength(3);
    expect(result.rows[0]).toMatchObject({
      name: "Vanilla syrup",
      qty: 15,
      unit: "ml",
      matchedIngredientId: "vanilla-syrup",
    });
    expect(result.rows[1]).toMatchObject({
      name: "Full-cream milk",
      qty: 200,
      unit: "ml",
      matchedIngredientId: "fresh-milk",
    });
    expect(result.rows[2]).toMatchObject({
      name: "Bottle",
      qty: 2,
      unit: "pc",
      matchedIngredientId: "bottle-250",
    });
  });

  it("creates unique ingredient IDs without colliding with existing stock", () => {
    const ids = new Set(["ing-caramel-syrup"]);
    expect(buildIngredientId("Caramel syrup", ids)).toBe("ing-caramel-syrup-2");
    expect(buildIngredientId("Chocolate Sauce!", ids)).toBe("ing-chocolate-sauce");
  });
});
