import {
  ArrowDownUp,
  Calculator,
  ChevronLeft,
  ChevronRight,
  History,
  Plus,
  Search,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  calcRecipeCost,
  peso,
  type ExpenseCategory,
  type PreviewCategory,
  type PreviewExpense,
  type PreviewInventoryItem,
  type PreviewProduct,
  type PreviewStockMovement,
} from "@/components/staff-preview/preview-data";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";

/* -------------------------------------------------------------------------- */
/* 4. MENU MANAGEMENT & RECIPE COSTING                                        */
/* -------------------------------------------------------------------------- */
export function PreviewMenuCostingView({
  products,
  onToggleAvailable,
  onAddProduct,
}: {
  products: PreviewProduct[];
  onToggleAvailable: (id: string, available: boolean) => void;
  onAddProduct: (product: PreviewProduct) => void;
}) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<"All" | PreviewCategory>("All");
  const [selectedId, setSelectedId] = useState<string>(products[0]?.id ?? "");
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<PreviewCategory>("Coffee");
  const [newPrice, setNewPrice] = useState("155");

  const filtered = products.filter(
    (p) =>
      (category === "All" || p.category === category) &&
      (!search.trim() || p.name.toLowerCase().includes(search.trim().toLowerCase())),
  );

  const selected = products.find((p) => p.id === selectedId) ?? products[0] ?? null;
  const selectedRecipeCost = selected ? calcRecipeCost(selected) : 0;
  const selectedIngredientsCost = selected
    ? selected.recipe.filter((r) => !r.isPackaging).reduce((s, r) => s + r.qty * r.unitCost, 0)
    : 0;
  const selectedPackagingCost = selected
    ? selected.recipe.filter((r) => r.isPackaging).reduce((s, r) => s + r.qty * r.unitCost, 0)
    : 0;
  const selectedProfit = selected ? selected.price - selectedRecipeCost : 0;
  const selectedMarginPct =
    selected && selected.price > 0 ? Math.round((selectedProfit / selected.price) * 100) : 0;

  function handleCreateProduct() {
    if (!newName.trim()) {
      toast.error("Enter a product name");
      return;
    }
    const price = Math.max(0, Number(newPrice) || 0);
    const created: PreviewProduct = {
      id: `prod-${Date.now()}`,
      name: newName.trim(),
      category: newCategory,
      price,
      image: products[0]?.image ?? "",
      available: true,
      servingsLeft: 30,
      isDrink: newCategory !== "Pastry",
      hotAvailable: true,
      icedAvailable: true,
      sweetnessEnabled: true,
      recipe: [
        { ingredientId: "beans", name: "House Espresso Beans", qty: 18, unit: "g", unitCost: 0.85 },
        {
          ingredientId: "milk",
          name: "Full Cream Fresh Milk",
          qty: 180,
          unit: "ml",
          unitCost: 0.098,
        },
        {
          ingredientId: "coldcup",
          name: "12oz Cup + Lid",
          qty: 1,
          unit: "pc",
          unitCost: 4.2,
          isPackaging: true,
        },
      ],
    };
    onAddProduct(created);
    setSelectedId(created.id);
    setNewName("");
    setAddOpen(false);
    toast.success(`Added ${created.name} to preview catalog`);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.85fr)_minmax(340px,1fr)]">
      {/* Left (~65%): Search, Filter, + Add Product, Clean Product Table */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["All", "Coffee", "Not coffee", "Pastry"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`h-10 rounded-lg border px-4 text-sm font-semibold whitespace-nowrap ${
                  category === cat
                    ? "border-[#0057FF] bg-[#0057FF] text-white"
                    : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:bg-[#F8FAFC]"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-52">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search menu…"
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#0057FF] px-4 text-sm font-bold text-white whitespace-nowrap hover:opacity-95"
            >
              <Plus className="size-4" />
              Add Product
            </button>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-3 py-3 text-right">Price</th>
                  <th className="px-3 py-3 text-right">Recipe Cost</th>
                  <th className="px-3 py-3 text-right">Margin %</th>
                  <th className="px-3 py-3 text-right">Stock</th>
                  <th className="px-4 py-3 text-right">Live</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filtered.map((p) => {
                  const cost = calcRecipeCost(p);
                  const margin = p.price > 0 ? Math.round(((p.price - cost) / p.price) * 100) : 0;
                  const healthy = margin >= 68;
                  const isSelected = selected?.id === p.id;
                  return (
                    <tr
                      key={p.id}
                      onClick={() => setSelectedId(p.id)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-[#0057FF]/[0.05]" : "hover:bg-[#F8FAFC]"
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <img
                            src={p.image}
                            alt={p.name}
                            className="size-11 shrink-0 rounded-lg object-cover"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#0B1B3B]">{p.name}</p>
                            <p className="text-xs text-[#64748B]">{p.category}</p>
                          </div>
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono font-bold tabular-nums text-[#0B1B3B]">
                        {peso(p.price)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-[#64748B]">
                        {peso(cost)}
                      </td>
                      <td
                        className={`whitespace-nowrap px-3 py-3 text-right font-mono font-bold tabular-nums ${
                          healthy ? "text-emerald-600" : "text-amber-600"
                        }`}
                      >
                        {margin}%
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-[#64748B]">
                        {p.servingsLeft} cups
                      </td>
                      <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                        <Switch
                          checked={p.available}
                          onCheckedChange={(checked) => onToggleAvailable(p.id, checked)}
                          aria-label={`Toggle ${p.name} availability`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Right (~35%): Pinned Recipe Breakdown Drawer */}
      <aside className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:sticky lg:top-6 lg:self-start">
        {selected ? (
          <div className="space-y-5">
            <div className="flex items-center gap-3.5 border-b border-[#E2E8F0] pb-4">
              <img
                src={selected.image}
                alt={selected.name}
                className="size-14 rounded-lg object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#0057FF]">
                  Recipe Breakdown
                </p>
                <h3 className="truncate text-lg font-bold text-[#0B1B3B]">{selected.name}</h3>
                <p className="text-xs text-[#64748B]">
                  {selected.category} · {peso(selected.price)} selling price
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                <span>Ingredient / Spec</span>
                <span>Line Cost</span>
              </div>
              <ul className="divide-y divide-[#E2E8F0] border-y border-[#E2E8F0]">
                {selected.recipe.map((r) => (
                  <li
                    key={r.ingredientId}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#0B1B3B]">
                        {r.name}
                        {r.isPackaging ? (
                          <span className="ml-1.5 text-xs text-[#64748B]">· Packaging</span>
                        ) : null}
                      </p>
                      <p className="font-mono text-xs text-[#64748B] tabular-nums">
                        {r.qty} {r.unit} × {peso(r.unitCost)}/{r.unit}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#0B1B3B]">
                      {peso(r.qty * r.unitCost)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Live Margin Summary Bar */}
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between text-[#64748B]">
                  <span>Ingredients Cost</span>
                  <span className="font-mono tabular-nums">{peso(selectedIngredientsCost)}</span>
                </div>
                <div className="flex justify-between text-[#64748B]">
                  <span>Packaging Cost</span>
                  <span className="font-mono tabular-nums">{peso(selectedPackagingCost)}</span>
                </div>
                <div className="flex justify-between font-semibold text-[#0B1B3B]">
                  <span>Total Unit Cost</span>
                  <span className="font-mono tabular-nums">{peso(selectedRecipeCost)}</span>
                </div>
                <div className="flex justify-between border-t border-[#E2E8F0] pt-2 text-sm font-bold text-[#0B1B3B]">
                  <span>Gross Profit / Cup</span>
                  <span className="font-mono text-emerald-600 tabular-nums">
                    {peso(selectedProfit)} ({selectedMarginPct}%)
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <div className="h-2.5 overflow-hidden rounded-full bg-[#F1F5F9]">
                  <div
                    className={`h-full rounded-full ${
                      selectedMarginPct >= 68 ? "bg-emerald-500" : "bg-amber-500"
                    }`}
                    style={{ width: `${Math.max(5, Math.min(100, selectedMarginPct))}%` }}
                  />
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Food cost share: {100 - selectedMarginPct}% · Target ceiling ≤ 30%
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </aside>

      {/* Quick Add Product Modal */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-sm border-[#E2E8F0] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#0B1B3B]">Add New Product</DialogTitle>
            <DialogDescription className="text-xs text-[#64748B]">
              Create a menu item in this live preview
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#0B1B3B]">Product Name</label>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Dirty Horchata"
                className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0B1B3B]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0B1B3B]">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as PreviewCategory)}
                  className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-sm text-[#0B1B3B]"
                >
                  <option value="Coffee">Coffee</option>
                  <option value="Not coffee">Not coffee</option>
                  <option value="Pastry">Pastry</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#0B1B3B]">Selling Price (₱)</label>
                <input
                  type="number"
                  value={newPrice}
                  onChange={(e) => setNewPrice(e.target.value)}
                  className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-sm text-[#0B1B3B]"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={handleCreateProduct}
              className="h-11 w-full rounded-lg bg-[#0057FF] text-sm font-bold text-white"
            >
              Save Product
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5A. INVENTORY / STOCK TABLE + RESTOCK MODAL + MOVEMENT LOG                 */
/* -------------------------------------------------------------------------- */
export function PreviewInventoryView({
  inventory,
  movements,
  onAdjustStock,
}: {
  inventory: PreviewInventoryItem[];
  movements: PreviewStockMovement[];
  onAdjustStock: (itemId: string, delta: number, reason: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [adjusting, setAdjusting] = useState<PreviewInventoryItem | null>(null);
  const [deltaInput, setDeltaInput] = useState("");
  const [reasonInput, setReasonInput] = useState("Supplier delivery restock");

  const filtered = inventory.filter(
    (i) =>
      !search.trim() ||
      i.name.toLowerCase().includes(search.trim().toLowerCase()) ||
      i.supplier.toLowerCase().includes(search.trim().toLowerCase()),
  );

  function submitAdjust() {
    if (!adjusting) return;
    const delta = Number(deltaInput);
    if (!Number.isFinite(delta) || delta === 0) {
      toast.error("Enter a positive or negative quantity");
      return;
    }
    onAdjustStock(adjusting.id, delta, reasonInput.trim() || "Manual adjustment");
    setAdjusting(null);
    setDeltaInput("");
    toast.success(`Updated stock for ${adjusting.name}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#64748B]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ingredient or supplier…"
            className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
          />
        </div>
        <p className="text-xs font-medium text-[#64748B]">
          {inventory.filter((i) => i.stock <= i.minThreshold).length} items below threshold ·
          Auto-deducted per order
        </p>
      </div>

      {/* Stock Table */}
      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-5 py-3">Ingredient</th>
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3 text-right">On Hand</th>
                <th className="px-4 py-3 text-right">Min Threshold</th>
                <th className="px-4 py-3 text-right">Cost / Unit</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((item) => {
                const low = item.stock <= item.minThreshold;
                return (
                  <tr key={item.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#0B1B3B]">{item.name}</p>
                      <p
                        className={`text-xs ${low ? "font-semibold text-amber-600" : "text-[#64748B]"}`}
                      >
                        {low ? "Low stock · Reorder recommended" : "Healthy stock"}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#64748B]">{item.supplier}</td>
                    <td
                      className={`whitespace-nowrap px-4 py-3.5 text-right font-mono font-bold tabular-nums ${
                        low ? "text-amber-600" : "text-[#0B1B3B]"
                      }`}
                    >
                      {item.stock.toLocaleString("en-PH")} {item.unit}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#64748B]">
                      {item.minThreshold.toLocaleString("en-PH")} {item.unit}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3.5 text-right font-mono text-xs tabular-nums text-[#0B1B3B]">
                      {peso(item.costPerUnit)} / {item.unit}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setAdjusting(item);
                          setDeltaInput(String(item.packSize));
                          setReasonInput("Supplier delivery restock");
                        }}
                        className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-xs font-bold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                      >
                        <ArrowDownUp className="size-3.5" />
                        Restock / Adjust
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Movement History Log */}
      <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-3">
          <History className="size-4 text-[#0057FF]" />
          <h3 className="text-sm font-bold text-[#0B1B3B]">Stock Movement History</h3>
        </div>
        <ul className="divide-y divide-[#E2E8F0]">
          {movements.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <div>
                <p className="font-semibold text-[#0B1B3B]">{m.ingredientName}</p>
                <p className="text-xs text-[#64748B]">
                  {m.reason} · {m.staff} · {m.at}
                </p>
              </div>
              <span
                className={`font-mono text-sm font-bold tabular-nums ${
                  m.deltaLabel.startsWith("+") ? "text-emerald-600" : "text-[#64748B]"
                }`}
              >
                {m.deltaLabel}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* Restock / Adjust Modal */}
      <Dialog open={adjusting !== null} onOpenChange={(o) => !o && setAdjusting(null)}>
        <DialogContent className="max-w-sm border-[#E2E8F0] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#0B1B3B]">
              Adjust Stock · {adjusting?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#64748B]">
              Current: {adjusting?.stock} {adjusting?.unit} · Pack size: {adjusting?.packSize}{" "}
              {adjusting?.unit}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#0B1B3B]">
                Adjustment ({adjusting?.unit}) — use negative for wastage
              </label>
              <input
                type="number"
                value={deltaInput}
                onChange={(e) => setDeltaInput(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-sm text-[#0B1B3B]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-[#0B1B3B]">Reason</label>
              <input
                type="text"
                value={reasonInput}
                onChange={(e) => setReasonInput(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0B1B3B]"
              />
            </div>
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={submitAdjust}
              className="h-11 w-full rounded-lg bg-[#0057FF] text-sm font-bold text-white"
            >
              Save Stock Movement
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5B. COSTS & EXPENSES + MONTHLY P&L SUMMARY                                 */
/* -------------------------------------------------------------------------- */
const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  "Rent",
  "Utilities",
  "Ingredients",
  "Payroll",
  "Supplies",
  "Marketing",
];

export function PreviewExpensesView({
  products,
  expenses,
  onAddExpense,
  onUpdateProductPricing,
}: {
  products: PreviewProduct[];
  expenses: PreviewExpense[];
  onAddExpense: (exp: PreviewExpense) => void;
  onUpdateProductPricing: (productId: string, sellingPrice: number, packagingCost: number) => void;
}) {
  const [subTab, setSubTab] = useState<"costing" | "expenses">("costing");
  const [menuSearch, setMenuSearch] = useState("");
  const [menuCategory, setMenuCategory] = useState<"All" | PreviewCategory>("All");
  const [selectedProductId, setSelectedProductId] = useState<string>(products[0]?.id ?? "");
  const [targetMargin, setTargetMargin] = useState<number>(65);

  const filteredProducts = products.filter(
    (p) =>
      (menuCategory === "All" || p.category === menuCategory) &&
      (!menuSearch.trim() || p.name.toLowerCase().includes(menuSearch.trim().toLowerCase())),
  );

  const selectedProduct =
    products.find((p) => p.id === selectedProductId) ?? filteredProducts[0] ?? products[0] ?? null;
  const selectedIndex = selectedProduct
    ? filteredProducts.findIndex((p) => p.id === selectedProduct.id)
    : -1;
  const existingPackagingLine = selectedProduct?.recipe.find((r) => r.isPackaging) ?? null;
  const existingPackagingCost = existingPackagingLine
    ? existingPackagingLine.qty * existingPackagingLine.unitCost
    : 0;

  const [manualPrice, setManualPrice] = useState<string>(
    selectedProduct ? String(selectedProduct.price) : "165",
  );
  const [manualPackaging, setManualPackaging] = useState<string>(
    String(Math.round(existingPackagingCost * 100) / 100),
  );

  useEffect(() => {
    if (!selectedProduct) return;
    setManualPrice(String(selectedProduct.price));
    const pkg = selectedProduct.recipe.find((r) => r.isPackaging);
    setManualPackaging(String(pkg ? Math.round(pkg.qty * pkg.unitCost * 100) / 100 : 0));
  }, [selectedProduct]);

  const [cat, setCat] = useState<ExpenseCategory>("Ingredients");
  const [desc, setDesc] = useState("");
  const [amount, setAmount] = useState("");
  const [paidBy, setPaidBy] = useState("GCash");

  const monthlyRevenue = 214500;
  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);
  const netIncome = monthlyRevenue - totalExpenses;
  const netMargin = Math.round((netIncome / monthlyRevenue) * 100);

  const byCategory = EXPENSE_CATEGORIES.map((c) => ({
    category: c,
    total: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amount, 0),
  })).sort((a, b) => b.total - a.total);

  const totalProductCost = selectedProduct ? calcRecipeCost(selectedProduct) : 0;
  const rawSuggestedPrice =
    targetMargin < 95 ? totalProductCost / (1 - targetMargin / 100) : totalProductCost * 20;
  const suggestedPrice = Math.max(5, Math.ceil(rawSuggestedPrice / 5) * 5);

  function handleApplySuggested() {
    if (!selectedProduct) return;
    const pkgVal = Math.max(0, Number(manualPackaging) || 0);
    setManualPrice(String(suggestedPrice));
    onUpdateProductPricing(selectedProduct.id, suggestedPrice, pkgVal);
    toast.success(`Applied suggested price ${peso(suggestedPrice)} to ${selectedProduct.name}`);
  }

  function handleSaveManualPricing() {
    if (!selectedProduct) return;
    const priceVal = Number(manualPrice);
    const pkgVal = Number(manualPackaging);
    if (!Number.isFinite(priceVal) || priceVal <= 0) {
      toast.error("Enter a valid selling price");
      return;
    }
    if (!Number.isFinite(pkgVal) || pkgVal < 0) {
      toast.error("Enter a valid packaging cost");
      return;
    }
    onUpdateProductPricing(selectedProduct.id, priceVal, pkgVal);
    toast.success(`Saved manual pricing for ${selectedProduct.name}`);
  }

  function handleQuickNudge(product: PreviewProduct, delta: number) {
    const nextPrice = Math.max(5, product.price + delta);
    const pkg = product.recipe.find((r) => r.isPackaging);
    const pkgCost = pkg ? pkg.qty * pkg.unitCost : 0;
    onUpdateProductPricing(product.id, nextPrice, pkgCost);
    setSelectedProductId(product.id);
    toast.success(`${product.name} updated to ${peso(nextPrice)}`);
  }

  function handleStepProduct(direction: -1 | 1) {
    if (filteredProducts.length === 0) return;
    const nextIdx =
      selectedIndex < 0
        ? 0
        : (selectedIndex + direction + filteredProducts.length) % filteredProducts.length;
    const nextItem = filteredProducts[nextIdx];
    if (nextItem) setSelectedProductId(nextItem.id);
  }

  function submitExpense() {
    const val = Number(amount);
    if (!desc.trim() || !Number.isFinite(val) || val <= 0) {
      toast.error("Enter a description and valid amount");
      return;
    }
    onAddExpense({
      id: `exp-${Date.now()}`,
      date: "Dec 24",
      category: cat,
      description: desc.trim(),
      amount: val,
      paidBy,
    });
    setDesc("");
    setAmount("");
    toast.success("Expense recorded");
  }

  const fmtPrecisePeso = (val: number) =>
    `₱${val.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-6">
      {/* Sub-view Switcher */}
      <div className="inline-flex rounded-xl border border-[#E2E8F0] bg-white p-1">
        <button
          type="button"
          onClick={() => setSubTab("costing")}
          className={`h-10 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
            subTab === "costing" ? "bg-[#0057FF] text-white" : "text-[#64748B] hover:text-[#0B1B3B]"
          }`}
        >
          Product Costing &amp; Pricing
        </button>
        <button
          type="button"
          onClick={() => setSubTab("expenses")}
          className={`h-10 rounded-lg px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
            subTab === "expenses"
              ? "bg-[#0057FF] text-white"
              : "text-[#64748B] hover:text-[#0B1B3B]"
          }`}
        >
          Operating Expenses &amp; P&amp;L
        </button>
      </div>

      {subTab === "costing" && selectedProduct ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(360px,1.15fr)]">
          {/* Left Panel: Full Menu Listed for Fast Tap-to-Edit */}
          <section className="flex flex-col overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="space-y-3 border-b border-[#E2E8F0] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-[#0B1B3B]">Menu Price List</h2>
                  <p className="text-xs text-[#64748B]">
                    Tap any item to adjust margin slider, price, or packaging
                  </p>
                </div>
                <span className="font-mono text-xs font-bold tabular-nums text-[#64748B]">
                  {filteredProducts.length} items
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
                {(["All", "Coffee", "Not coffee", "Pastry"] as const).map((c) => (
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
                ))}
              </div>
            </div>

            <ul className="divide-y divide-[#E2E8F0] lg:max-h-[760px] lg:overflow-y-auto">
              {filteredProducts.length === 0 ? (
                <li className="py-10 text-center text-sm text-[#64748B]">
                  No menu items match your search.
                </li>
              ) : (
                filteredProducts.map((p) => {
                  const cost = calcRecipeCost(p);
                  const marginPct =
                    p.price > 0 ? Math.round(((p.price - cost) / p.price) * 100) : 0;
                  const active = p.id === selectedProduct.id;
                  const healthy = marginPct >= 65;
                  return (
                    <li
                      key={p.id}
                      onClick={() => setSelectedProductId(p.id)}
                      className={`flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5 transition-colors sm:px-5 ${
                        active
                          ? "bg-[#EFF6FF] ring-1 ring-inset ring-[#0057FF]/30"
                          : "hover:bg-[#F8FAFC]"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <img
                          src={p.image}
                          alt={p.name}
                          className="size-11 shrink-0 rounded-lg object-cover"
                        />
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm font-bold ${
                              active ? "text-[#0057FF]" : "text-[#0B1B3B]"
                            }`}
                          >
                            {p.name}
                          </p>
                          <p className="text-xs text-[#64748B] tabular-nums">
                            {p.category} · Cost {fmtPrecisePeso(cost)} ·{" "}
                            <span
                              className={`font-semibold ${
                                healthy ? "text-emerald-600" : "text-amber-600"
                              }`}
                            >
                              {marginPct}% margin
                            </span>
                          </p>
                        </div>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-1.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleQuickNudge(p, -5)}
                          aria-label={`Decrease ${p.name} price by 5 pesos`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white font-mono text-xs font-bold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                        >
                          -5
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedProductId(p.id)}
                          className={`min-w-[66px] rounded-lg px-2 py-1.5 text-center font-mono text-sm font-extrabold tabular-nums ${
                            active
                              ? "bg-[#0057FF] text-white"
                              : "bg-[#F8FAFC] text-[#0B1B3B] hover:bg-[#EFF6FF]"
                          }`}
                        >
                          {peso(p.price)}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickNudge(p, 5)}
                          aria-label={`Increase ${p.name} price by 5 pesos`}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white font-mono text-xs font-bold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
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

          {/* Right Panel: Selected Item Slider, Manual Pricing & Recipe Cost Breakdown */}
          <div className="space-y-5 lg:sticky lg:top-28 lg:self-start">
            {/* Suggested Pricing & Manual Adjustment Card */}
            <section className="space-y-5 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <img
                    src={selectedProduct.image}
                    alt={selectedProduct.name}
                    className="size-12 shrink-0 rounded-xl object-cover"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-[#0057FF]">
                      <Calculator className="size-3.5" />
                      Editing Menu Price
                    </p>
                    <h2 className="truncate text-lg font-extrabold text-[#0B1B3B]">
                      {selectedProduct.name}
                    </h2>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleStepProduct(-1)}
                    aria-label="Previous menu item"
                    className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                  >
                    <ChevronLeft className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepProduct(1)}
                    aria-label="Next menu item"
                    className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                  >
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>

              {/* Summary Tiles matching reference */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="rounded-xl bg-[#F8FAFC] p-4">
                  <p className="text-xs font-medium text-[#64748B]">Total Product Cost</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#0B1B3B]">
                    {fmtPrecisePeso(totalProductCost)}
                  </p>
                </div>
                <div className="rounded-xl bg-[#EFF6FF] p-4">
                  <p className="text-xs font-medium text-[#0057FF]">Selling Price</p>
                  <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#0057FF]">
                    {fmtPrecisePeso(selectedProduct.price)}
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
                      {peso(suggestedPrice)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleApplySuggested}
                    className="h-11 rounded-xl bg-[#FFD400] px-5 text-sm font-bold text-[#0B1B3B] whitespace-nowrap transition-opacity hover:opacity-95"
                  >
                    Apply Suggested
                  </button>
                </div>
              </div>

              {/* Manual Price & Packaging Box */}
              <div className="space-y-4 rounded-xl border border-[#E2E8F0] p-4 sm:p-5">
                <h3 className="text-sm font-bold text-[#0B1B3B]">Manual Price &amp; Packaging</h3>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#64748B]">Selling Price (₱)</label>
                    <input
                      type="number"
                      min={1}
                      value={manualPrice}
                      onChange={(e) => setManualPrice(e.target.value)}
                      className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 font-mono text-sm font-semibold text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#64748B]">Packaging (₱)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.5"
                      value={manualPackaging}
                      onChange={(e) => setManualPackaging(e.target.value)}
                      className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 font-mono text-sm font-semibold text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSaveManualPricing}
                  className="h-11 w-full rounded-xl bg-[#0057FF] text-sm font-bold text-white transition-opacity hover:opacity-95"
                >
                  Save Manual Pricing
                </button>
              </div>
            </section>

            {/* Recipe Ingredients Table Card */}
            <section className="space-y-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1B3B]">Recipe Ingredients</h3>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#64748B]">
                  {selectedProduct.recipe.length} lines
                </span>
              </div>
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
                      {selectedProduct.recipe.map((r) => (
                        <tr key={r.ingredientId} className="bg-white">
                          <td className="px-4 py-3 font-medium text-[#0B1B3B]">{r.name}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-[#0B1B3B]">
                            {r.qty} {r.unit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-xs tabular-nums text-[#64748B]">
                            {fmtPrecisePeso(r.unitCost)}/{r.unit}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-bold tabular-nums text-[#0B1B3B]">
                            {fmtPrecisePeso(r.qty * r.unitCost)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <>
          {/* Monthly Profit & Loss Summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Monthly Revenue
              </p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#0B1B3B]">
                {peso(monthlyRevenue)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">Dec 1 – Dec 24 · Online &amp; POS</p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Total Expenses
              </p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#0B1B3B]">
                {peso(totalExpenses)}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">{expenses.length} recorded entries</p>
            </div>
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Monthly Net Profit
              </p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#0057FF]">
                {peso(netIncome)}
              </p>
              <p className="mt-1 text-xs font-semibold text-emerald-600">
                {netMargin}% net operating margin
              </p>
            </div>
          </div>

          {/* Quick Expense Entry Form */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="text-sm font-bold text-[#0B1B3B]">Quick Expense Entry</h3>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-[150px_1fr_140px_140px_auto]">
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value as ExpenseCategory)}
                className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B]"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Expense description (e.g. Milk restock)"
                className="h-10 rounded-lg border border-[#E2E8F0] px-3 text-sm text-[#0B1B3B]"
              />
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="Amount (₱)"
                className="h-10 rounded-lg border border-[#E2E8F0] px-3 font-mono text-sm text-[#0B1B3B]"
              />
              <select
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                className="h-10 rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B]"
              >
                <option value="GCash">GCash</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Card">Card</option>
              </select>
              <button
                type="button"
                onClick={submitExpense}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#0057FF] px-5 text-sm font-bold text-white whitespace-nowrap"
              >
                <Plus className="size-4" />
                Log Expense
              </button>
            </div>
          </section>

          {/* Split: Category Breakdown + Recent Expenses Ledger */}
          <div className="grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
            <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
              <h3 className="text-sm font-bold text-[#0B1B3B]">Category Breakdown</h3>
              <ul className="mt-4 space-y-3.5">
                {byCategory.map((row) => {
                  const pct = totalExpenses > 0 ? Math.round((row.total / totalExpenses) * 100) : 0;
                  return (
                    <li key={row.category} className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-[#0B1B3B]">
                          {row.category} ·{" "}
                          <span className="font-mono text-xs text-[#64748B]">{pct}%</span>
                        </span>
                        <span className="font-mono font-bold tabular-nums text-[#0B1B3B]">
                          {peso(row.total)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[#F1F5F9]">
                        <div
                          className="h-full rounded-full bg-[#0057FF]"
                          style={{ width: `${Math.max(row.total > 0 ? 4 : 0, pct)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
              <div className="border-b border-[#E2E8F0] px-5 py-3.5">
                <h3 className="text-sm font-bold text-[#0B1B3B]">Recorded Expenses</h3>
              </div>
              <ul className="divide-y divide-[#E2E8F0]">
                {expenses.map((exp) => (
                  <li
                    key={exp.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#0B1B3B]">{exp.description}</p>
                      <p className="text-xs text-[#64748B]">
                        {exp.date} · {exp.category} · {exp.paidBy}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-bold tabular-nums text-[#0B1B3B]">
                      {peso(exp.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
