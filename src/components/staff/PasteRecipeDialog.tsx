import { ClipboardPaste, Plus, Sparkles } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildIngredientId, parseRecipeText, type ParsedRecipeRow } from "@/lib/recipe-text-parser";
import {
  UNITS,
  formatRecipeVolumeBreakdown,
  recipeVolumeSummary,
  type Ingredient,
  type IngredientYield,
  type RecipeLine,
  type Unit,
} from "@/lib/shop";

const CREATE_NEW_VALUE = "__create_new__";

const SAMPLE_RECIPE_TEXT = `Caramel latte
ingredient\tMeasurement
Caramel syrup\t10 ml
Chocolate sauce\t20 g
Double espresso\t36 g
Full-cream milk\t180 ml
Total\tApprox. 250 ml`;

interface EditableParsedRow extends ParsedRecipeRow {
  included: boolean;
  target: string; // existing ingredient.id OR CREATE_NEW_VALUE
}

export interface PasteRecipeApplyPayload {
  mode: "new" | "update";
  name: string;
  category: string;
  price: number | null;
  recipe: RecipeLine[];
  createdCount: number;
  matchedCount: number;
}

interface PasteRecipeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ingredients: Ingredient[];
  ingredientYields?: Record<string, IngredientYield> | undefined;
  categories: string[];
  defaultCategory: string;
  currentItemName?: string | null | undefined;
  defaultMode: "new" | "update";
  onCreateIngredient?: ((ing: Ingredient) => Promise<void>) | undefined;
  onApply: (payload: PasteRecipeApplyPayload) => void;
}

