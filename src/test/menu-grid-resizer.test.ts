import { describe, expect, test } from "vitest";

import {
  MENU_GRID_DENSITY_DEFAULT,
  MENU_GRID_SCALE_DEFAULT,
  homeContentSchema,
  resolveMenuGridLayout,
} from "@/lib/shop";

describe("Admin menu grid resizer & density resolver", () => {
  test("defaults to balanced Medium 4-column desktop grid", () => {
    const layout = resolveMenuGridLayout(null);
    expect(layout.scale).toBe(MENU_GRID_SCALE_DEFAULT);
    expect(layout.density).toBe(MENU_GRID_DENSITY_DEFAULT);
    expect(layout.sizeTier).toBe("md");
    expect(layout.sizeLabel).toBe("Medium");
    expect(layout.desktopCols).toBe(4);
    expect(layout.densityLabel).toBe("Balanced");
  });

  test("scales smoothly from Smallest (XS, 6 cols) up to Biggest (XL, 2 cols)", () => {
    const smallest = resolveMenuGridLayout({ menuGridScale: 0, menuGridDensity: 0 });
    expect(smallest.sizeTier).toBe("xs");
    expect(smallest.sizeLabel).toBe("Smallest");
    expect(smallest.desktopCols).toBe(6);
    expect(smallest.mobileCols).toBe(3);
    expect(smallest.densityLabel).toBe("Tightest");
    expect(smallest.gapPx).toBe(6);
    expect(smallest.stepperSize).toBe("sm");

    const biggest = resolveMenuGridLayout({ menuGridScale: 100, menuGridDensity: 100 });
    expect(biggest.sizeTier).toBe("xl");
    expect(biggest.sizeLabel).toBe("Biggest");
    expect(biggest.desktopCols).toBe(2);
    expect(biggest.mobileCols).toBe(1);
    expect(biggest.densityLabel).toBe("Spacious");
    expect(biggest.gapPx).toBe(32);
    expect(biggest.titleSizePx).toBeGreaterThan(smallest.titleSizePx);
    expect(biggest.cardPaddingPx).toBeGreaterThan(smallest.cardPaddingPx);
    expect(biggest.stepperSize).toBe("md");
  });

  test("clamps out-of-range values and validates through homeContentSchema", () => {
    expect(resolveMenuGridLayout({ menuGridScale: -40, menuGridDensity: 999 })).toMatchObject({
      scale: 0,
      density: 100,
    });

    const parsed = homeContentSchema.parse({ menuGridScale: 75, menuGridDensity: 30 });
    expect(parsed.menuGridScale).toBe(75);
    expect(parsed.menuGridDensity).toBe(30);
  });
});
