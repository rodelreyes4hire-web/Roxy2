import { expect, test } from "bun:test";

import {
  amount,
  foodCostShare,
  phoneGroups,
  itemCost,
  money,
  parseNumber,
  servingsLeft,
  stockAfterSale,
  suggestedPrice,
  unitCost,
  type Ingredient,
  type MenuItem,
} from "./cafe";

const beans: Ingredient = {
  id: "beans",
  name: "Beans",
  unit: "g",
  packSize: 1000,
  packCost: 850,
  stock: 100,
  lowAt: 500,
};
const milk: Ingredient = {
  id: "milk",
  name: "Milk",
  unit: "ml",
  packSize: 1000,
  packCost: 100,
  stock: 1000,
  lowAt: 300,
};
const latte: MenuItem = {
  id: "latte",
  name: "Latte",
  category: "Coffee",
  price: 150,
  online: true,
  recipe: [
    { ingredientId: "beans", qty: 18 },
    { ingredientId: "milk", qty: 200 },
  ],
};

test("an ingredient's unit cost is its pack price divided by its pack size", () => {
  expect(unitCost(beans)).toBeCloseTo(0.85);
});

test("an item costs the sum of its recipe amounts at unit cost", () => {
  expect(itemCost(latte, [beans, milk])).toBeCloseTo(18 * 0.85 + 200 * 0.1);
});

test("food cost share is cost over price", () => {
  expect(foodCostShare(45, 150)).toBeCloseTo(0.3);
});

test("the suggested price keeps cost within the target and rounds up to the next 5", () => {
  expect(suggestedPrice(42.6, 0.3)).toBe(145);
  expect(suggestedPrice(45, 0.3)).toBe(150);
});

test("a sale takes each recipe amount times the quantity off the stock, never below zero", () => {
  const after = stockAfterSale(
    [beans, milk],
    [latte],
    [{ itemId: "latte", name: "Latte", qty: 2, price: 150 }],
  );
  expect(after[0].stock).toBe(64);
  expect(after[1].stock).toBe(600);
  const drained = stockAfterSale(
    [beans, milk],
    [latte],
    [{ itemId: "latte", name: "Latte", qty: 9, price: 150 }],
  );
  expect(drained[0].stock).toBe(0);
});

test("servings left is set by the ingredient that runs out first", () => {
  expect(servingsLeft(latte, [beans, milk])).toBe(5);
});

test("money and amounts read the way people write them", () => {
  expect(money(1250, "₱")).toBe("₱1,250");
  expect(money(42.6, "₱")).toBe("₱42.60");
  expect(amount(2400, "g")).toBe("2.4 kg");
  expect(parseNumber("₱1,250.50")).toBe(1250.5);
});

test("a GCash number is shown in groups of four, three and four", () => {
  expect(phoneGroups("09171234567")).toBe("0917 123 4567");
  expect(phoneGroups("0917-123 4567")).toBe("0917 123 4567");
});
