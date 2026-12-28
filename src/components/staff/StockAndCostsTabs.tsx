import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Minus,
  Package,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { menuImages } from "@/lib/menu-images";
import {
  amount,
  foodCostShare,
  isLow,
  itemCost,
  itemMatchesCategory,
  money,
  resolveMenuCategories,
  resolveMenuImage,
  salesTotal,
  stockRestockSummary,
  extractedVolumeMl,
  formatRecipeVolumeBreakdown,
  recipeVolumeSummary,
  suggestedPrice,
  unitCost,
  UNITS,
  yieldRatio,
  type CafeSnapshot,
  type Ingredient,
  type IngredientYield,
  type MenuItem,
  type Unit,
} from "@/lib/shop";

interface StockTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onSaveIngredient: (ing: Ingredient) => void;
  onDeleteIngredient: (ing: Ingredient) => void;
  onSaveIngredientYields?: ((next: Record<string, IngredientYield>) => void) | undefined;
}

type StockFilter = "all" | "low" | "out";

function stockPercent(ing: Ingredient): number {
  const reference = Math.max(ing.lowAt * 2.5, ing.packSize, ing.stock, 1);
  return Math.max(0, Math.min(100, Math.round((ing.stock / reference) * 100)));
}

export function StockTab({
  cafe,
  busy,
  onSaveIngredient,
  onDeleteIngredient,
  onSaveIngredientYields,
}: StockTabProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StockFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(cafe.ingredients[0]?.id ?? null);
  const [draft, setDraft] = useState<Ingredient | null>(() =>
    cafe.ingredients[0] ? { ...cafe.ingredients[0] } : null,
  );
  const [isCreating, setIsCreating] = useState(false);
  const [customRestock, setCustomRestock] = useState("");
  const ingredientYields = cafe.settings.ingredientYields ?? {};
  const [yieldDraft, setYieldDraft] = useState<IngredientYield | null>(() => {
    const firstId = cafe.ingredients[0]?.id;
    return firstId && ingredientYields[firstId] ? { ...ingredientYields[firstId] } : null;
  });

  useEffect(() => {
    if (isCreating || !selectedId) {
      setYieldDraft(null);
      return;
    }
    const existing = cafe.settings.ingredientYields?.[selectedId];
    setYieldDraft(existing ? { ...existing } : null);
  }, [cafe.settings.ingredientYields, selectedId, isCreating]);

  useEffect(() => {
    if (isCreating) return;
    if (selectedId) {
      const live = cafe.ingredients.find((i) => i.id === selectedId);
      if (live) {
        setDraft({ ...live });
        return;
      }
    }
    const first = cafe.ingredients[0];
    if (first) {
      setSelectedId(first.id);
      setDraft({ ...first });
    } else {
      setSelectedId(null);
      setDraft(null);
    }
  }, [cafe.ingredients, selectedId, isCreating]);

  const stockSummary = stockRestockSummary(cafe.ingredients);
  const outCount = stockSummary.outCount;
  const lowCount = stockSummary.reorderCount;
  const inventoryValue = stockSummary.stockValueOnHand;
  const fullRestockCost = stockSummary.fullRestockCost;
  const reorderCost = stockSummary.reorderCost;
  const totalSalesAmount = salesTotal(cafe.sales);
  const restockNet = totalSalesAmount - fullRestockCost;

  const query = search.trim().toLowerCase();
  const filtered = [...cafe.ingredients]
    .filter((ing) => {
      if (filter === "out" && ing.stock > 0) return false;
      if (filter === "low" && !isLow(ing)) return false;
      if (query && !ing.name.toLowerCase().includes(query)) return false;
      return true;
    })
    .sort(
      (a, b) =>
        Number(b.stock <= 0) - Number(a.stock <= 0) ||
        Number(isLow(b)) - Number(isLow(a)) ||
        a.name.localeCompare(b.name),
    );

  function selectIngredient(ing: Ingredient) {
    setIsCreating(false);
    setSelectedId(ing.id);
    setDraft({ ...ing });
    setCustomRestock("");
  }

  function startNewIngredient() {
    const fresh: Ingredient = {
      id: `ing-${Date.now().toString(36)}`,
      name: "",
      unit: "g",
      packSize: 1000,
      packCost: 0,
      stock: 0,
      lowAt: 200,
    };
    setIsCreating(true);
    setSelectedId(fresh.id);
    setDraft(fresh);
    setCustomRestock("");
  }

  function handleSaveDraft() {
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.error("Give the ingredient a name.");
      return;
    }
    const clean: Ingredient = {
      ...draft,
      name: draft.name.trim(),
      packSize: Math.max(0, Number(draft.packSize) || 0),
      packCost: Math.max(0, Number(draft.packCost) || 0),
      stock: Math.max(0, Math.round((Number(draft.stock) || 0) * 100) / 100),
      lowAt: Math.max(0, Number(draft.lowAt) || 0),
    };
    onSaveIngredient(clean);
    setIsCreating(false);
    setSelectedId(clean.id);
  }

  function quickAdjustStock(ing: Ingredient, delta: number) {
    const nextStock = Math.max(0, Math.round((ing.stock + delta) * 100) / 100);
    onSaveIngredient({ ...ing, stock: nextStock });
    if (draft && draft.id === ing.id) {
      setDraft({ ...draft, stock: nextStock });
    }
  }

  function applyCustomRestock() {
    if (!draft) return;
    const delta = Number(customRestock);
    if (!Number.isFinite(delta) || delta === 0) {
      toast.error("Enter a positive or negative amount to adjust stock.");
      return;
    }
    const nextStock = Math.max(0, Math.round((draft.stock + delta) * 100) / 100);
    const updated = { ...draft, stock: nextStock };
    setDraft(updated);
    setCustomRestock("");
    if (!isCreating) {
      onSaveIngredient(updated);
    }
  }

  const usedInItems = draft
    ? cafe.items
        .map((item) => {
          const line = item.recipe.find((r) => r.ingredientId === draft.id);
          if (!line || line.qty <= 0) return null;
          return {
            item,
            qty: line.qty,
            servings: Math.floor(Math.max(0, draft.stock) / line.qty),
          };
        })
        .filter((row): row is NonNullable<typeof row> => row !== null)
    : [];

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Total Ingredients
            </p>
            <Package className="size-4 text-primary" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {cafe.ingredients.length}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Tracked automatically per order</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Reorder Alerts
            </p>
            {lowCount > 0 ? (
              <AlertTriangle className="size-4 text-amber-500" />
            ) : (
              <CheckCircle2 className="size-4 text-emerald-500" />
            )}
          </div>
          <p
            className={`font-display mt-2 text-2xl font-extrabold tabular-nums ${
              lowCount > 0
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-600 dark:text-emerald-400"
            }`}
          >
            {lowCount === 0 ? "All stocked" : `${lowCount} low`}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            {lowCount > 0
              ? `${money(reorderCost, cafe.settings.currency)} to restock low/out`
              : outCount > 0
                ? `${outCount} completely out of stock`
                : "No out-of-stock items"}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Stock Value on Hand
            </p>
            <TrendingUp className="size-4 text-primary" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {money(inventoryValue, cafe.settings.currency)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">Based on current pack costs</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Restock vs. Sales
            </p>
            <Calculator className="size-4 text-primary" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground">
            {money(fullRestockCost, cafe.settings.currency)}
          </p>
          <p
            className={`mt-0.5 text-xs font-semibold tabular-nums ${
              fullRestockCost === 0
                ? "text-muted-foreground"
                : restockNet >= 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-rose-700 dark:text-rose-400"
            }`}
          >
            {fullRestockCost === 0
              ? "Add pack costs to compare"
              : restockNet >= 0
                ? `Sales ${money(totalSalesAmount, cafe.settings.currency)} (+${money(restockNet, cafe.settings.currency)})`
                : `Sales ${money(totalSalesAmount, cafe.settings.currency)} (${money(restockNet, cafe.settings.currency)})`}
          </p>
        </div>
      </div>

      {/* Master-Detail Split Workspace */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
        {/* Left: Filterable Ingredients List */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3 shadow-2xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: `All (${cafe.ingredients.length})` },
                  { id: "low", label: `Low Stock (${lowCount})` },
                  { id: "out", label: `Out (${outCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`h-8 rounded-full px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                    filter === tab.id
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "bg-secondary/70 text-foreground hover:bg-secondary"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              <div className="relative flex-1 sm:w-52">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search ingredients…"
                  className="h-8 rounded-full pl-8 text-xs"
                />
              </div>
              <Button
                size="sm"
                onClick={startNewIngredient}
                className="h-8 shrink-0 rounded-full px-3 text-xs font-semibold"
              >
                <Plus className="size-3.5" />
                Add
              </Button>
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card px-5 py-12 text-center text-sm text-muted-foreground">
              {cafe.ingredients.length === 0
                ? "No ingredients yet. Add what goes into your drinks and pastries."
                : "No ingredients match this filter."}
            </div>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card shadow-2xs">
              {filtered.map((ing) => {
                const isOut = ing.stock <= 0;
                const low = isLow(ing);
                const pct = stockPercent(ing);
                const selected = !isCreating && selectedId === ing.id;
                const uCost = unitCost(ing);
                return (
                  <li
                    key={ing.id}
                    className={`flex items-center gap-3 px-4 py-3.5 transition-colors ${
                      selected ? "bg-primary/[0.06]" : "hover:bg-secondary/35"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => selectIngredient(ing)}
                      className="min-w-0 flex-1 text-left focus:outline-none"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`size-2 shrink-0 rounded-full ${
                            isOut ? "bg-destructive" : low ? "bg-amber-500" : "bg-emerald-500"
                          }`}
                        />
                        <span className="truncate text-sm font-bold text-foreground">
                          {ing.name}
                        </span>
                        {isOut ? (
                          <span className="rounded-full bg-destructive/12 px-2 py-0.5 text-[10px] font-bold text-destructive">
                            Out of stock
                          </span>
                        ) : low ? (
                          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            Low stock
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-2 flex items-center gap-3">
                        <div className="h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-secondary sm:w-36">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isOut ? "bg-destructive" : low ? "bg-amber-500" : "bg-primary"
                            }`}
                            style={{ width: `${Math.max(isOut ? 0 : 6, pct)}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                          {amount(ing.stock, ing.unit)}
                        </span>
                        <span className="hidden text-xs text-muted-foreground sm:inline">
                          · alert ≤ {amount(ing.lowAt, ing.unit)}
                        </span>
                      </div>

                      <p className="mt-1 font-mono text-[11px] text-muted-foreground tabular-nums">
                        {money(ing.packCost, cafe.settings.currency)} /{" "}
                        {amount(ing.packSize, ing.unit)} · {money(uCost, cafe.settings.currency)}{" "}
                        per {ing.unit}
                      </p>
                    </button>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || ing.packSize <= 0}
                      onClick={() => quickAdjustStock(ing, ing.packSize)}
                      className="h-8 shrink-0 rounded-lg px-2.5 text-xs font-semibold"
                    >
                      <Plus className="size-3.5" />1 pack
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right: Sticky Live Ingredient Inspector */}
        <aside className="rounded-2xl border border-border bg-card p-5 shadow-2xs lg:sticky lg:top-20 lg:self-start">
          {draft ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-2 border-b border-border pb-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                    {isCreating ? "New ingredient" : "Ingredient inspector"}
                  </p>
                  <h3 className="font-display truncate text-lg font-bold text-foreground">
                    {draft.name.trim() || "Untitled ingredient"}
                  </h3>
                </div>
                {!isCreating ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => {
                      onDeleteIngredient(draft);
                      setSelectedId(null);
                      setDraft(null);
                    }}
                    aria-label={`Remove ${draft.name}`}
                    className="size-8 shrink-0 rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                ) : null}
              </div>

              {/* Quick Restock Controls */}
              {!isCreating ? (
                <div className="space-y-2.5 rounded-xl border border-border bg-secondary/35 p-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-foreground">Quick stock adjust</span>
                    <span className="font-mono font-bold tabular-nums text-primary">
                      {amount(draft.stock, draft.unit)} on hand
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || draft.packSize <= 0 || draft.stock <= 0}
                      onClick={() => quickAdjustStock(draft, -draft.packSize)}
                      className="h-8 rounded-lg bg-card text-xs font-semibold"
                    >
                      <Minus className="size-3.5" />1 pack ({amount(draft.packSize, draft.unit)})
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy || draft.packSize <= 0}
                      onClick={() => quickAdjustStock(draft, draft.packSize)}
                      className="h-8 rounded-lg text-xs font-semibold"
                    >
                      <Plus className="size-3.5" />1 pack ({amount(draft.packSize, draft.unit)})
                    </Button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="number"
                      step="any"
                      placeholder={`Custom +/- (${draft.unit})`}
                      value={customRestock}
                      onChange={(e) => setCustomRestock(e.target.value)}
                      className="h-8 bg-card font-mono text-xs"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy || !customRestock.trim()}
                      onClick={applyCustomRestock}
                      className="h-8 shrink-0 rounded-lg bg-card px-3 text-xs font-semibold"
                    >
                      Apply
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* Editable Details */}
              <div className="grid gap-3.5">
                <div className="grid gap-1.5">
                  <Label htmlFor="insp-ing-name" className="text-xs font-semibold">
                    Ingredient name
                  </Label>
                  <Input
                    id="insp-ing-name"
                    placeholder="e.g. Espresso beans"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    className="h-9 text-sm"
                  />
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="grid gap-1.5">
                    <Label htmlFor="insp-ing-unit" className="text-xs font-semibold">
                      Unit
                    </Label>
                    <select
                      id="insp-ing-unit"
                      value={draft.unit}
                      onChange={(e) => setDraft({ ...draft, unit: e.target.value as Unit })}
                      className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="insp-ing-pack" className="text-xs font-semibold">
                      Pack size
                    </Label>
                    <Input
                      id="insp-ing-pack"
                      type="number"
                      min="0"
                      step="any"
                      value={draft.packSize}
                      onChange={(e) =>
                        setDraft({ ...draft, packSize: Number(e.target.value) || 0 })
                      }
                      className="h-9 font-mono text-sm"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="insp-ing-cost" className="text-xs font-semibold">
                      Pack cost
                    </Label>
                    <Input
                      id="insp-ing-cost"
                      type="number"
                      min="0"
                      step="any"
                      value={draft.packCost}
                      onChange={(e) =>
                        setDraft({ ...draft, packCost: Number(e.target.value) || 0 })
                      }
                      className="h-9 font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="grid gap-1.5">
                    <Label htmlFor="insp-ing-stock" className="text-xs font-semibold">
                      On hand ({draft.unit})
                    </Label>
                    <Input
                      id="insp-ing-stock"
                      type="number"
                      min="0"
                      step="any"
                      value={draft.stock}
                      onChange={(e) => setDraft({ ...draft, stock: Number(e.target.value) || 0 })}
                      className="h-9 font-mono text-sm"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="insp-ing-low" className="text-xs font-semibold">
                      Low alert ({draft.unit})
                    </Label>
                    <Input
                      id="insp-ing-low"
                      type="number"
                      min="0"
                      step="any"
                      value={draft.lowAt}
                      onChange={(e) => setDraft({ ...draft, lowAt: Number(e.target.value) || 0 })}
                      className="h-9 font-mono text-sm"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-secondary/50 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">Calculated unit cost</span>
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    {money(unitCost(draft), cafe.settings.currency)} / {draft.unit}
                  </span>
                </div>

                {/* Bean / Coffee Extraction Yield Calculator (for dry ingredients in g) */}
                {!isCreating && draft.unit === "g" && onSaveIngredientYields ? (
                  <div className="space-y-3 rounded-xl border border-border bg-secondary/25 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-foreground">Bean extraction yield</p>
                        <p className="text-[11px] text-muted-foreground">
                          Convert grams of beans into extracted ml for menu totals.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={yieldDraft ? "secondary" : "outline"}
                        disabled={busy}
                        onClick={() => {
                          if (yieldDraft) {
                            setYieldDraft(null);
                            const next = { ...ingredientYields };
                            delete next[draft.id];
                            onSaveIngredientYields(next);
                          } else {
                            const initial: IngredientYield = { doseQty: 18, extractedMl: 40 };
                            setYieldDraft(initial);
                          }
                        }}
                        className="h-7 shrink-0 rounded-lg px-2.5 text-[11px] font-semibold"
                      >
                        {yieldDraft ? "Turn off" : "Enable"}
                      </Button>
                    </div>

                    {yieldDraft
                      ? (() => {
                          const ratio = yieldRatio(yieldDraft);
                          const stockExtractedMl = extractedVolumeMl(draft.stock, yieldDraft);
                          const packExtractedMl = extractedVolumeMl(draft.packSize, yieldDraft);
                          const stockShots =
                            yieldDraft.doseQty > 0
                              ? Math.floor((draft.stock / yieldDraft.doseQty) * 10) / 10
                              : 0;
                          const packShots =
                            yieldDraft.doseQty > 0
                              ? Math.floor((draft.packSize / yieldDraft.doseQty) * 10) / 10
                              : 0;
                          const shotCost = yieldDraft.doseQty * unitCost(draft);
                          return (
                            <div className="space-y-2.5">
                              <div className="grid grid-cols-2 gap-2.5">
                                <div className="grid gap-1">
                                  <Label
                                    htmlFor="yield-dose-g"
                                    className="text-[11px] font-semibold"
                                  >
                                    Beans used (g)
                                  </Label>
                                  <Input
                                    id="yield-dose-g"
                                    type="number"
                                    min="0.1"
                                    step="any"
                                    value={yieldDraft.doseQty || ""}
                                    onChange={(e) =>
                                      setYieldDraft({
                                        ...yieldDraft,
                                        doseQty: Number(e.target.value) || 0,
                                      })
                                    }
                                    placeholder="18"
                                    className="h-8 bg-card font-mono text-xs"
                                  />
                                </div>
                                <div className="grid gap-1">
                                  <Label
                                    htmlFor="yield-out-ml"
                                    className="text-[11px] font-semibold"
                                  >
                                    Coffee extracted (g/ml)
                                  </Label>
                                  <Input
                                    id="yield-out-ml"
                                    type="number"
                                    min="0.1"
                                    step="any"
                                    value={yieldDraft.extractedMl || ""}
                                    onChange={(e) =>
                                      setYieldDraft({
                                        ...yieldDraft,
                                        extractedMl: Number(e.target.value) || 0,
                                      })
                                    }
                                    placeholder="40"
                                    className="h-8 bg-card font-mono text-xs"
                                  />
                                </div>
                              </div>

                              <div className="space-y-1 rounded-lg bg-card px-2.5 py-2 text-[11px]">
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">Brew ratio</span>
                                  <span className="font-mono font-bold tabular-nums text-foreground">
                                    {ratio > 0 ? `1 : ${ratio.toFixed(2)}` : "—"}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">
                                    Yield on hand ({amount(draft.stock, draft.unit)})
                                  </span>
                                  <span className="font-mono font-bold tabular-nums text-primary">
                                    {stockExtractedMl.toLocaleString("en-PH")} ml (~{stockShots}{" "}
                                    shots)
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">
                                    Yield per pack ({amount(draft.packSize, draft.unit)})
                                  </span>
                                  <span className="font-mono font-semibold tabular-nums text-foreground">
                                    {packExtractedMl.toLocaleString("en-PH")} ml (~{packShots}{" "}
                                    shots)
                                  </span>
                                </div>
                                <div className="flex items-center justify-between">
                                  <span className="text-muted-foreground">Cost per shot</span>
                                  <span className="font-mono font-semibold tabular-nums text-foreground">
                                    {money(shotCost, cafe.settings.currency)} /{" "}
                                    {yieldDraft.extractedMl} ml
                                  </span>
                                </div>
                              </div>

                              <Button
                                type="button"
                                size="sm"
                                disabled={
                                  busy || !(yieldDraft.doseQty > 0) || !(yieldDraft.extractedMl > 0)
                                }
                                onClick={() => {
                                  onSaveIngredientYields({
                                    ...ingredientYields,
                                    [draft.id]: {
                                      doseQty: yieldDraft.doseQty,
                                      extractedMl: yieldDraft.extractedMl,
                                    },
                                  });
                                }}
                                className="h-8 w-full rounded-lg text-xs font-semibold"
                              >
                                Save extraction yield
                              </Button>
                            </div>
                          );
                        })()
                      : null}
                  </div>
                ) : null}
              </div>

              {/* Recipe Usage Awareness */}
              {!isCreating ? (
                <div className="space-y-2 border-t border-border pt-4">
                  <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <Coffee className="size-3.5 text-primary" />
                    Used in menu items ({usedInItems.length})
                  </p>
                  {usedInItems.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      Not linked to any menu recipe yet. Link it in the Menu tab to track automatic
                      deductions.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {usedInItems.map(({ item, qty, servings }) => {
                        const activeYield =
                          yieldDraft && yieldDraft.doseQty > 0 && yieldDraft.extractedMl > 0
                            ? yieldDraft
                            : ingredientYields[draft.id];
                        const effectiveYields = activeYield
                          ? { ...ingredientYields, [draft.id]: activeYield }
                          : ingredientYields;
                        const coffeeMl = activeYield ? extractedVolumeMl(qty, activeYield) : 0;
                        const vol = activeYield
                          ? recipeVolumeSummary(item, cafe.ingredients, effectiveYields)
                          : null;
                        return (
                          <li
                            key={item.id}
                            className="space-y-0.5 rounded-lg bg-secondary/40 px-2.5 py-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium text-foreground">
                                {item.name}{" "}
                                <span className="font-mono text-muted-foreground">
                                  ({amount(qty, draft.unit)})
                                </span>
                              </span>
                              <span
                                className={`shrink-0 font-mono font-semibold tabular-nums ${
                                  servings <= 5
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-muted-foreground"
                                }`}
                              >
                                ~{servings} left
                              </span>
                            </div>
                            {vol && coffeeMl > 0 ? (
                              <p className="font-mono text-[11px] tabular-nums text-muted-foreground">
                                {formatRecipeVolumeBreakdown(vol)} ·{" "}
                                <span className="font-semibold text-foreground">
                                  {vol.totalMl} {vol.otherGrams > 0 ? "ml/g" : "ml"} total
                                </span>
                                {vol.excludedNames.length > 0
                                  ? ` (excl. ${vol.excludedNames.join(", ")})`
                                  : ""}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : null}

              <div className="flex gap-2 pt-1">
                {isCreating ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setIsCreating(false);
                      const first = cafe.ingredients[0];
                      setSelectedId(first?.id ?? null);
                      setDraft(first ? { ...first } : null);
                    }}
                    className="flex-1 rounded-xl"
                  >
                    Cancel
                  </Button>
                ) : null}
                <Button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveDraft}
                  className="flex-1 rounded-xl font-semibold"
                >
                  {isCreating ? "Create ingredient" : "Save changes"}
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Select an ingredient to inspect or add a new one.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

interface CostsTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onSetTarget: (target: number) => void;
  onUpdatePrice: (item: MenuItem, price: number) => void;
}

export function CostsTab({ cafe, busy, onSetTarget, onUpdatePrice }: CostsTabProps) {
  const target = cafe.settings.targetFoodCost;
  const currency = cafe.settings.currency;
  const [menuSearch, setMenuSearch] = useState("");
  const [menuCategory, setMenuCategory] = useState<string>("All");
  const [selectedItemId, setSelectedItemId] = useState<string>(cafe.items[0]?.id ?? "");
  const [targetMargin, setTargetMargin] = useState<number>(() =>
    Math.max(30, Math.min(85, Math.round((1 - target) * 100))),
  );

  const filteredItems = cafe.items.filter(
    (item) =>
      itemMatchesCategory(item, menuCategory, cafe.settings.homeContent) &&
      (!menuSearch.trim() || item.name.toLowerCase().includes(menuSearch.trim().toLowerCase())),
  );

  const selectedItem =
    cafe.items.find((i) => i.id === selectedItemId) ?? filteredItems[0] ?? cafe.items[0] ?? null;
  const selectedIndex = selectedItem
    ? filteredItems.findIndex((i) => i.id === selectedItem.id)
    : -1;

  const [manualPrice, setManualPrice] = useState<string>(
    selectedItem ? String(selectedItem.price) : "",
  );

  useEffect(() => {
    if (!selectedItem) return;
    setManualPrice(String(selectedItem.price));
  }, [selectedItem]);

  const costed = cafe.items
    .filter((i) => i.recipe.length > 0)
    .map((item) => {
      const cost = itemCost(item, cafe.ingredients);
      const share = foodCostShare(cost, item.price);
      const profit = item.price - cost;
      const over = share > target + 0.0001;
      const better = suggestedPrice(cost, target);
      return { item, cost, share, profit, over, better };
    });

  const uncosted = cafe.items.filter((i) => i.recipe.length === 0);
  const overTargetCount = costed.filter((row) => row.over).length;
  const avgFoodCost =
    costed.length > 0 ? costed.reduce((sum, r) => sum + r.share, 0) / costed.length : 0;

  const selectedCost = selectedItem ? itemCost(selectedItem, cafe.ingredients) : 0;
  const selectedSuggested =
    selectedCost > 0
      ? Math.max(5, Math.ceil(selectedCost / Math.max(0.05, 1 - targetMargin / 100) / 5) * 5)
      : (selectedItem?.price ?? 0);

  const fmtPrecise = (val: number) =>
    `${currency}${val.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  function handleApplySuggested() {
    if (!selectedItem || selectedCost <= 0) return;
    setManualPrice(String(selectedSuggested));
    onUpdatePrice(selectedItem, selectedSuggested);
  }

  function handleSaveManualPrice() {
    if (!selectedItem) return;
    const val = Number(manualPrice);
    if (!Number.isFinite(val) || val <= 0) {
      toast.error("Enter a valid selling price.");
      return;
    }
    onUpdatePrice(selectedItem, Math.round(val * 100) / 100);
  }

  function handleQuickNudge(item: MenuItem, delta: number) {
    const nextPrice = Math.max(5, item.price + delta);
    setSelectedItemId(item.id);
    onUpdatePrice(item, nextPrice);
  }

  function handleStepItem(direction: -1 | 1) {
    if (filteredItems.length === 0) return;
    const nextIdx =
      selectedIndex < 0
        ? 0
        : (selectedIndex + direction + filteredItems.length) % filteredItems.length;
    const nextItem = filteredItems[nextIdx];
    if (nextItem) setSelectedItemId(nextItem.id);
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Average Food Cost
            </p>
            <Tag className="size-4 text-[#0057FF]" />
          </div>
          <p className="mt-2 font-mono text-2xl font-extrabold tabular-nums text-[#0B1B3B]">
            {costed.length > 0 ? `${Math.round(avgFoodCost * 100)}%` : "—"}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Target cap: {Math.round(target * 100)}% of selling price
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Over-Target Items
            </p>
            {overTargetCount > 0 ? (
              <AlertTriangle className="size-4 text-amber-500" />
            ) : (
              <CheckCircle2 className="size-4 text-emerald-500" />
            )}
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-extrabold tabular-nums ${
              overTargetCount > 0 ? "text-amber-600" : "text-emerald-600"
            }`}
          >
            {overTargetCount === 0 ? "All healthy" : `${overTargetCount} items`}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {overTargetCount > 0
              ? "Tap an item below to adjust price"
              : "Every costed item meets your margin goal"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              Target Food Cost Cap
            </p>
            <Sparkles className="size-4 text-[#0057FF]" />
          </div>
          <div className="mt-3 inline-flex rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-1">
            {[0.25, 0.3, 0.35].map((val) => (
              <button
                key={val}
                type="button"
                disabled={busy}
                onClick={() => {
                  onSetTarget(val);
                  setTargetMargin(Math.round((1 - val) * 100));
                }}
                className={`rounded-lg px-3.5 py-1 font-mono text-xs font-bold tabular-nums transition-colors ${
                  Math.abs(target - val) < 0.001
                    ? "bg-[#0057FF] text-white"
                    : "text-[#64748B] hover:text-[#0B1B3B]"
                }`}
              >
                {Math.round(val * 100)}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split Workspace: Full Menu Price List (Left) + Margin Slider & Recipe Table (Right) */}
      {selectedItem ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,1.15fr)]">
          {/* Left Panel: Full Menu Listed for Instant Tap-to-Edit */}
          <section className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="space-y-3 border-b border-[#E2E8F0] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#0B1B3B]">Menu Price List</h2>
                  <p className="text-xs text-[#64748B]">
                    Tap any item to adjust its margin slider or nudge prices directly
                  </p>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-[#64748B]">
                  {filteredItems.length} items
                </span>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Search menu item to edit…"
                  className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {["All", ...resolveMenuCategories(cafe.settings.homeContent, cafe.items)].map(
                  (c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setMenuCategory(c)}
                      className={`h-9 shrink-0 rounded-lg border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                        menuCategory === c
                          ? "border-[#0057FF] bg-[#0057FF] text-white"
                          : "border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#0B1B3B]"
                      }`}
                    >
                      {c}
                    </button>
                  ),
                )}
              </div>
            </div>

            <ul className="divide-y divide-[#E2E8F0] lg:max-h-[760px] lg:overflow-y-auto">
              {filteredItems.length === 0 ? (
                <li className="py-10 text-center text-sm text-[#64748B]">
                  No menu items match your search.
                </li>
              ) : (
                filteredItems.map((item) => {
                  const cost = itemCost(item, cafe.ingredients);
                  const hasRecipe = item.recipe.length > 0;
                  const marginPct =
                    hasRecipe && item.price > 0
                      ? Math.round(((item.price - cost) / item.price) * 100)
                      : null;
                  const active = item.id === selectedItem.id;
                  const healthy =
                    marginPct !== null ? marginPct >= Math.round((1 - target) * 100) : true;
                  const imgSrc = resolveMenuImage(item.image, menuImages);
                  return (
                    <li
                      key={item.id}
                      onClick={() => setSelectedItemId(item.id)}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 transition-colors sm:px-5 ${
                        active
                          ? "bg-[#EFF6FF] ring-1 ring-inset ring-[#0057FF]/30"
                          : "hover:bg-[#F8FAFC]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={item.name}
                            className="size-11 shrink-0 rounded-lg object-cover"
                          />
                        ) : (
                          <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[#F1F5F9]">
                            <Coffee className="size-5 text-[#64748B]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-bold ${
                              active ? "text-[#0057FF]" : "text-[#0B1B3B]"
                            }`}
                          >
                            {item.name}
                          </p>
                          <p className="text-xs text-[#64748B] tabular-nums">
                            {item.category}
                            {hasRecipe ? (
                              <>
                                {" · "}Cost {fmtPrecise(cost)}
                                {" · "}
                                <span
                                  className={`font-semibold ${
                                    healthy ? "text-emerald-600" : "text-amber-600"
                                  }`}
                                >
                                  {marginPct}% margin
                                </span>
                              </>
                            ) : (
                              " · No recipe linked"
                            )}
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickNudge(item, -5)}
                          aria-label={`Decrease ${item.name} price by 5`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white font-mono text-xs font-bold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF] disabled:opacity-50"
                        >
                          -5
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedItemId(item.id)}
                          className={`min-w-[66px] rounded-lg px-2 py-1.5 text-center font-mono text-sm font-extrabold tabular-nums ${
                            active
                              ? "bg-[#0057FF] text-white"
                              : "bg-[#F8FAFC] text-[#0B1B3B] hover:bg-[#EFF6FF]"
                          }`}
                        >
                          {money(item.price, currency)}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleQuickNudge(item, 5)}
                          aria-label={`Increase ${item.name} price by 5`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white font-mono text-xs font-bold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF] disabled:opacity-50"
                        >
                          +5
                        </button>
                      </div>
                    </li>
                  );
                })
              )}
            </ul>
          </section>

          {/* Right Panel: Selected Item Slider, Manual Pricing & Recipe Ingredients */}
          <div className="space-y-5 lg:sticky lg:top-28 lg:self-start">
            <section className="space-y-5 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  {resolveMenuImage(selectedItem.image, menuImages) ? (
                    <img
                      src={resolveMenuImage(selectedItem.image, menuImages) ?? ""}
                      alt={selectedItem.name}
                      className="size-12 shrink-0 rounded-xl object-cover"
                    />
                  ) : (
                    <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-[#F1F5F9]">
                      <Coffee className="size-5 text-[#64748B]" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#0057FF]">
                      <Calculator className="size-3.5" />
                      Editing Menu Price
                    </p>
                    <h2 className="truncate text-lg font-extrabold text-[#0B1B3B]">
                      {selectedItem.name}
                    </h2>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleStepItem(-1)}
                    aria-label="Previous menu item"
                    className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepItem(1)}
                    aria-label="Next menu item"
                    className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>

              {/* Cost vs Selling Summary Tiles */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="rounded-xl bg-[#F8FAFC] p-4">
                  <p className="text-xs font-medium text-[#64748B]">Total Product Cost</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#0B1B3B]">
                    {selectedItem.recipe.length > 0 ? fmtPrecise(selectedCost) : "—"}
                  </p>
                </div>
                <div className="rounded-xl bg-[#EFF6FF] p-4">
                  <p className="text-xs font-medium text-[#0057FF]">Selling Price</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#0057FF]">
                    {fmtPrecise(selectedItem.price)}
                  </p>
                </div>
              </div>

              {/* Target Profit Margin Slider Box */}
              <div className="space-y-4 rounded-xl border border-[#E2E8F0] p-4 sm:p-5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-[#0B1B3B]">Target Profit Margin</span>
                  <span className="font-mono font-bold tabular-nums text-[#0057FF]">
                    {targetMargin}%
                  </span>
                </div>

                <input
                  type="range"
                  min={30}
                  max={85}
                  step={1}
                  value={targetMargin}
                  onChange={(e) => setTargetMargin(Number(e.target.value))}
                  aria-label="Target Profit Margin"
                  className="h-2 w-full cursor-pointer accent-[#0057FF]"
                />

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div>
                    <p className="text-xs font-medium text-[#64748B]">Suggested Selling Price</p>
                    <p className="mt-0.5 font-mono text-2xl font-extrabold tabular-nums text-[#0B1B3B]">
                      {selectedCost > 0 ? money(selectedSuggested, currency) : "Add recipe first"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy || selectedCost <= 0}
                    onClick={handleApplySuggested}
                    className="h-11 rounded-xl bg-[#FFD400] px-5 text-sm font-bold text-[#0B1B3B] whitespace-nowrap transition-opacity hover:opacity-95 disabled:opacity-45"
                  >
                    Apply Suggested
                  </button>
                </div>
              </div>

              {/* Manual Selling Price Box */}
              <div className="space-y-4 rounded-xl border border-[#E2E8F0] p-4 sm:p-5">
                <h3 className="text-sm font-bold text-[#0B1B3B]">Manual Price Adjustment</h3>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[#64748B]">
                    Selling Price ({currency})
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="1"
                    value={manualPrice}
                    onChange={(e) => setManualPrice(e.target.value)}
                    className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 font-mono text-sm font-semibold text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSaveManualPrice}
                  className="h-11 w-full rounded-xl bg-[#0057FF] text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  Save Manual Pricing
                </button>
              </div>
            </section>

            {/* Recipe Ingredients Table */}
            <section className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1B3B]">Recipe Ingredients</h3>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#64748B]">
                  {selectedItem.recipe.length} lines
                </span>
              </div>
              {selectedItem.recipe.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-6 text-center text-xs text-[#64748B]">
                  No ingredients linked to this item yet. Link ingredients in{" "}
                  <strong className="text-[#0B1B3B]">Menu Management</strong> to calculate recipe
                  cost.
                </p>
              ) : (
                <div className="overflow-hidden rounded-xl border border-[#E2E8F0]">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold text-[#64748B]">
                        <tr>
                          <th className="px-4 py-3">Ingredient</th>
                          <th className="px-3 py-3 text-right">Qty Used</th>
                          <th className="px-3 py-3 text-right">Unit Cost</th>
                          <th className="px-4 py-3 text-right">Line Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {selectedItem.recipe.map((r) => {
                          const ing = cafe.ingredients.find((i) => i.id === r.ingredientId);
                          if (!ing) return null;
                          const uCost = unitCost(ing);
                          const y = cafe.settings.ingredientYields?.[ing.id];
                          const yMl = y ? extractedVolumeMl(r.qty, y) : 0;
                          return (
                            <tr key={r.ingredientId} className="bg-white">
                              <td className="px-4 py-3 font-medium text-[#0B1B3B]">{ing.name}</td>
                              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-[#0B1B3B]">
                                {r.qty} {ing.unit}
                                {yMl > 0 ? (
                                  <span className="ml-1 text-[#64748B]">(→ {yMl} ml)</span>
                                ) : null}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-[#64748B]">
                                {fmtPrecise(uCost)}/{ing.unit}
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold tabular-nums text-[#0B1B3B]">
                                {fmtPrecise(r.qty * uCost)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              {(() => {
                const vol = recipeVolumeSummary(
                  selectedItem,
                  cafe.ingredients,
                  cafe.settings.ingredientYields,
                );
                if (vol.totalMl <= 0) return null;
                return (
                  <div className="space-y-0.5 rounded-xl bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#64748B]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>{formatRecipeVolumeBreakdown(vol)}</span>
                      <span className="font-mono font-bold tabular-nums text-[#0B1B3B]">
                        Total menu volume: {vol.totalMl} {vol.otherGrams > 0 ? "ml/g" : "ml"}
                      </span>
                    </div>
                    {vol.excludedNames.length > 0 || vol.otherGrams > 0 ? (
                      <p className="text-[11px] text-[#64748B]/90">
                        {[
                          vol.excludedNames.length > 0
                            ? `Excludes ${vol.excludedNames.join(", ")} (pc)`
                            : undefined,
                          vol.otherGrams > 0 ? "Other (g) counted 1g ≈ 1ml" : undefined,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </div>
                );
              })()}
            </section>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E2E8F0] bg-white py-12 text-center text-sm text-[#64748B]">
          Add menu items in Menu Management to adjust pricing and margins.
        </div>
      )}

      {uncosted.length > 0 ? (
        <section className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
            Items without recipes ({uncosted.length})
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            Open <span className="font-semibold text-[#0B1B3B]">Menu Management</span> to link
            ingredients for:{" "}
            <span className="font-medium text-[#0B1B3B]">
              {uncosted.map((i) => i.name).join(", ")}
            </span>
            .
          </p>
        </section>
      ) : null}
    </div>
  );
}

interface InventoryAndCostsTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onSaveIngredient: (ing: Ingredient) => void;
  onDeleteIngredient: (ing: Ingredient) => void;
  onSetTarget: (target: number) => void;
  onUpdatePrice: (item: MenuItem, price: number) => void;
}

export function InventoryAndCostsTab({
  cafe,
  busy,
  onSaveIngredient,
  onDeleteIngredient,
  onSetTarget,
  onUpdatePrice,
}: InventoryAndCostsTabProps) {
  const [view, setView] = useState<"stock" | "margins">("stock");
  const lowCount = cafe.ingredients.filter((i) => isLow(i)).length;
  const overTargetCount = cafe.items.filter((item) => {
    if (item.recipe.length === 0) return false;
    return (
      foodCostShare(itemCost(item, cafe.ingredients), item.price) >
      cafe.settings.targetFoodCost + 0.0001
    );
  }).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
            Inventory &amp; Costs
          </h2>
          <p className="text-sm text-muted-foreground">
            Track live ingredient stock levels, unit costs, and menu profit margins in one place.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-secondary/50 p-1">
          <button
            type="button"
            onClick={() => setView("stock")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
              view === "stock"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Package className="size-4" />
            Ingredients &amp; Stock
            {lowCount > 0 ? (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                {lowCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setView("margins")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${
              view === "margins"
                ? "bg-card text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Tag className="size-4" />
            Pricing &amp; Margins
            {overTargetCount > 0 ? (
              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                {overTargetCount}
              </span>
            ) : null}
          </button>
        </div>
      </div>

      {view === "stock" ? (
        <StockTab
          cafe={cafe}
          busy={busy}
          onSaveIngredient={onSaveIngredient}
          onDeleteIngredient={onDeleteIngredient}
        />
      ) : (
        <CostsTab cafe={cafe} busy={busy} onSetTarget={onSetTarget} onUpdatePrice={onUpdatePrice} />
      )}
    </div>
  );
}
