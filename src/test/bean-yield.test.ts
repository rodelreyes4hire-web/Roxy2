import { describe, expect, it } from "vitest";

import {
  extractedVolumeMl,
  formatRecipeVolumeBreakdown,
  recipeVolumeSummary,
  yieldRatio,
  type Ingredient,
  type IngredientYield,
} from "@/lib/shop";

describe("bean extraction yield calculations", () => {
  const beans: Ingredient = {
    id: "beans",
    name: "Coffee Beans",
    unit: "g",
    packSize: 1000,
    packCost: 850,
    stock: 1000,
    lowAt: 200,
  };
  const milk: Ingredient = {
    id: "milk",
    name: "Emborg Fresh Milk",
    unit: "ml",
    packSize: 1000,
    packCost: 110,
    stock: 1000,
    lowAt: 200,
  };
  const syrup: Ingredient = {
    id: "syrup",
    name: "TS Creamy Vanilla Syrup",
    unit: "ml",
    packSize: 750,
    packCost: 350,
    stock: 750,
    lowAt: 100,
  };
  const powder: Ingredient = {
    id: "powder",
    name: "TS Uber Powder",
    unit: "g",
    packSize: 1000,
    packCost: 420,
    stock: 1000,
    lowAt: 150,
  };
  const bottle: Ingredient = {
    id: "bottle",
    name: "Bottle",
    unit: "pc",
    packSize: 50,
    packCost: 250,
    stock: 50,
    lowAt: 10,
  };

  const yields: Record<string, IngredientYield> = {
    beans: { doseQty: 18, extractedMl: 40 },
  };

  it("computes brew ratio and total extracted ml for doses and full bag stock", () => {
    expect(yieldRatio(yields.beans)).toBeCloseTo(40 / 18, 4);
    expect(extractedVolumeMl(18, yields.beans)).toBe(40);
    expect(extractedVolumeMl(9, yields.beans)).toBe(20);
    expect(extractedVolumeMl(1000, yields.beans)).toBeCloseTo(2222.2, 1);
    expect(extractedVolumeMl(18, null)).toBe(0);
  });

  it("includes extracted coffee, liquids, and other grams while excluding bottles (pc)", () => {
    const bottledYields: Record<string, IngredientYield> = {
      beans: { doseQty: 18, extractedMl: 36 },
    };
    const recipe = {
      recipe: [
        { ingredientId: "beans", qty: 36 },
        { ingredientId: "milk", qty: 173 },
        { ingredientId: "bottle", qty: 1 },
        { ingredientId: "syrup", qty: 5 },
        { ingredientId: "powder", qty: 20 },
      ],
    };

    const vol = recipeVolumeSummary(recipe, [beans, milk, syrup, powder, bottle], bottledYields);
    expect(vol.hasYieldData).toBe(true);
    expect(vol.extractedMl).toBe(72);
    expect(vol.liquidMl).toBe(178);
    expect(vol.otherGrams).toBe(20);
    expect(vol.totalMl).toBe(270);
    expect(vol.shots).toBe(2);
    expect(vol.excludedNames).toEqual(["Bottle"]);
    expect(formatRecipeVolumeBreakdown(vol)).toBe("72 ml extracted + 178 ml liquid + 20 g other");
  });

  it("works when no bean extraction yield is configured yet", () => {
    const ingredients = [beans, milk];
    const vol = recipeVolumeSummary(
      {
        recipe: [
          { ingredientId: "beans", qty: 18 },
          { ingredientId: "milk", qty: 150 },
        ],
      },
      ingredients,
      {},
    );
    expect(vol.hasYieldData).toBe(false);
    expect(vol.extractedMl).toBe(0);
    expect(vol.liquidMl).toBe(150);
    expect(vol.otherGrams).toBe(18);
    expect(vol.totalMl).toBe(168);
  });
});
