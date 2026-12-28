import { AlertTriangle, BookOpen, Coffee, ExternalLink, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { menuImages } from "@/lib/menu-images";
import {
  extractedVolumeMl,
  foodCostShare,
  formatRecipeVolumeBreakdown,
  itemCost,
  money,
  recipeVolumeSummary,
  resolveItemCategories,
  resolveMenuImage,
  sortMenuItemsByOrder,
  suggestedPrice,
  unitCost,
  type CafeSnapshot,
  type Ingredient,
  type MenuItem,
} from "@/lib/shop";

interface RecipesTabProps {
  cafe: CafeSnapshot;
  onEditInMenu: () => void;
}

type RecipeFilter = "with" | "missing" | "all";

const BATCH_PRESETS = [1, 2, 4, 10] as const;

function formatQty(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, "");
}

function formatUnitCost(value: number, currency: string): string {
  if (value > 0 && value < 1) {
    return `${currency}${value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
  }
  return money(value, currency);
}

function computeServingsAvailable(
  item: MenuItem,
  ingredientsById: Map<string, Ingredient>,
): { servings: number; limitingName: string | null } {
  let minServings = Number.POSITIVE_INFINITY;
  let limitingName: string | null = null;

  for (const line of item.recipe) {
    if (!(line.qty > 0)) continue;
    const ing = ingredientsById.get(line.ingredientId);
    if (!ing) continue;
    const possible = Math.floor(Math.max(0, ing.stock) / line.qty);
    if (possible < minServings) {
      minServings = possible;
      limitingName = ing.name;
    }
  }

  if (!Number.isFinite(minServings)) {
    return { servings: 0, limitingName: null };
  }
  return { servings: Math.max(0, minServings), limitingName };
}

export function RecipesTab({ cafe, onEditInMenu }: RecipesTabProps) {
  const currency = cafe.settings.currency;
  const targetFoodCost = cafe.settings.targetFoodCost;
  const ingredientYields = cafe.settings.ingredientYields;

  const ingredientsById = useMemo(
    () => new Map(cafe.ingredients.map((ing) => [ing.id, ing])),
    [cafe.ingredients],
  );

  const enrichedItems = useMemo(() => {
    return sortMenuItemsByOrder(cafe.items, cafe.settings.homeContent).map((item) => {
      const validLines = item.recipe.filter(
        (line) => line.qty > 0 && ingredientsById.has(line.ingredientId),
      );
      const hasRecipe = validLines.length > 0;
      const cost = itemCost(item, cafe.ingredients);
      const share = foodCostShare(cost, item.price);
      const profit = item.price - cost;
      const vol = recipeVolumeSummary(item, cafe.ingredients, ingredientYields);
      const categories = resolveItemCategories(item, cafe.settings.homeContent);
      const stockInfo = hasRecipe
        ? computeServingsAvailable(item, ingredientsById)
        : { servings: 0, limitingName: null };

      return {
        item,
        validLines,
        hasRecipe,
        cost,
        share,
        profit,
        vol,
        categories,
        stockInfo,
      };
    });
  }, [cafe.ingredients, cafe.items, cafe.settings.homeContent, ingredientYields, ingredientsById]);

  const withRecipeCount = enrichedItems.filter((e) => e.hasRecipe).length;
  const missingRecipeCount = enrichedItems.length - withRecipeCount;
  const avgCost = useMemo(() => {
    const withRecipes = enrichedItems.filter((e) => e.hasRecipe);
    if (withRecipes.length === 0) return 0;
    return withRecipes.reduce((sum, e) => sum + e.cost, 0) / withRecipes.length;
  }, [enrichedItems]);

  const [filter, setFilter] = useState<RecipeFilter>(() =>
    enrichedItems.some((e) => e.hasRecipe) ? "with" : "all",
  );
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const firstWithRecipe = enrichedItems.find((e) => e.hasRecipe);
    return firstWithRecipe?.item.id ?? enrichedItems[0]?.item.id ?? null;
  });
  const [multiplier, setMultiplier] = useState<number>(1);
  const [customBatch, setCustomBatch] = useState<string>("1");

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedItems.filter((entry) => {
      if (filter === "with" && !entry.hasRecipe) return false;
      if (filter === "missing" && entry.hasRecipe) return false;
      if (!q) return true;
      if (entry.item.name.toLowerCase().includes(q)) return true;
      if (entry.categories.some((c) => c.toLowerCase().includes(q))) return true;
      return entry.validLines.some((line) => {
        const ing = ingredientsById.get(line.ingredientId);
        return ing ? ing.name.toLowerCase().includes(q) : false;
      });
    });
  }, [enrichedItems, filter, ingredientsById, search]);

  const activeEntry = useMemo(() => {
    if (selectedId) {
      const exact = filteredItems.find((e) => e.item.id === selectedId);
      if (exact) return exact;
    }
    return filteredItems[0] ?? null;
  }, [filteredItems, selectedId]);

  const applyMultiplier = (next: number) => {
    const clamped = Math.max(1, Math.min(100, Math.round(next * 100) / 100));
    setMultiplier(clamped);
    setCustomBatch(String(clamped));
  };

  if (cafe.items.length === 0) {
    return (
      <div className="rounded-xl border border-border bg-card p-10 text-center">
        <BookOpen className="mx-auto size-8 text-muted-foreground" />
        <h2 className="mt-3 text-base font-bold text-foreground">No recipes yet</h2>
        <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
          Add menu items and link ingredients under Recipe per serving in Menu Management to view
          their cost and volume breakdown here.
        </p>
        <Button type="button" size="sm" className="mt-4" onClick={onEditInMenu}>
          Go to Menu Management
        </Button>
      </div>
    );
  }

  const activeVolScaled = activeEntry
    ? {
        extractedMl: Math.round(activeEntry.vol.extractedMl * multiplier * 10) / 10,
        liquidMl: Math.round(activeEntry.vol.liquidMl * multiplier * 10) / 10,
        otherGrams: Math.round(activeEntry.vol.otherGrams * multiplier * 10) / 10,
        totalMl: Math.round(activeEntry.vol.totalMl * multiplier * 10) / 10,
      }
    : null;

  const activeTotalCost = activeEntry ? activeEntry.cost * multiplier : 0;
  const activeBatchMax = activeEntry ? Math.floor(activeEntry.stockInfo.servings / multiplier) : 0;
  const activeSuggested = activeEntry ? suggestedPrice(activeEntry.cost, targetFoodCost) : 0;
  const activeOverTarget =
    activeEntry && activeEntry.hasRecipe && activeEntry.item.price > 0
      ? activeEntry.share > targetFoodCost
      : false;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">Recipes</h1>
          <p className="text-xs text-muted-foreground">
            Review ingredients, unit costs, totals, and drink volume for every menu recipe.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={onEditInMenu}>
          <ExternalLink className="mr-1.5 size-3.5" />
          Edit in Menu
        </Button>
      </div>

      {/* Summary strip */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Recipes ready</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-foreground">
            {withRecipeCount}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              / {cafe.items.length}
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Missing recipe</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-foreground">
            {missingRecipeCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Avg. recipe cost</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-foreground">
            {money(avgCost, currency)}
          </p>
        </div>
      </div>

      {/* Main split view */}
      <div className="grid gap-4 lg:grid-cols-[minmax(280px,350px)_1fr]">
        {/* Left: Recipe list */}
        <div className="flex flex-col rounded-xl border border-border bg-card">
          <div className="space-y-2.5 border-b border-border/80 p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search drink or ingredient..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary/70 p-0.5 text-[11px] font-medium">
              {(
                [
                  { id: "with", label: `Saved (${withRecipeCount})` },
                  { id: "missing", label: `Missing (${missingRecipeCount})` },
                  { id: "all", label: `All (${cafe.items.length})` },
                ] as const
              ).map((tabOption) => (
                <button
                  key={tabOption.id}
                  type="button"
                  onClick={() => setFilter(tabOption.id)}
                  className={`rounded-md px-2 py-1 transition-colors ${
                    filter === tabOption.id
                      ? "bg-background font-semibold text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tabOption.label}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[540px] divide-y divide-border/60 overflow-y-auto">
            {filteredItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                {filter === "with" && withRecipeCount === 0 ? (
                  <>
                    <p className="font-medium text-foreground">No saved recipes yet</p>
                    <p className="mt-1">
                      Open Menu Management and link ingredients to any drink to see it here.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={onEditInMenu}
                    >
                      Add a recipe
                    </Button>
                  </>
                ) : (
                  <p>No menu items match your filter.</p>
                )}
              </div>
            ) : (
              filteredItems.map((entry) => {
                const isSelected = activeEntry?.item.id === entry.item.id;
                const thumb = resolveMenuImage(entry.item.image, menuImages);
                return (
                  <button
                    key={entry.item.id}
                    type="button"
                    onClick={() => setSelectedId(entry.item.id)}
                    className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                      isSelected ? "bg-primary/8" : "hover:bg-secondary/50"
                    }`}
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={entry.item.name}
                        className="size-10 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                        <Coffee className="size-4" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {entry.item.name}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {entry.categories[0]}
                        {entry.hasRecipe
                          ? ` · ${entry.validLines.length} ingredient${entry.validLines.length === 1 ? "" : "s"}`
                          : " · No recipe"}
                      </p>
                    </div>
                    {entry.hasRecipe ? (
                      <div className="shrink-0 text-right">
                        <p className="font-mono text-xs font-bold tabular-nums text-foreground">
                          {money(entry.cost, currency)}
                        </p>
                        {entry.vol.totalMl > 0 ? (
                          <p className="font-mono text-[10px] tabular-nums text-muted-foreground">
                            {entry.vol.totalMl} {entry.vol.otherGrams > 0 ? "ml/g" : "ml"}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <span className="shrink-0 text-[10px] font-medium text-muted-foreground">
                        Empty
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Active recipe sheet */}
        <div className="rounded-xl border border-border bg-card">
          {!activeEntry ? (
            <div className="flex h-full min-h-[280px] flex-col items-center justify-center p-8 text-center">
              <BookOpen className="size-7 text-muted-foreground" />
              <p className="mt-2 text-sm font-semibold text-foreground">Select a recipe</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Pick a menu item on the left to inspect its ingredients, costs, and total yield.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/80">
              {/* Item header */}
              <div className="flex flex-wrap items-start justify-between gap-4 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  {(() => {
                    const thumb = resolveMenuImage(activeEntry.item.image, menuImages);
                    return thumb ? (
                      <img
                        src={thumb}
                        alt={activeEntry.item.name}
                        className="size-12 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                        <Coffee className="size-5" />
                      </div>
                    );
                  })()}
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-bold text-foreground">
                      {activeEntry.item.name}
                    </h2>
                    <p className="truncate text-xs text-muted-foreground">
                      {activeEntry.categories.join(" · ")}
                      {activeEntry.item.available ? "" : " · Sold out"}
                    </p>
                  </div>
                </div>
                <Button type="button" variant="outline" size="sm" onClick={onEditInMenu}>
                  Edit in Menu
                </Button>
              </div>

              {/* Quick economics row */}
              {activeEntry.hasRecipe ? (
                <div className="grid grid-cols-2 gap-3 bg-secondary/25 px-4 py-3 sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Selling price
                    </p>
                    <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                      {money(activeEntry.item.price, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Cost / serving
                    </p>
                    <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                      {money(activeEntry.cost, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Gross profit
                    </p>
                    <p className="font-mono text-sm font-bold tabular-nums text-foreground">
                      {money(activeEntry.profit, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Food cost %
                    </p>
                    <p
                      className={`font-mono text-sm font-bold tabular-nums ${
                        activeOverTarget ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {activeEntry.item.price > 0
                        ? `${Math.round(activeEntry.share * 1000) / 10}%`
                        : "—"}
                    </p>
                    {activeOverTarget ? (
                      <p className="text-[10px] text-destructive">
                        Suggested {money(activeSuggested, currency)}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {/* Body */}
              {!activeEntry.hasRecipe ? (
                <div className="p-8 text-center">
                  <p className="text-sm font-semibold text-foreground">
                    No ingredients linked to {activeEntry.item.name}
                  </p>
                  <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                    Open Menu Management, edit this item, and add ingredients under Recipe per
                    serving to track cost and volume.
                  </p>
                  <Button type="button" size="sm" className="mt-4" onClick={onEditInMenu}>
                    Add recipe in Menu
                  </Button>
                </div>
              ) : (
                <div className="space-y-4 p-4">
                  {/* Batch multiplier */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      Recipe ingredients
                      {multiplier > 1 ? (
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-muted-foreground">
                          (scaled ×{formatQty(multiplier)})
                        </span>
                      ) : null}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">Batch:</span>
                      {BATCH_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => applyMultiplier(preset)}
                          className={`rounded-md border px-2 py-1 font-mono text-[11px] tabular-nums transition-colors ${
                            multiplier === preset
                              ? "border-primary bg-primary text-primary-foreground font-semibold"
                              : "border-border bg-background text-foreground hover:bg-secondary"
                          }`}
                        >
                          {preset}×
                        </button>
                      ))}
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        step={1}
                        value={customBatch}
                        aria-label="Custom batch multiplier"
                        onChange={(e) => {
                          setCustomBatch(e.target.value);
                          const parsed = Number(e.target.value);
                          if (Number.isFinite(parsed) && parsed >= 1) {
                            setMultiplier(Math.min(100, Math.round(parsed * 100) / 100));
                          }
                        }}
                        onBlur={() => {
                          const parsed = Number(customBatch);
                          applyMultiplier(Number.isFinite(parsed) && parsed >= 1 ? parsed : 1);
                        }}
                        className="h-7 w-14 text-center font-mono text-[11px] tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Spreadsheet-style recipe table */}
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full min-w-[460px] border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-border bg-secondary/75 text-left text-[11px] font-semibold text-foreground">
                          <th className="px-3 py-2">Ingredient</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-right">Cost per unit ({currency})</th>
                          <th className="px-3 py-2 text-right">Ingredient cost ({currency})</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {activeEntry.validLines.map((line) => {
                          const ing = ingredientsById.get(line.ingredientId);
                          if (!ing) return null;
                          const scaledQty = line.qty * multiplier;
                          const y = ingredientYields?.[ing.id];
                          const yMl = y ? extractedVolumeMl(scaledQty, y) : 0;
                          const uCost = unitCost(ing);
                          const lineCost = scaledQty * uCost;
                          const isShort = ing.stock < scaledQty;

                          return (
                            <tr
                              key={line.ingredientId}
                              className={isShort ? "bg-destructive/5" : "bg-background"}
                            >
                              <td className="px-3 py-2 font-medium text-foreground">
                                <div className="flex flex-wrap items-center gap-x-1.5">
                                  <span>{ing.name}</span>
                                  {yMl > 0 ? (
                                    <span className="font-mono text-[11px] font-normal tabular-nums text-primary">
                                      (→ {yMl} ml)
                                    </span>
                                  ) : null}
                                  {isShort ? (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-destructive">
                                      <AlertTriangle className="size-3" />
                                      low ({formatQty(ing.stock)} {ing.unit})
                                    </span>
                                  ) : null}
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                                {formatQty(scaledQty)} {ing.unit}
                              </td>
                              <td className="px-3 py-2 text-right font-mono tabular-nums text-muted-foreground">
                                {formatUnitCost(uCost, currency)}/{ing.unit}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-foreground">
                                {money(lineCost, currency)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-border bg-secondary/70">
                          <td colSpan={3} className="px-3 py-2.5 text-xs font-bold text-foreground">
                            Recipe total ({currency})
                            {multiplier > 1 ? (
                              <span className="ml-1.5 font-normal text-muted-foreground">
                                ({money(activeEntry.cost, currency)} per serving)
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-sm font-bold tabular-nums text-foreground">
                            {money(activeTotalCost, currency)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Volume breakdown */}
                  {activeVolScaled && activeVolScaled.totalMl > 0 ? (
                    <div className="space-y-0.5 rounded-lg bg-secondary/45 px-3.5 py-2.5 text-xs text-muted-foreground">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          {formatRecipeVolumeBreakdown(activeVolScaled) || "Total volume"}
                        </span>
                        <span className="font-mono font-bold tabular-nums text-foreground">
                          {activeVolScaled.totalMl} {activeVolScaled.otherGrams > 0 ? "ml/g" : "ml"}{" "}
                          total
                        </span>
                      </div>
                      {activeEntry.vol.excludedNames.length > 0 ||
                      activeVolScaled.otherGrams > 0 ? (
                        <p className="text-[11px] text-muted-foreground/85">
                          {[
                            activeEntry.vol.excludedNames.length > 0
                              ? `Excludes ${activeEntry.vol.excludedNames.join(", ")} (pc)`
                              : undefined,
                            activeVolScaled.otherGrams > 0
                              ? "Other (g) counted 1g ≈ 1ml"
                              : undefined,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Stock availability */}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 px-3.5 py-2 text-xs">
                    <span className="text-muted-foreground">
                      Current stock covers{" "}
                      <span className="font-mono font-semibold tabular-nums text-foreground">
                        {activeEntry.stockInfo.servings} serving
                        {activeEntry.stockInfo.servings === 1 ? "" : "s"}
                      </span>
                      {multiplier > 1 ? (
                        <>
                          {" "}
                          (
                          <span className="font-mono font-semibold tabular-nums text-foreground">
                            {activeBatchMax} batch{activeBatchMax === 1 ? "" : "es"}
                          </span>{" "}
                          at {formatQty(multiplier)}×)
                        </>
                      ) : null}
                    </span>
                    {activeEntry.stockInfo.limitingName ? (
                      <span className="text-[11px] text-muted-foreground">
                        Limited by {activeEntry.stockInfo.limitingName}
                      </span>
                    ) : null}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
