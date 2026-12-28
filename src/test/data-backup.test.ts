import { describe, expect, it } from "vitest";

import {
  buildCustomersCsv,
  buildFullBackupJson,
  buildInventoryCsv,
  buildOrdersCsv,
  buildRecipesCsv,
  csvSafeCell,
  isBackupDue,
  parseBackupJson,
} from "@/lib/data-backup";
import { DEFAULT_CAFE_SETTINGS, type CafeSnapshot } from "@/lib/shop";

const SAMPLE_CAFE: CafeSnapshot = {
  settings: {
    ...DEFAULT_CAFE_SETTINGS,
    cafeName: "Roxpresso Test",
    currency: "₱",
    ingredientYields: {
      beans: { doseQty: 18, extractedMl: 40 },
    },
  },
  ingredients: [
    {
      id: "beans",
      name: "Coffee Beans",
      unit: "g",
      packSize: 1000,
      packCost: 800,
      stock: 500,
      lowAt: 200,
    },
    {
      id: "milk",
      name: "Fresh Milk",
      unit: "ml",
      packSize: 1000,
      packCost: 120,
      stock: 2000,
      lowAt: 500,
    },
    {
      id: "bottle",
      name: "Bottle",
      unit: "pc",
      packSize: 100,
      packCost: 500,
      stock: 80,
      lowAt: 20,
    },
  ],
  items: [
    {
      id: "latte",
      name: "Caramel Latte",
      category: "Coffee",
      price: 120,
      online: true,
      recipe: [
        { ingredientId: "beans", qty: 18 },
        { ingredientId: "milk", qty: 180 },
        { ingredientId: "bottle", qty: 1 },
      ],
    },
    {
      id: "cookie",
      name: "Cookie",
      category: "Pastry",
      price: 60,
      online: true,
      recipe: [],
    },
  ],
  sales: [
    {
      id: "sale-1",
      number: 1001,
      at: "2026-12-27T01:00:00.000Z",
      lines: [{ itemId: "latte", name: "Caramel Latte", qty: 2, price: 120 }],
      total: 240,
      payment: "cash",
      source: "counter",
      status: "completed",
      customer: "=HYPERLINK(1)",
      phone: "09171234567",
      rewardAwarded: true,
    },
  ],
  customers: [
    {
      phone: "09171234567",
      name: "Ana Santos",
      stamps: 2,
      points: 20,
      lifetimeVisits: 1,
      rewardsEarned: 0,
      rewardsRedeemed: 0,
      updatedAt: "2026-12-27T01:00:00.000Z",
    },
  ],
};

describe("data-backup", () => {
  it("neutralizes CSV formula injection for untrusted strings while preserving numbers", () => {
    expect(csvSafeCell("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvSafeCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(csvSafeCell(-42)).toBe("-42");
    expect(csvSafeCell('Latte, "Iced"')).toBe('"Latte, ""Iced"""');
  });

  it("builds a complete JSON backup with orders, customers, recipes, yields, and inventory", () => {
    const raw = buildFullBackupJson(SAMPLE_CAFE, "2026-12-27T08:00:00.000Z");
    const parsed = JSON.parse(raw);

    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.counts).toEqual({
      orders: 1,
      customers: 1,
      menuItems: 2,
      inventoryItems: 3,
    });
    expect(parsed.inventory[0].extractionYield).toEqual({ doseQty: 18, extractedMl: 40 });
    expect(parsed.menuAndRecipes[0].volumeSummary.totalMl).toBe(220);
    expect(parsed.menuAndRecipes[0].volumeSummary.excludedNames).toEqual(["Bottle"]);
    expect(parsed.orders).toHaveLength(1);
    expect(parsed.customers).toHaveLength(1);
  });

  it("round-trips an exported JSON backup cleanly through parseBackupJson and rejects bad files", () => {
    const raw = buildFullBackupJson(SAMPLE_CAFE, "2026-12-27T08:00:00.000Z");
    const res = parseBackupJson(raw);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.backup.data.inventory).toHaveLength(3);
    expect(res.backup.data.menuItems).toHaveLength(2);
    expect(res.backup.data.customers).toHaveLength(1);
    expect(res.backup.data.orders).toHaveLength(1);
    expect(res.backup.data.orders?.[0]).toMatchObject({
      payment: "Cash",
      status: "done",
      source: "counter",
    });
    // Helper computed properties are stripped from restored menu items
    expect("recipeDetails" in (res.backup.data.menuItems?.[0] ?? {})).toBe(false);
    expect("volumeSummary" in (res.backup.data.menuItems?.[0] ?? {})).toBe(false);

    expect(parseBackupJson("{not json").ok).toBe(false);
    expect(parseBackupJson(JSON.stringify({ unrelated: true })).ok).toBe(false);
  });

  it("builds valid CSVs for orders, customers, recipes, and inventory", () => {
    const ordersCsv = buildOrdersCsv(SAMPLE_CAFE);
    expect(ordersCsv).toContain("Order #,Date/Time");
    expect(ordersCsv).toContain("'=HYPERLINK(1)");
    expect(ordersCsv).toContain("2x Caramel Latte");

    const customersCsv = buildCustomersCsv(SAMPLE_CAFE);
    expect(customersCsv).toContain("Ana Santos");
    expect(customersCsv).toContain(",1,240,");

    const recipesCsv = buildRecipesCsv(SAMPLE_CAFE);
    expect(recipesCsv).toContain("Caramel Latte");
    expect(recipesCsv).toContain("40 ml extracted + 180 ml liquid");
    expect(recipesCsv).toContain("Cookie"); // items without recipes are preserved

    const inventoryCsv = buildInventoryCsv(SAMPLE_CAFE);
    expect(inventoryCsv).toContain("Coffee Beans");
    expect(inventoryCsv).toContain(",18,40,2.22");
  });

  it("computes scheduled backup due state accurately", () => {
    const now = Date.parse("2026-12-27T08:00:00.000Z");
    expect(
      isBackupDue(
        { schedule: "off", lastBackupAt: null, lastBackupFormat: null, lastBackupSummary: null },
        now,
      ),
    ).toBe(false);
    expect(
      isBackupDue(
        { schedule: "weekly", lastBackupAt: null, lastBackupFormat: null, lastBackupSummary: null },
        now,
      ),
    ).toBe(true);
    expect(
      isBackupDue(
        {
          schedule: "weekly",
          lastBackupAt: "2026-12-25T08:00:00.000Z",
          lastBackupFormat: "json",
          lastBackupSummary: "",
        },
        now,
      ),
    ).toBe(false);
    expect(
      isBackupDue(
        {
          schedule: "daily",
          lastBackupAt: "2026-12-25T08:00:00.000Z",
          lastBackupFormat: "json",
          lastBackupSummary: "",
        },
        now,
      ),
    ).toBe(true);
  });
});
