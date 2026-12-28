import { describe, expect, it } from "vitest";

import { sortMenuItemsByOrder, sortMenuItemsForCategory } from "@/lib/shop";

describe("sortMenuItemsByOrder", () => {
  const items = [
    { id: "a", name: "Americano" },
    { id: "b", name: "Latte" },
    { id: "c", name: "Mocha" },
    { id: "d", name: "Matcha" },
  ];

  it("keeps original order when itemOrder is empty or missing", () => {
    expect(sortMenuItemsByOrder(items, null).map((i) => i.id)).toEqual(["a", "b", "c", "d"]);
    expect(sortMenuItemsByOrder(items, { itemOrder: [] }).map((i) => i.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
  });

  it("places ordered items first and preserves relative order for newly added items", () => {
    const sorted = sortMenuItemsByOrder(items, { itemOrder: ["c", "a"] });
    expect(sorted.map((i) => i.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("ignores stale ids in itemOrder that no longer exist", () => {
    const sorted = sortMenuItemsByOrder(items, { itemOrder: ["deleted", "d", "b"] });
    expect(sorted.map((i) => i.id)).toEqual(["d", "b", "a", "c"]);
  });
});

describe("sortMenuItemsForCategory", () => {
  it("applies custom category ordering independently of primary category order", () => {
    const ubeDreams = [
      { id: "dulce-ube", name: "Dulce Ube", category: "Coffee" },
      { id: "ube-cloud", name: "Ube Cloud", category: "Milk Base" },
      { id: "ube-shot", name: "Ube Shot", category: "Ube Dreams" },
    ];
    const hc = {
      itemOrder: ["dulce-ube", "ube-cloud", "ube-shot"],
      categoryItemOrder: {
        "ube dreams": ["ube-shot", "ube-cloud", "dulce-ube"],
      },
    };
    expect(sortMenuItemsForCategory(ubeDreams, "Ube Dreams", hc).map((i) => i.id)).toEqual([
      "ube-shot",
      "ube-cloud",
      "dulce-ube",
    ]);
    // Other categories still fall back to global itemOrder
    expect(sortMenuItemsForCategory(ubeDreams, "Coffee", hc).map((i) => i.id)).toEqual([
      "dulce-ube",
      "ube-cloud",
      "ube-shot",
    ]);
  });
});