export function PasteRecipeDialog({
  open,
  onOpenChange,
  ingredients,
  ingredientYields,
  categories,
  defaultCategory,
  currentItemName,
  defaultMode,
  onCreateIngredient,
  onApply,
}: PasteRecipeDialogProps) {
  const [rawText, setRawText] = useState("");
  const [mode, setMode] = useState<"new" | "update">(defaultMode);
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState(defaultCategory);
  const [priceText, setPriceText] = useState("");
  const [reportedTotal, setReportedTotal] = useState<string | null>(null);
  const [rows, setRows] = useState<EditableParsedRow[]>([]);
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRawText("");
    setMode(currentItemName ? defaultMode : "new");
    setItemName("");
    setCategory(defaultCategory);
    setPriceText("");
    setReportedTotal(null);
    setRows([]);
    setApplying(false);
  }, [open, defaultMode, defaultCategory, currentItemName]);

  function handleTextChange(nextText: string) {
    setRawText(nextText);
    if (!nextText.trim()) {
      setItemName("");
      setPriceText("");
      setReportedTotal(null);
      setRows([]);
      return;
    }
    const parsed = parseRecipeText(nextText, ingredients);
    if (parsed.name) setItemName(parsed.name);
    if (parsed.price !== null) setPriceText(String(parsed.price));
    setReportedTotal(parsed.reportedTotal);
    setRows(
      parsed.rows.map((row) => ({
        ...row,
        included: true,
        target: row.matchedIngredientId ?? CREATE_NEW_VALUE,
      })),
    );
  }

  function updateRow(id: string, patch: Partial<EditableParsedRow>) {
    setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  const includedRows = rows.filter((r) => r.included && r.qty > 0 && r.name.trim().length > 0);
  const newRowsCount = includedRows.filter((r) => r.target === CREATE_NEW_VALUE).length;
  const matchedRowsCount = includedRows.length - newRowsCount;

  const previewVolume = useMemo(() => {
    const tempIngredients: Ingredient[] = [...ingredients];
    const tempRecipe: RecipeLine[] = [];
    for (const row of includedRows) {
      if (row.target === CREATE_NEW_VALUE) {
        const fakeId = `preview-${row.id}`;
        tempIngredients.push({
          id: fakeId,
          name: row.name,
          unit: row.unit,
          packSize: 1,
          packCost: 0,
          stock: 0,
          lowAt: 0,
        });
        tempRecipe.push({ ingredientId: fakeId, qty: row.qty });
      } else {
        tempRecipe.push({ ingredientId: row.target, qty: row.qty });
      }
    }
    return recipeVolumeSummary({ recipe: tempRecipe }, tempIngredients, ingredientYields);
  }, [includedRows, ingredients, ingredientYields]);

  async function handleConfirm() {
    if (includedRows.length === 0) {
      toast.error("Paste at least one ingredient with a measurement first.");
      return;
    }
    const finalName = mode === "new" ? itemName.trim() : currentItemName?.trim() || itemName.trim();
    if (mode === "new" && !finalName) {
      toast.error("Enter a menu item name.");
      return;
    }

    const canCreateNew = Boolean(onCreateIngredient);
    if (newRowsCount > 0 && !canCreateNew) {
      toast.error("Match every row to an existing ingredient before applying.");
      return;
    }

    setApplying(true);
    try {
      const existingIds = new Set(ingredients.map((i) => i.id));
      const recipeByIngId = new Map<string, number>();
      let createdCount = 0;

      for (const row of includedRows) {
        let targetId = row.target;
        if (targetId === CREATE_NEW_VALUE) {
          const newId = buildIngredientId(row.name.trim(), existingIds);
          existingIds.add(newId);
          const defaultPackSize = row.unit === "pc" ? 1 : 1000;
          await onCreateIngredient?.({
            id: newId,
            name: row.name.trim().slice(0, 80),
            unit: row.unit,
            packSize: defaultPackSize,
            packCost: 0,
            stock: 0,
            lowAt: 0,
          });
          targetId = newId;
          createdCount += 1;
        }
        recipeByIngId.set(
          targetId,
          Math.round(((recipeByIngId.get(targetId) ?? 0) + row.qty) * 100) / 100,
        );
      }

      const recipe: RecipeLine[] = Array.from(recipeByIngId.entries()).map(
        ([ingredientId, qty]) => ({ ingredientId, qty }),
      );
      const parsedPrice = priceText.trim() ? Number(priceText) : null;
      const validPrice =
        parsedPrice !== null && Number.isFinite(parsedPrice) && parsedPrice >= 0
          ? parsedPrice
          : null;

      onApply({
        mode,
        name: finalName,
        category,
        price: validPrice,
        recipe,
        createdCount,
        matchedCount: includedRows.length - createdCount,
      });
      onOpenChange(false);
    } catch {
      toast.error("Could not create missing ingredients. Try again.");
    } finally {
      setApplying(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <ClipboardPaste className="size-4 text-primary" />
            Paste recipe to menu
          </DialogTitle>
          <DialogDescription className="text-xs">
            Paste a drink name and ingredient table from Notes, Excel, or Google Sheets. We extract
            the item, match your stock, and fill the recipe automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Input box */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="paste-recipe-textarea" className="text-xs font-semibold">
                Recipe text
              </Label>
              <button
                type="button"
                onClick={() => handleTextChange(SAMPLE_RECIPE_TEXT)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
              >
                <Sparkles className="size-3" />
                Load example
              </button>
            </div>
            <textarea
              id="paste-recipe-textarea"
              value={rawText}
              onChange={(e) => handleTextChange(e.target.value)}
              rows={6}
              placeholder={SAMPLE_RECIPE_TEXT}
              className="w-full rounded-xl border border-input bg-background px-3 py-2.5 font-mono text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          {/* Mode switch when editing an existing menu item */}
          {currentItemName ? (
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-secondary/70 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setMode("new")}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  mode === "new"
                    ? "bg-background font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Create new menu item
              </button>
              <button
                type="button"
                onClick={() => setMode("update")}
                className={`truncate rounded-md px-3 py-1.5 transition-colors ${
                  mode === "update"
                    ? "bg-background font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                Update &ldquo;{currentItemName}&rdquo;
              </button>
            </div>
          ) : null}

          {/* Extracted item fields */}
          {mode === "new" && (rows.length > 0 || itemName) ? (
            <div className="grid gap-3 sm:grid-cols-[1fr_150px_110px]">
              <div className="space-y-1">
                <Label htmlFor="parsed-item-name" className="text-[11px] font-semibold">
                  Menu item name
                </Label>
                <Input
                  id="parsed-item-name"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Caramel latte"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="parsed-item-category" className="text-[11px] font-semibold">
                  Category
                </Label>
                <select
                  id="parsed-item-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="parsed-item-price" className="text-[11px] font-semibold">
                  Price (optional)
                </Label>
                <Input
                  id="parsed-item-price"
                  type="number"
                  min={0}
                  step="any"
                  value={priceText}
                  onChange={(e) => setPriceText(e.target.value)}
                  placeholder="120"
                  className="h-9 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
          ) : null}

          {/* Extracted ingredient rows */}
          {rows.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  Extracted ingredients ({includedRows.length})
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {matchedRowsCount} matched
                  {newRowsCount > 0 ? ` · ${newRowsCount} new to create in stock` : ""}
                </span>
              </div>

              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[520px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-secondary/75 text-left text-[11px] font-semibold text-foreground">
                      <th className="w-8 px-2 py-2 text-center" aria-label="Include" />
                      <th className="px-2 py-2">Ingredient</th>
                      <th className="w-20 px-2 py-2 text-right">Qty</th>
                      <th className="w-16 px-2 py-2">Unit</th>
                      <th className="px-2 py-2">Link to stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {rows.map((row) => {
                      const isNewIng = row.target === CREATE_NEW_VALUE;
                      return (
                        <tr
                          key={row.id}
                          className={row.included ? "bg-background" : "bg-secondary/30 opacity-60"}
                        >
                          <td className="px-2 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={row.included}
                              aria-label={`Include ${row.name}`}
                              onChange={(e) => updateRow(row.id, { included: e.target.checked })}
                              className="size-3.5 accent-primary"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <Input
                              value={row.name}
                              onChange={(e) => updateRow(row.id, { name: e.target.value })}
                              className="h-8 text-xs"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <Input
                              type="number"
                              min={0}
                              step="any"
                              value={row.qty}
                              onChange={(e) =>
                                updateRow(row.id, { qty: Math.max(0, Number(e.target.value) || 0) })
                              }
                              className="h-8 text-right font-mono text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={row.unit}
                              onChange={(e) => updateRow(row.id, { unit: e.target.value as Unit })}
                              className="h-8 w-full rounded-md border border-input bg-background px-1.5 text-xs"
                            >
                              {UNITS.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={row.target}
                              onChange={(e) => {
                                const nextTarget = e.target.value;
                                if (nextTarget !== CREATE_NEW_VALUE) {
                                  const matched = ingredients.find((i) => i.id === nextTarget);
                                  updateRow(row.id, {
                                    target: nextTarget,
                                    ...(matched ? { unit: matched.unit } : {}),
                                  });
                                } else {
                                  updateRow(row.id, { target: CREATE_NEW_VALUE });
                                }
                              }}
                              className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                            >
                              <option value={CREATE_NEW_VALUE}>
                                + Create new in stock ({row.unit})
                              </option>
                              {ingredients.map((ing) => (
                                <option key={ing.id} value={ing.id}>
                                  {ing.name} ({ing.unit})
                                </option>
                              ))}
                            </select>
                            {row.included ? (
                              <p
                                className={`mt-0.5 text-[10px] ${
                                  isNewIng
                                    ? "text-amber-700 dark:text-amber-400"
                                    : "text-muted-foreground"
                                }`}
                              >
                                {isNewIng
                                  ? "Will add to stock (set pack cost later in Inventory)"
                                  : row.matchKind === "exact"
                                    ? "Exact match in stock"
                                    : row.matchKind === "fuzzy" &&
                                        row.target === row.matchedIngredientId
                                      ? "Auto-matched from stock — double-check if needed"
                                      : "Linked to existing stock"}
                              </p>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Volume check */}
              {previewVolume.totalMl > 0 || reportedTotal ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/45 px-3 py-2 text-[11px] text-muted-foreground">
                  <span>
                    {formatRecipeVolumeBreakdown(previewVolume) || "Total"}
                    {reportedTotal ? ` · Text says: ${reportedTotal}` : ""}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-foreground">
                    {previewVolume.totalMl} {previewVolume.otherGrams > 0 ? "ml/g" : "ml"} total
                  </span>
                </div>
              ) : null}
            </div>
          ) : rawText.trim() ? (
            <p className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
              No ingredient rows detected yet. Put one ingredient per line with a measurement like{" "}
              <span className="font-mono">Caramel syrup 10 ml</span>.
            </p>
          ) : null}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={applying}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={applying || includedRows.length === 0}
            onClick={() => void handleConfirm()}
          >
            {mode === "new" ? <Plus className="mr-1.5 size-3.5" /> : null}
            {applying ? "Importing…" : mode === "new" ? "Create menu item" : "Apply to recipe"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
