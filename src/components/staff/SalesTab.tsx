import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Image,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  TrendingUp,
  Upload,
  User,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CustomerReceiptCard } from "@/components/CustomerReceiptCard";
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
import {
  HISTORICAL_DEC_2026_SALES_RECORDS,
  formatCustomerOrdersSummaryText,
  groupSalesByCustomer,
  isSalePendingPayment,
  normalizeCustomerGroupKey,
  type CustomerSalesGroup,
  type ImportedSaleRecord,
} from "@/lib/historical-sales";
import {
  activeSales,
  amount,
  filterSalesByPeriod,
  isExcludedStatus,
  isLow,
  itemCost,
  money,
  parseStockSpendDateMs,
  resolvePaymentMethods,
  salePaymentLabel,
  salesTotal,
  startOfDay,
  startOfMonth,
  startOfWeek,
  stockRestockSummary,
  unitCost,
  type CafeSnapshot,
  type Ingredient,
  type OrderStatus,
  type Sale,
  type SalesPeriod,
  type StockSpendEntry,
} from "@/lib/shop";

const DAY_MS = 86_400_000;

const PERIODS: Array<{ id: SalesPeriod; label: string }> = [
  { id: "daily", label: "Today" },
  { id: "weekly", label: "This Week" },
  { id: "monthly", label: "This Month" },
  { id: "total", label: "All Time" },
];

const CHART_RANGES: Array<7 | 14 | 30> = [7, 14, 30];

const STATUS_OPTIONS: Array<{ value: OrderStatus; label: string; help: string }> = [
  { value: "done", label: "Completed", help: "Counts toward sales totals." },
  { value: "voided", label: "Voided", help: "Excluded from sales totals and restores stock." },
  {
    value: "cancelled",
    label: "Cancelled",
    help: "Excluded from sales totals and restores stock.",
  },
  { value: "declined", label: "Declined", help: "Excluded from sales totals and restores stock." },
];

const STATUS_LABEL: Record<string, string> = {
  new: "New",
  preparing: "Being made",
  ready: "Ready",
  done: "Completed",
  declined: "Declined",
  voided: "Voided",
  cancelled: "Cancelled",
};

function toDateInputValue(ts: number): string {
  const d = new Date(ts);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDateInputValue(value: string): number | null {
  const parts = value.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const [year, month, day] = parts;
  if (!year || !month || !day) return null;
  return new Date(year, month - 1, day).getTime();
}

function compactMoney(amount: number, currency: string): string {
  const symbol = currency === "PHP" ? "₱" : currency;
  if (amount === 0) return `${symbol}0`;
  if (amount >= 1000) {
    const k = amount / 1000;
    return `${symbol}${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `${symbol}${Math.round(amount)}`;
}

function csvEscape(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

interface SalesTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onChangeStatus: (sale: Sale, status: OrderStatus) => void;
  onVerifyPayment?: (sale: Sale, verified: boolean) => void;
  onDeleteOrder: (sale: Sale) => void;
  onClearAllOrders?: () => void;
  onImportHistoricalSales?: (records: readonly ImportedSaleRecord[]) => void;
  onSaveStockSpendEntries?: (entries: StockSpendEntry[]) => void;
}

export function SalesTab({
  cafe,
  busy,
  onChangeStatus,
  onVerifyPayment,
  onDeleteOrder,
  onClearAllOrders,
  onImportHistoricalSales,
  onSaveStockSpendEntries,
}: SalesTabProps) {
  const [period, setPeriod] = useState<SalesPeriod>(() => {
    const nowMs = Date.now();
    if (filterSalesByPeriod(cafe.sales, "daily", nowMs).length > 0) return "daily";
    if (filterSalesByPeriod(cafe.sales, "monthly", nowMs).length > 0) return "monthly";
    if (cafe.sales.length > 0) return "total";
    return "daily";
  });
  const [chartRange, setChartRange] = useState<7 | 14 | 30>(() => {
    const nowMs = Date.now();
    if (filterSalesByPeriod(cafe.sales, "daily", nowMs).length > 0) return 7;
    return cafe.sales.length > 0 ? 14 : 7;
  });
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [ledgerView, setLedgerView] = useState<"orders" | "customers">("orders");
  const [customerScope, setCustomerScope] = useState<"all" | "period">("all");
  const [customerSort, setCustomerSort] = useState<"spent" | "orders" | "pending">("spent");
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [channelFilter, setChannelFilter] = useState<"all" | "online" | "counter">("all");
  const [editing, setEditing] = useState<Sale | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [viewingReceipt, setViewingReceipt] = useState<Sale | null>(null);
  const [digitalReceiptSale, setDigitalReceiptSale] = useState<Sale | null>(null);
  const [spendFormOpen, setSpendFormOpen] = useState(false);
  const [spendLabel, setSpendLabel] = useState("");
  const [spendAmount, setSpendAmount] = useState("");
  const [spendDate, setSpendDate] = useState(() => toDateInputValue(Date.now()));
  const [showStockBreakdown, setShowStockBreakdown] = useState(true);
  const [expenseBasis, setExpenseBasis] = useState<"auto" | "logged" | "restock" | "reorder">(
    "auto",
  );

  const existingSaleIds = new Set(cafe.sales.map((s) => s.id));
  const missingHistoricalRecords = HISTORICAL_DEC_2026_SALES_RECORDS.filter(
    (r) => !existingSaleIds.has(r.id),
  );

  const now = Date.now();
  const todayStart = startOfDay(now);
  const inPeriod = filterSalesByPeriod(cafe.sales, period, now).sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );

  const activeDaySales =
    selectedDay !== null
      ? cafe.sales
          .filter((s) => {
            const t = Date.parse(s.at);
            return t >= selectedDay && t < selectedDay + DAY_MS;
          })
          .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
      : null;

  const scopeOrders = activeDaySales ?? inPeriod;
  const summarySales = activeSales(scopeOrders);
  const scopeRevenue = salesTotal(scopeOrders);
  const scopeExcludedCount = scopeOrders.length - summarySales.length;
  const scopePendingSales = summarySales.filter((s) => isSalePendingPayment(s));
  const scopePendingTotal = scopePendingSales.reduce((sum, s) => sum + s.total, 0);
  const totalUnitsSold = summarySales.reduce(
    (sum, s) => sum + s.lines.reduce((ls, l) => ls + l.qty, 0),
    0,
  );
  const avgOrderValue = summarySales.length > 0 ? scopeRevenue / summarySales.length : 0;

  // Estimate ingredient COGS & Gross Profit using recorded historical unit costs or current menu recipes
  const itemCostMap = new Map<string, number>();
  for (const item of cafe.items) {
    if (item.recipe.length > 0) {
      itemCostMap.set(item.id, itemCost(item, cafe.ingredients));
    }
  }
  let estimatedCogs = 0;
  let costedRevenue = 0;
  for (const sale of summarySales) {
    for (const line of sale.lines) {
      const unitIngredientCost = line.unitCost ?? itemCostMap.get(line.itemId);
      if (unitIngredientCost !== undefined) {
        estimatedCogs += unitIngredientCost * line.qty;
        costedRevenue += line.price * line.qty;
      }
    }
  }
  const estimatedGrossProfit = Math.max(0, scopeRevenue - estimatedCogs);
  const grossMarginPct =
    scopeRevenue > 0 && costedRevenue > 0
      ? Math.round((estimatedGrossProfit / scopeRevenue) * 100)
      : null;

  // Sales vs. Stock Spend (logged purchases + recipe usage + stock value on hand)
  const allSpendEntries = cafe.settings.homeContent?.stockSpendEntries ?? [];
  const periodStartMs =
    period === "daily"
      ? todayStart
      : period === "weekly"
        ? startOfWeek(now)
        : period === "monthly"
          ? startOfMonth(now)
          : 0;
  const stockSpendInScope = allSpendEntries
    .filter((entry) => {
      const ts = parseStockSpendDateMs(entry.date);
      if (ts === null) return false;
      if (selectedDay !== null) {
        return ts >= selectedDay && ts < selectedDay + DAY_MS;
      }
      if (period === "total") return true;
      return ts >= periodStartMs;
    })
    .sort((a, b) => (parseStockSpendDateMs(b.date) ?? 0) - (parseStockSpendDateMs(a.date) ?? 0));
  const stockSpendTotal = stockSpendInScope.reduce((sum, e) => sum + e.amount, 0);
  const stockSummary = stockRestockSummary(cafe.ingredients);
  const inventoryValue = stockSummary.stockValueOnHand;
  const fullRestockCost = stockSummary.fullRestockCost;
  const reorderCost = stockSummary.reorderCost;
  const netAfterStockSpend = scopeRevenue - stockSpendTotal;
  const netAfterFullRestock = scopeRevenue - fullRestockCost;
  const effectiveBasis: "logged" | "restock" | "reorder" =
    expenseBasis === "auto" ? (stockSpendTotal > 0 ? "logged" : "restock") : expenseBasis;
  const expenseTargetLabel =
    effectiveBasis === "logged"
      ? "Logged Stock Spend"
      : effectiveBasis === "reorder"
        ? `Low/Out Reorder Cost (${stockSummary.reorderCount})`
        : `Full Restock Price (${stockSummary.ingredientCount} items)`;
  const expenseTargetAmount =
    effectiveBasis === "logged"
      ? stockSpendTotal
      : effectiveBasis === "reorder"
        ? reorderCost
        : fullRestockCost;
  const netVsTarget = scopeRevenue - expenseTargetAmount;
  const coveragePct =
    expenseTargetAmount > 0 ? Math.round((scopeRevenue / expenseTargetAmount) * 100) : 0;
  const comparisonMax = Math.max(
    1,
    scopeRevenue,
    stockSpendTotal,
    estimatedCogs,
    inventoryValue,
    fullRestockCost,
  );
  const sortedIngredients = [...cafe.ingredients].sort(
    (a, b) =>
      Number(b.stock <= 0) - Number(a.stock <= 0) ||
      Number(isLow(b)) - Number(isLow(a)) ||
      b.packCost - a.packCost ||
      a.name.localeCompare(b.name),
  );
  const activeScopeLabel =
    selectedDay !== null
      ? new Date(selectedDay).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : (PERIODS.find((p) => p.id === period)?.label ?? "Today");

  function handleAddStockSpend(e: React.FormEvent) {
    e.preventDefault();
    if (!onSaveStockSpendEntries) return;
    const label = spendLabel.trim();
    const amount = Number(spendAmount);
    if (!label) {
      toast.error("Enter a description for the stock purchase.");
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error("Enter a valid purchase amount greater than 0.");
      return;
    }
    const dateValue = spendDate.trim() || toDateInputValue(Date.now());
    const entry: StockSpendEntry = {
      id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: dateValue,
      label,
      amount,
    };
    onSaveStockSpendEntries([entry, ...allSpendEntries]);
    setSpendLabel("");
    setSpendAmount("");
    setSpendDate(toDateInputValue(Date.now()));
    setSpendFormOpen(false);
    toast.success("Stock purchase logged.");
  }

  function handleDeleteStockSpend(entryId: string) {
    if (!onSaveStockSpendEntries) return;
    onSaveStockSpendEntries(allSpendEntries.filter((item) => item.id !== entryId));
    toast.success("Stock purchase removed.");
  }

  function handleQuickLogRestock(ing: Ingredient) {
    if (!onSaveStockSpendEntries || ing.packCost <= 0) return;
    const entry: StockSpendEntry = {
      id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: toDateInputValue(Date.now()),
      label: `Restock: ${ing.name} (${amount(ing.packSize, ing.unit)})`,
      amount: ing.packCost,
    };
    onSaveStockSpendEntries([entry, ...allSpendEntries]);
    toast.success(`Logged ${ing.name} restock (${money(ing.packCost, cafe.settings.currency)}).`);
  }

  // Top-selling items in current scope
  const topMap = new Map<string, { name: string; qty: number; revenue: number }>();
  for (const sale of summarySales) {
    for (const line of sale.lines) {
      const key = line.itemId || line.name;
      const cur = topMap.get(key) ?? { name: line.name, qty: 0, revenue: 0 };
      cur.qty += line.qty;
      cur.revenue += line.qty * line.price;
      topMap.set(key, cur);
    }
  }
  const topSellers = [...topMap.values()]
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 5);
  const topSellerMaxQty = Math.max(1, topSellers[0]?.qty ?? 1);

  // Payment & Channel breakdown (supports all configured digital banks, e-wallets, cash, card)
  const configuredMethods = resolvePaymentMethods(cafe.settings);
  const paymentAmountMap = new Map<string, number>();
  for (const sale of summarySales) {
    const label = salePaymentLabel(sale);
    paymentAmountMap.set(label, (paymentAmountMap.get(label) ?? 0) + sale.total);
  }
  const paymentSplitLabels: string[] = [];
  const seenPaymentLabels = new Set<string>();
  for (const m of configuredMethods) {
    if (
      (m.enabledOnline || m.enabledPos || (paymentAmountMap.get(m.name) ?? 0) > 0) &&
      !seenPaymentLabels.has(m.name.toLowerCase())
    ) {
      seenPaymentLabels.add(m.name.toLowerCase());
      paymentSplitLabels.push(m.name);
    }
  }
  for (const sale of scopeOrders) {
    const label = salePaymentLabel(sale);
    if (!seenPaymentLabels.has(label.toLowerCase())) {
      seenPaymentLabels.add(label.toLowerCase());
      paymentSplitLabels.push(label);
    }
  }
  const byPayment = (label: string) => paymentAmountMap.get(label) ?? 0;
  const onlineRevenue = summarySales
    .filter((s) => s.source === "online")
    .reduce((sum, s) => sum + s.total, 0);
  const counterRevenue = summarySales
    .filter((s) => s.source !== "online")
    .reduce((sum, s) => sum + s.total, 0);
  const onlineOrderCount = summarySales.filter((s) => s.source === "online").length;
  const counterOrderCount = summarySales.length - onlineOrderCount;

  // Daily chart data
  const days = Array.from({ length: chartRange }, (_, idx) => {
    const day = todayStart - (chartRange - 1 - idx) * DAY_MS;
    const daySales = cafe.sales.filter((s) => {
      const t = Date.parse(s.at);
      return t >= day && t < day + DAY_MS;
    });
    const dayActive = activeSales(daySales);
    const dayTotal = dayActive.reduce((sum, s) => sum + s.total, 0);
    const dateObj = new Date(day);
    return {
      day,
      total: dayTotal,
      orderCount: dayActive.length,
      isToday: day === todayStart,
      shortDate: dateObj.toLocaleDateString([], { month: "short", day: "numeric" }),
      dayNum: String(dateObj.getDate()),
      weekday: dateObj.toLocaleDateString([], { weekday: "short" }),
      fullLabel: dateObj.toLocaleDateString([], {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }),
    };
  });
  const peak = Math.max(1, ...days.map((d) => d.total));
  const rangeTotal = days.reduce((sum, d) => sum + d.total, 0);
  const rangeOrders = days.reduce((sum, d) => sum + d.orderCount, 0);

  const selectedDateLabel =
    selectedDay !== null
      ? new Date(selectedDay).toLocaleDateString([], {
          weekday: "short",
          month: "short",
          day: "numeric",
          year: "numeric",
        })
      : null;

  // Customer order gathering (All Time or Current Period)
  const customerSourceSales = customerScope === "all" ? cafe.sales : scopeOrders;
  const allCustomerGroups = groupSalesByCustomer(customerSourceSales);
  const customerQ = customerSearch.trim().toLowerCase();
  const visibleCustomerGroups = allCustomerGroups
    .filter((g) => {
      if (!customerQ) return true;
      return (
        g.displayName.toLowerCase().includes(customerQ) ||
        (g.phone ?? "").toLowerCase().includes(customerQ) ||
        g.itemsBreakdown.some((i) => i.name.toLowerCase().includes(customerQ))
      );
    })
    .sort((a, b) => {
      if (a.isWalkIn !== b.isWalkIn) return a.isWalkIn ? 1 : -1;
      if (customerSort === "pending") {
        return b.pendingTotal - a.pendingTotal || b.totalSpent - a.totalSpent;
      }
      if (customerSort === "orders") {
        return b.activeOrderCount - a.activeOrderCount || b.totalSpent - a.totalSpent;
      }
      return b.totalSpent - a.totalSpent || b.activeOrderCount - a.activeOrderCount;
    });

  const activeCustomerGroup: CustomerSalesGroup | null =
    (selectedCustomerKey ? allCustomerGroups.find((g) => g.key === selectedCustomerKey) : null) ??
    visibleCustomerGroups[0] ??
    null;

  function openCustomerOrders(customerName?: string | null) {
    const key = normalizeCustomerGroupKey(customerName);
    setSelectedCustomerKey(key);
    setCustomerScope("all");
    setLedgerView("customers");
  }

  // Filtered ledger orders
  const q = search.trim().toLowerCase();
  const filteredLedger = scopeOrders.filter((sale) => {
    if (paymentFilter !== "all" && salePaymentLabel(sale) !== paymentFilter) return false;
    if (channelFilter !== "all" && sale.source !== channelFilter) return false;
    if (q) {
      const haystack = [
        `#${sale.number}`,
        String(sale.number),
        sale.gcashPayment?.referenceNumber ?? "",
        sale.customer ?? "",
        sale.phone ?? "",
        ...sale.lines.map((l) => l.name),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  function downloadOrdersCsv(orders: Sale[], filenameSlug: string) {
    if (orders.length === 0) {
      toast.error("No orders to export for the current filter.");
      return;
    }
    const headers = [
      "Order #",
      "Ref",
      "Date & Time",
      "Channel",
      "Customer",
      "Payment",
      "Payment Status",
      "Order Status",
      "Items",
      `Total (${cafe.settings.currency})`,
    ];
    const rows = orders.map((s) => {
      const itemsSummary = s.lines
        .map((l) => {
          const opts = [l.size, ...(l.addons ?? [])].filter(Boolean).join(" / ");
          return opts ? `${l.qty}x ${l.name} (${opts})` : `${l.qty}x ${l.name}`;
        })
        .join("; ");
      return [
        s.number,
        s.gcashPayment?.referenceNumber ?? "",
        new Date(s.at).toLocaleString(),
        s.source === "online" ? "Website" : "Counter Till",
        s.customer ?? "Walk-in",
        salePaymentLabel(s),
        isSalePendingPayment(s) ? "Pending" : "Paid",
        STATUS_LABEL[s.status] ?? s.status,
        itemsSummary,
        s.total.toFixed(2),
      ]
        .map(csvEscape)
        .join(",");
    });
    const csvContent = [headers.map(csvEscape).join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `roxpresso-sales-${filenameSlug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${orders.length} orders to CSV.`);
  }

  function exportCsv() {
    const label = selectedDay !== null ? toDateInputValue(selectedDay) : period;
    downloadOrdersCsv(filteredLedger, label);
  }

  async function copyCustomerSummary(group: CustomerSalesGroup) {
    const text = formatCustomerOrdersSummaryText(
      group,
      cafe.settings.currency,
      cafe.settings.cafeName,
    );
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Copied ${group.displayName}'s order summary.`);
    } catch {
      toast.error("Could not copy to clipboard.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Period Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
            Sales &amp; Reports
          </h2>
          <p className="text-sm text-muted-foreground">
            {selectedDay !== null
              ? `Inspecting ${selectedDateLabel}`
              : `${PERIODS.find((p) => p.id === period)?.label} performance across online & counter orders`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-secondary/50 p-1">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPeriod(p.id);
                  setSelectedDay(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors sm:text-sm ${
                  selectedDay === null && period === p.id
                    ? "bg-card text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <label className="relative flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-3 text-xs text-foreground shadow-2xs">
            <Calendar className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="sr-only">Pick a date</span>
            <input
              type="date"
              max={toDateInputValue(todayStart)}
              value={selectedDay !== null ? toDateInputValue(selectedDay) : ""}
              onChange={(e) => {
                const parsed = parseDateInputValue(e.target.value);
                setSelectedDay(parsed !== null ? startOfDay(parsed) : null);
              }}
              aria-label="Inspect sales by date"
              className="bg-transparent text-xs font-semibold text-foreground outline-none"
            />
          </label>

          {selectedDay !== null ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedDay(null)}
              className="h-9 rounded-xl px-2.5 text-xs"
            >
              <X className="size-3.5" />
              Clear day
            </Button>
          ) : null}

          {onImportHistoricalSales && missingHistoricalRecords.length > 0 ? (
            <Button
              size="sm"
              variant="default"
              disabled={busy}
              onClick={() => onImportHistoricalSales(HISTORICAL_DEC_2026_SALES_RECORDS)}
              className="h-9 rounded-xl px-3 text-xs font-semibold"
            >
              <Upload className="size-3.5" />
              Import Dec 18–23 Sheet ({missingHistoricalRecords.length})
            </Button>
          ) : null}

          <Button
            size="sm"
            variant="outline"
            onClick={exportCsv}
            className="h-9 rounded-xl px-3 text-xs font-semibold"
          >
            <Download className="size-3.5" />
            Export CSV
          </Button>

          {onClearAllOrders && cafe.sales.length > 0 ? (
            <div className="relative">
              <Button
                size="icon"
                variant="outline"
                disabled={busy}
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="More sales actions"
                className="size-9 rounded-xl"
              >
                <MoreHorizontal className="size-4" />
              </Button>
              {menuOpen ? (
                <div className="absolute right-0 top-11 z-20 w-52 rounded-xl border border-border bg-card p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmClearAll(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="size-3.5" />
                    Clear all sales history
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* 4-Card KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Gross Sales
            </p>
            <BarChart3 className="size-4 text-primary" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground sm:text-3xl">
            {money(scopeRevenue, cafe.settings.currency)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summarySales.length} {summarySales.length === 1 ? "order" : "orders"}
            {scopePendingTotal > 0
              ? ` · ${money(scopePendingTotal, cafe.settings.currency)} pending`
              : ""}
            {scopeExcludedCount > 0 ? ` · ${scopeExcludedCount} void/declined` : ""}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Items Sold
            </p>
            <ShoppingBag className="size-4 text-primary" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground sm:text-3xl">
            {totalUnitsSold}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {onlineOrderCount} online · {counterOrderCount} counter
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Avg Order Value
            </p>
            <Receipt className="size-4 text-primary" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-foreground sm:text-3xl">
            {money(avgOrderValue, cafe.settings.currency)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Per completed ticket</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-2xs">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Est. Gross Profit
            </p>
            <TrendingUp className="size-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-3xl">
            {money(estimatedGrossProfit, cafe.settings.currency)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {grossMarginPct !== null
              ? `${grossMarginPct}% est. margin · ${money(estimatedCogs, cafe.settings.currency)} COGS`
              : "Link recipes in Menu to calculate margin"}
          </p>
        </div>
      </div>

      {/* Sales vs. Stock Spend Comparison */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Package className="size-4 text-primary" />
              <h3 className="font-display text-base font-bold text-foreground">
                Sales vs. Stock Spend
              </h3>
              {expenseTargetAmount > 0 ? (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                    netVsTarget >= 0
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                  }`}
                >
                  {netVsTarget >= 0
                    ? `Net: +${money(netVsTarget, cafe.settings.currency)}`
                    : `Net: -${money(Math.abs(netVsTarget), cafe.settings.currency)}`}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {activeScopeLabel} · Current sales compared against total stocks, restock prices, and
              logged purchases
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex rounded-lg border border-border bg-secondary/50 p-0.5"
              role="group"
              aria-label="Expense break-even target"
            >
              {(
                [
                  { id: "logged", label: "Logged" },
                  { id: "restock", label: "Full Restock" },
                  { id: "reorder", label: "Low Only" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setExpenseBasis(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    effectiveBasis === opt.id
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {onSaveStockSpendEntries ? (
              <Button
                size="sm"
                variant={spendFormOpen ? "outline" : "default"}
                disabled={busy}
                onClick={() => setSpendFormOpen((open) => !open)}
                className="h-9 rounded-xl px-3 text-xs font-semibold"
              >
                {spendFormOpen ? (
                  <>
                    <X className="size-3.5" />
                    Close
                  </>
                ) : (
                  <>
                    <Plus className="size-3.5" />
                    Log Stock Purchase
                  </>
                )}
              </Button>
            ) : null}
          </div>
        </div>

        {/* Break-Even Coverage Banner */}
        <div className="mt-4 rounded-xl border border-border/80 bg-secondary/35 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground">
              {expenseTargetAmount > 0 ? (
                netVsTarget >= 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                    <CheckCircle2 className="size-3.5 shrink-0" />
                    Expenses covered ({coveragePct}% of {expenseTargetLabel}) ·{" "}
                    {money(netVsTarget, cafe.settings.currency)} surplus
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    {coveragePct}% of {expenseTargetLabel} covered ·{" "}
                    {money(Math.abs(netVsTarget), cafe.settings.currency)} more sales needed to
                    break even
                  </span>
                )
              ) : (
                <span className="text-muted-foreground">
                  No expenses logged for {expenseTargetLabel}. Set ingredient pack costs or log a
                  stock purchase to track break-even.
                </span>
              )}
            </span>
            <span className="font-mono font-bold tabular-nums text-foreground">
              {money(scopeRevenue, cafe.settings.currency)} /{" "}
              {money(expenseTargetAmount, cafe.settings.currency)}
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-background/80">
            <div
              className={`h-full rounded-full transition-all ${
                expenseTargetAmount > 0 && netVsTarget >= 0
                  ? "bg-emerald-600"
                  : expenseTargetAmount > 0
                    ? "bg-amber-500"
                    : "bg-muted-foreground/30"
              }`}
              style={{
                width: `${expenseTargetAmount > 0 ? Math.min(100, Math.max(4, coveragePct)) : 0}%`,
              }}
            />
          </div>
        </div>

        {spendFormOpen && onSaveStockSpendEntries ? (
          <form
            onSubmit={handleAddStockSpend}
            className="mt-4 grid gap-2.5 rounded-xl border border-border bg-secondary/40 p-3.5 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,0.8fr)_minmax(0,0.9fr)_auto]"
          >
            <Input
              value={spendLabel}
              onChange={(e) => setSpendLabel(e.target.value)}
              placeholder="e.g. Fresh milk & espresso beans"
              aria-label="Stock purchase description"
              className="h-9 rounded-lg bg-background text-sm"
            />
            <Input
              type="number"
              min="0.01"
              step="0.01"
              value={spendAmount}
              onChange={(e) => setSpendAmount(e.target.value)}
              placeholder="Amount"
              aria-label="Stock purchase amount"
              className="h-9 rounded-lg bg-background text-sm tabular-nums"
            />
            <Input
              type="date"
              value={spendDate}
              onChange={(e) => setSpendDate(e.target.value)}
              aria-label="Stock purchase date"
              className="h-9 rounded-lg bg-background text-sm tabular-nums"
            />
            <Button
              type="submit"
              size="sm"
              disabled={busy}
              className="h-9 rounded-lg px-4 text-xs font-semibold"
            >
              Save Purchase
            </Button>
          </form>
        ) : null}

        <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div className="space-y-3.5">
            {[
              {
                label: "Current Sales",
                value: scopeRevenue,
                barClass: "bg-primary",
                note: `${summarySales.length} ${summarySales.length === 1 ? "order" : "orders"}`,
              },
              {
                label: "Logged Stock Spend",
                value: stockSpendTotal,
                barClass: "bg-amber-500",
                note: `${stockSpendInScope.length} ${stockSpendInScope.length === 1 ? "purchase" : "purchases"}`,
              },
              {
                label: "Full Restock Price (1 pack each)",
                value: fullRestockCost,
                barClass: "bg-rose-500",
                note:
                  stockSummary.reorderCount > 0
                    ? `${stockSummary.reorderCount} low/out · ${money(reorderCost, cafe.settings.currency)} urgent`
                    : `${stockSummary.ingredientCount} items stocked`,
              },
              {
                label: "Current Stock Value on Hand",
                value: inventoryValue,
                barClass: "bg-emerald-600",
                note: `${stockSummary.ingredientCount} ingredients tracked`,
              },
              {
                label: "Recipe Stock Used (COGS)",
                value: estimatedCogs,
                barClass: "bg-[#0B1B3B] dark:bg-slate-300",
                note: grossMarginPct !== null ? `${grossMarginPct}% gross margin` : "From recipes",
              },
            ].map((row) => {
              const pct =
                row.value > 0 ? Math.max(4, Math.round((row.value / comparisonMax) * 100)) : 0;
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-foreground">
                      {row.label}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        · {row.note}
                      </span>
                    </span>
                    <span className="font-mono font-bold tabular-nums text-foreground">
                      {money(row.value, cafe.settings.currency)}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={`h-full rounded-full transition-all ${row.barClass}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}

            {/* Compact KPI Strip matching summary view */}
            <div className="mt-2 grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-secondary/35 p-3.5 sm:grid-cols-4">
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Total Orders</p>
                <p className="font-display mt-0.5 text-base font-extrabold tabular-nums text-foreground">
                  {summarySales.length}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Total Variable Cost</p>
                <p className="font-display mt-0.5 text-base font-extrabold tabular-nums text-foreground">
                  {money(estimatedCogs, cafe.settings.currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Gross Profit</p>
                <p className="font-display mt-0.5 text-base font-extrabold tabular-nums text-foreground">
                  {money(estimatedGrossProfit, cafe.settings.currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-muted-foreground">Gross Margin</p>
                <p className="font-display mt-0.5 text-base font-extrabold tabular-nums text-foreground">
                  {grossMarginPct !== null ? `${grossMarginPct}%` : "—"}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-xl border border-border/80 bg-secondary/25 p-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Net vs. Logged Spend
                </p>
                <p
                  className={`font-display mt-1 text-xl font-extrabold tabular-nums ${
                    netAfterStockSpend >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-destructive"
                  }`}
                >
                  {money(netAfterStockSpend, cafe.settings.currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Net vs. Full Restock
                </p>
                <p
                  className={`font-display mt-1 text-xl font-extrabold tabular-nums ${
                    netAfterFullRestock >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-destructive"
                  }`}
                >
                  {money(netAfterFullRestock, cafe.settings.currency)}
                </p>
              </div>
            </div>

            <div className="border-t border-border/70 pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Logged Purchases ({activeScopeLabel})
              </p>
              {stockSpendInScope.length === 0 ? (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  No stock purchases logged for this period yet. Log a purchase above or click{" "}
                  <span className="font-semibold text-foreground">+ Log</span> on any ingredient
                  below.
                </p>
              ) : (
                <ul className="mt-2 max-h-44 divide-y divide-border/70 overflow-y-auto pr-1">
                  {stockSpendInScope.map((entry) => (
                    <li
                      key={entry.id}
                      className="flex items-center justify-between gap-2 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground">{entry.label}</p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {entry.date}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="font-mono font-bold tabular-nums text-foreground">
                          {money(entry.amount, cafe.settings.currency)}
                        </span>
                        {onSaveStockSpendEntries ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDeleteStockSpend(entry.id)}
                            aria-label={`Delete purchase ${entry.label}`}
                            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Total Stocks & Restock Prices Table */}
        <div className="mt-5 border-t border-border pt-4">
          <button
            type="button"
            onClick={() => setShowStockBreakdown((open) => !open)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div>
              <h4 className="font-display text-sm font-bold text-foreground">
                Total Stocks &amp; Restock Prices ({stockSummary.ingredientCount})
              </h4>
              <p className="text-xs text-muted-foreground tabular-nums">
                Value on hand:{" "}
                <strong className="text-foreground">
                  {money(inventoryValue, cafe.settings.currency)}
                </strong>{" "}
                · Full 1-pack restock:{" "}
                <strong className="text-foreground">
                  {money(fullRestockCost, cafe.settings.currency)}
                </strong>
                {stockSummary.reorderCount > 0 ? (
                  <>
                    {" "}
                    · Low/out reorder now ({stockSummary.reorderCount}):{" "}
                    <strong className="text-amber-700 dark:text-amber-400">
                      {money(reorderCost, cafe.settings.currency)}
                    </strong>
                  </>
                ) : null}
              </p>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border bg-secondary/50 px-2.5 py-1 text-xs font-semibold text-foreground">
              {showStockBreakdown ? (
                <>
                  Hide <ChevronUp className="size-3.5" />
                </>
              ) : (
                <>
                  Show <ChevronDown className="size-3.5" />
                </>
              )}
            </span>
          </button>

          {showStockBreakdown ? (
            sortedIngredients.length === 0 ? (
              <p className="mt-3 text-xs text-muted-foreground">
                No ingredients configured yet. Add ingredients and pack costs in Stock to compare
                against sales.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-xl border border-border/80">
                <table
                  aria-label="Total stocks and restock prices"
                  className="w-full min-w-[620px] text-left text-xs"
                >
                  <thead className="bg-secondary/50 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5">Ingredient</th>
                      <th className="px-3 py-2.5 text-right">In Stock</th>
                      <th className="px-3 py-2.5 text-right">Pack Size</th>
                      <th className="px-3 py-2.5 text-right">Restock Price</th>
                      <th className="px-3 py-2.5 text-right">Stock Value</th>
                      <th className="px-3 py-2.5">Status</th>
                      {onSaveStockSpendEntries ? (
                        <th className="px-3 py-2.5 text-right">Action</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/70">
                    {sortedIngredients.map((ing) => {
                      const valOnHand = Math.max(0, ing.stock) * unitCost(ing);
                      const out = ing.stock <= 0;
                      const low = isLow(ing);
                      return (
                        <tr key={ing.id} className="hover:bg-secondary/25">
                          <td className="px-3 py-2 font-semibold text-foreground">{ing.name}</td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                            {amount(ing.stock, ing.unit)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-muted-foreground">
                            {amount(ing.packSize, ing.unit)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-foreground">
                            {money(ing.packCost, cafe.settings.currency)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-foreground">
                            {money(valOnHand, cafe.settings.currency)}
                          </td>
                          <td className="px-3 py-2">
                            {out ? (
                              <span className="inline-flex rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                                Out
                              </span>
                            ) : low ? (
                              <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                Low
                              </span>
                            ) : (
                              <span className="inline-flex rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                                OK
                              </span>
                            )}
                          </td>
                          {onSaveStockSpendEntries ? (
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                disabled={busy || ing.packCost <= 0}
                                onClick={() => handleQuickLogRestock(ing)}
                                className="rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-semibold text-foreground transition-colors hover:border-primary hover:text-primary disabled:opacity-40"
                              >
                                + Log
                              </button>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t border-border bg-secondary/40 font-bold text-foreground">
                    <tr>
                      <td className="px-3 py-2.5" colSpan={3}>
                        Totals ({stockSummary.ingredientCount} ingredients ·{" "}
                        {stockSummary.reorderCount} low/out)
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {money(fullRestockCost, cafe.settings.currency)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {money(inventoryValue, cafe.settings.currency)}
                      </td>
                      <td
                        className="px-3 py-2.5 text-[11px] font-semibold text-muted-foreground"
                        colSpan={onSaveStockSpendEntries ? 2 : 1}
                      >
                        Reorder: {money(reorderCost, cafe.settings.currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          ) : null}
        </div>
      </section>

      {/* 2-Column Insights: Daily Chart + Top Sellers & Payment Mix */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        {/* Revenue Bar Chart */}
        <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-border bg-card p-5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                Daily Revenue Trend
              </h3>
              <p className="text-xs text-muted-foreground tabular-nums">
                Last {chartRange} days: {money(rangeTotal, cafe.settings.currency)} ({rangeOrders}{" "}
                {rangeOrders === 1 ? "order" : "orders"}) · Tap a bar to inspect
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-border bg-secondary/50 p-0.5">
              {CHART_RANGES.map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setChartRange(range)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                    chartRange === range
                      ? "bg-card text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {range}d
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div
              className={`flex h-52 items-end gap-1.5 ${
                chartRange === 30 ? "min-w-[640px]" : chartRange === 14 ? "min-w-[440px]" : "w-full"
              }`}
              role="group"
              aria-label="Recent daily sales chart"
            >
              {days.map((d) => {
                const isSelected = selectedDay === d.day;
                const heightPct = d.total > 0 ? Math.max(8, Math.round((d.total / peak) * 100)) : 3;
                return (
                  <button
                    key={d.day}
                    type="button"
                    onClick={() => setSelectedDay(isSelected ? null : d.day)}
                    aria-pressed={isSelected}
                    aria-label={`${d.fullLabel}: ${money(d.total, cafe.settings.currency)}, ${d.orderCount} ${d.orderCount === 1 ? "order" : "orders"}`}
                    title={`${d.fullLabel} — ${money(d.total, cafe.settings.currency)} (${d.orderCount} ${d.orderCount === 1 ? "order" : "orders"})`}
                    className={`group flex flex-1 flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isSelected ? "bg-primary/10" : "hover:bg-secondary/70"
                    }`}
                  >
                    <span
                      className={`font-mono text-[10px] font-semibold tabular-nums leading-none ${
                        isSelected
                          ? "text-primary"
                          : chartRange === 7
                            ? "text-muted-foreground"
                            : "text-muted-foreground opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {compactMoney(d.total, cafe.settings.currency)}
                    </span>
                    <div className="flex h-32 w-full items-end px-0.5">
                      <div
                        className={`w-full rounded-t-md transition-all ${
                          isSelected
                            ? "bg-primary ring-2 ring-accent"
                            : d.isToday
                              ? "bg-primary/85 group-hover:bg-primary"
                              : d.total > 0
                                ? "bg-primary/25 group-hover:bg-primary/55"
                                : "bg-muted"
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span
                      suppressHydrationWarning
                      className={`text-[11px] leading-tight whitespace-nowrap ${
                        isSelected || d.isToday
                          ? "font-bold text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      {chartRange === 7 ? d.shortDate : d.dayNum}
                    </span>
                    {chartRange === 7 ? (
                      <span
                        suppressHydrationWarning
                        className="text-[10px] leading-none text-muted-foreground"
                      >
                        {d.isToday ? "Today" : d.weekday}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Rail: Top Sellers + Payment & Channel Mix */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-2xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-foreground">
                Top-Selling Items
              </h3>
              <span className="text-[11px] font-semibold text-muted-foreground">By cups/units</span>
            </div>
            {topSellers.length === 0 ? (
              <p className="py-5 text-center text-xs text-muted-foreground">
                No completed items in this timeframe yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {topSellers.map((item, idx) => (
                  <li key={item.name} className="space-y-1">
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="truncate font-semibold text-foreground">
                        <span className="mr-1.5 font-mono text-muted-foreground">{idx + 1}.</span>
                        {item.name}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums text-muted-foreground">
                        <strong className="text-foreground">{item.qty}</strong> ·{" "}
                        {money(item.revenue, cafe.settings.currency)}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{
                          width: `${Math.max(8, Math.round((item.qty / topSellerMaxQty) * 100))}%`,
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-border bg-card p-5 shadow-2xs">
            <h3 className="font-display mb-3 text-base font-bold text-foreground">
              Payment &amp; Channel Split
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {paymentSplitLabels.map((label) => {
                const amt = byPayment(label);
                const share = scopeRevenue > 0 ? Math.round((amt / scopeRevenue) * 100) : 0;
                return (
                  <div key={label} className="rounded-xl bg-secondary/45 px-3 py-2.5">
                    <p className="truncate text-[11px] font-semibold text-muted-foreground">
                      {label}
                    </p>
                    <p className="font-display mt-0.5 text-sm font-bold tabular-nums text-foreground">
                      {money(amt, cafe.settings.currency)}
                    </p>
                    <p className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {share}%
                    </p>
                  </div>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <span className="text-muted-foreground">
                Website:{" "}
                <strong className="font-mono text-foreground">
                  {money(onlineRevenue, cafe.settings.currency)}
                </strong>
              </span>
              <span className="text-muted-foreground">
                Counter Till:{" "}
                <strong className="font-mono text-foreground">
                  {money(counterRevenue, cafe.settings.currency)}
                </strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Searchable, Filterable Sales Ledger + By Customer Gathering View */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h3 className="font-display text-lg font-bold text-foreground">
                {ledgerView === "customers"
                  ? "Orders by Customer"
                  : selectedDay !== null
                    ? `Orders on ${selectedDateLabel}`
                    : "Sales Ledger"}
              </h3>
              <p className="text-xs text-muted-foreground tabular-nums">
                {ledgerView === "customers"
                  ? `${allCustomerGroups.length} ${allCustomerGroups.length === 1 ? "person" : "people"} · Select any customer to gather all their orders`
                  : `Showing ${filteredLedger.length} of ${scopeOrders.length} ${scopeOrders.length === 1 ? "record" : "records"}`}
              </p>
            </div>

            <div
              className="inline-flex rounded-xl border border-border bg-secondary/50 p-0.5"
              role="tablist"
              aria-label="Sales ledger view mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={ledgerView === "orders"}
                onClick={() => setLedgerView("orders")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  ledgerView === "orders"
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Receipt className="size-3.5" />
                All Orders ({scopeOrders.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={ledgerView === "customers"}
                onClick={() => setLedgerView("customers")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  ledgerView === "customers"
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Users className="size-3.5" />
                By Customer ({allCustomerGroups.length})
              </button>
            </div>
          </div>

          {ledgerView === "orders" ? (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Order #, customer, item…"
                  className="h-8 rounded-full pl-8 text-xs"
                />
              </div>

              <div className="inline-flex max-w-full flex-wrap rounded-2xl border border-border bg-secondary/50 p-0.5">
                {["all", ...paymentSplitLabels].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPaymentFilter(p)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      paymentFilter === p
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {p === "all" ? "All Pay" : p}
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-full border border-border bg-secondary/50 p-0.5">
                {(
                  [
                    { id: "all", label: "All" },
                    { id: "online", label: "Online" },
                    { id: "counter", label: "Counter" },
                  ] as const
                ).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setChannelFilter(ch.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                      channelFilter === ch.id
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-border bg-secondary/50 p-0.5">
                <button
                  type="button"
                  onClick={() => setCustomerScope("all")}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    customerScope === "all"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  All Time ({cafe.sales.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerScope("period")}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    customerScope === "period"
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Selected Period ({scopeOrders.length})
                </button>
              </div>
            </div>
          )}
        </div>

        {ledgerView === "customers" ? (
          allCustomerGroups.length === 0 ? (
            <div className="px-5 py-14 text-center text-sm text-muted-foreground">
              No customer orders recorded in this timeframe yet.
            </div>
          ) : (
            <div className="grid divide-y divide-border lg:grid-cols-[minmax(0,310px)_minmax(0,1fr)] lg:divide-x lg:divide-y-0">
              {/* Customer List */}
              <div className="flex flex-col bg-secondary/15">
                <div className="space-y-2 border-b border-border p-3.5">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Find a person (e.g. BRYX, IROH)…"
                      aria-label="Search customers"
                      className="h-8 rounded-full bg-card pl-8 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        { id: "spent", label: "Top Spent" },
                        { id: "orders", label: "Most Orders" },
                        { id: "pending", label: "Pending First" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCustomerSort(opt.id)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                          customerSort === opt.id
                            ? "bg-primary text-primary-foreground"
                            : "bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="max-h-[540px] divide-y divide-border overflow-y-auto">
                  {visibleCustomerGroups.length === 0 ? (
                    <p className="px-4 py-8 text-center text-xs text-muted-foreground">
                      No matching customers found.
                    </p>
                  ) : (
                    visibleCustomerGroups.map((group) => {
                      const selected = activeCustomerGroup?.key === group.key;
                      return (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => setSelectedCustomerKey(group.key)}
                          className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                            selected
                              ? "bg-primary/10 ring-1 ring-inset ring-primary/30"
                              : "hover:bg-secondary/45"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <User
                                className={`size-3.5 shrink-0 ${
                                  selected ? "text-primary" : "text-muted-foreground"
                                }`}
                              />
                              <p className="truncate text-sm font-bold text-foreground">
                                {group.displayName}
                              </p>
                            </div>
                            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                              {group.activeOrderCount}{" "}
                              {group.activeOrderCount === 1 ? "order" : "orders"} ·{" "}
                              {group.totalItems} {group.totalItems === 1 ? "item" : "items"}
                            </p>
                            {group.pendingTotal > 0 ? (
                              <span className="mt-1 inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                {money(group.pendingTotal, cafe.settings.currency)} Pending
                              </span>
                            ) : null}
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="font-display text-sm font-extrabold tabular-nums text-foreground">
                              {money(group.totalSpent, cafe.settings.currency)}
                            </p>
                            <p className="font-mono text-[10px] text-muted-foreground">
                              {new Date(group.lastOrderAt).toLocaleDateString([], {
                                month: "short",
                                day: "numeric",
                              })}
                            </p>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Selected Customer Gathered Orders Detail */}
              {activeCustomerGroup ? (
                <div className="flex flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-card px-5 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-display text-xl font-extrabold text-foreground">
                          {activeCustomerGroup.displayName}
                        </h4>
                        {activeCustomerGroup.pendingTotal > 0 ? (
                          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                            {activeCustomerGroup.pendingCount} Pending (
                            {money(activeCustomerGroup.pendingTotal, cafe.settings.currency)})
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            All Paid
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {activeCustomerGroup.phone ? `${activeCustomerGroup.phone} · ` : ""}
                        Gathered {activeCustomerGroup.activeOrderCount}{" "}
                        {activeCustomerGroup.activeOrderCount === 1 ? "order" : "orders"} from{" "}
                        {new Date(activeCustomerGroup.firstOrderAt).toLocaleDateString([], {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                        {activeCustomerGroup.firstOrderAt !== activeCustomerGroup.lastOrderAt
                          ? ` – ${new Date(activeCustomerGroup.lastOrderAt).toLocaleDateString([], {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}`
                          : ""}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void copyCustomerSummary(activeCustomerGroup)}
                        className="h-8 rounded-xl px-3 text-xs font-semibold"
                      >
                        <Copy className="size-3.5" />
                        Copy Summary
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          downloadOrdersCsv(
                            activeCustomerGroup.orders,
                            `customer-${activeCustomerGroup.displayName
                              .toLowerCase()
                              .replace(/[^a-z0-9]+/g, "-")}`,
                          )
                        }
                        className="h-8 rounded-xl px-3 text-xs font-semibold"
                      >
                        <Download className="size-3.5" />
                        Export Customer CSV
                      </Button>
                    </div>
                  </div>

                  {/* Customer KPIs */}
                  <div className="grid grid-cols-2 gap-3 border-b border-border bg-secondary/20 px-5 py-4 sm:grid-cols-4">
                    <div className="rounded-xl border border-border bg-card px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Orders
                      </p>
                      <p className="font-display mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                        {activeCustomerGroup.activeOrderCount}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {activeCustomerGroup.totalItems} total items
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-card px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Total Spent
                      </p>
                      <p className="font-display mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                        {money(activeCustomerGroup.totalSpent, cafe.settings.currency)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Combined total</p>
                    </div>
                    <div className="rounded-xl border border-border bg-card px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Paid
                      </p>
                      <p className="font-display mt-0.5 text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {money(activeCustomerGroup.paidTotal, cafe.settings.currency)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Settled</p>
                    </div>
                    <div className="rounded-xl border border-border bg-card px-3 py-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Pending Balance
                      </p>
                      <p
                        className={`font-display mt-0.5 text-lg font-extrabold tabular-nums ${
                          activeCustomerGroup.pendingTotal > 0
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-muted-foreground"
                        }`}
                      >
                        {money(activeCustomerGroup.pendingTotal, cafe.settings.currency)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {activeCustomerGroup.pendingTotal > 0 ? "Needs payment" : "No balance"}
                      </p>
                    </div>
                  </div>

                  {/* Items Ordered Breakdown & Payment Mix */}
                  <div className="space-y-2.5 border-b border-border px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        Items Bought:
                      </span>
                      {activeCustomerGroup.itemsBreakdown.map((item) => (
                        <span
                          key={item.name}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/45 px-2.5 py-0.5 text-xs font-semibold text-foreground"
                        >
                          <span className="font-mono text-primary">{item.qty}×</span>
                          {item.name}
                          <span className="font-mono text-[11px] text-muted-foreground">
                            ({money(item.total, cafe.settings.currency)})
                          </span>
                        </span>
                      ))}
                    </div>
                    {Object.keys(activeCustomerGroup.paymentMix).length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="text-[11px] font-bold uppercase tracking-wider">
                          Payment Mix:
                        </span>
                        {Object.entries(activeCustomerGroup.paymentMix).map(([label, stats]) => (
                          <span key={label} className="tabular-nums">
                            <strong className="text-foreground">{label}</strong>: {stats.count} (
                            {money(stats.total, cafe.settings.currency)})
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {/* Customer's Gathered Orders Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-border bg-secondary/35 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        <tr>
                          <th className="px-5 py-2.5">Date &amp; Order</th>
                          <th className="px-4 py-2.5">Items</th>
                          <th className="px-4 py-2.5">Payment</th>
                          <th className="px-4 py-2.5 text-right">Total</th>
                          <th className="px-5 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {activeCustomerGroup.orders.map((sale) => {
                          const excluded = isExcludedStatus(sale.status);
                          const pendingPayment = isSalePendingPayment(sale);
                          return (
                            <tr key={sale.id} className="hover:bg-secondary/20">
                              <td className="whitespace-nowrap px-5 py-3 align-top">
                                <p className="font-mono text-xs font-bold tabular-nums text-foreground">
                                  #{sale.number}
                                  {sale.gcashPayment?.referenceNumber ? (
                                    <span className="ml-1.5 font-normal text-muted-foreground">
                                      ({sale.gcashPayment.referenceNumber})
                                    </span>
                                  ) : null}
                                </p>
                                <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                                  {new Date(sale.at).toLocaleString([], {
                                    month: "short",
                                    day: "numeric",
                                    year: "numeric",
                                    hour: "numeric",
                                    minute: "2-digit",
                                  })}
                                </p>
                              </td>
                              <td className="px-4 py-3 align-top">
                                <p
                                  className={`text-sm font-semibold leading-snug ${
                                    excluded
                                      ? "text-muted-foreground line-through"
                                      : "text-foreground"
                                  }`}
                                >
                                  {sale.lines
                                    .map((l) => {
                                      const opts = [l.size, ...(l.addons ?? [])]
                                        .filter(Boolean)
                                        .join(" · ");
                                      return opts
                                        ? `${l.qty}× ${l.name} (${opts})`
                                        : `${l.qty}× ${l.name}`;
                                    })
                                    .join(", ")}
                                </p>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 align-top">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="inline-flex rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-foreground">
                                    {salePaymentLabel(sale)}
                                  </span>
                                  {pendingPayment ? (
                                    <span className="inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                      Pending
                                    </span>
                                  ) : !excluded ? (
                                    <span className="inline-flex rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                                      Paid
                                    </span>
                                  ) : null}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 text-right align-top">
                                <span
                                  className={`font-display text-sm font-bold tabular-nums ${
                                    excluded
                                      ? "text-muted-foreground line-through"
                                      : "text-foreground"
                                  }`}
                                >
                                  {money(sale.total, cafe.settings.currency)}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-5 py-2.5 text-right align-top">
                                <div className="inline-flex items-center justify-end gap-1">
                                  {pendingPayment && onVerifyPayment ? (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={busy}
                                      onClick={() => onVerifyPayment(sale, true)}
                                      className="h-7 rounded-lg border-emerald-500/40 bg-emerald-500/10 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                                    >
                                      <CheckCircle2 className="size-3.5" />
                                      Mark Paid
                                    </Button>
                                  ) : null}
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setDigitalReceiptSale(sale)}
                                    aria-label={`Digital receipt for sale ${sale.number}`}
                                    className="h-7 rounded-lg px-2 text-[11px]"
                                  >
                                    <Receipt className="size-3.5" />
                                    Receipt
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    disabled={busy}
                                    onClick={() => setEditing(sale)}
                                    aria-label={`Edit sale ${sale.number}`}
                                    className="h-7 rounded-lg px-2 text-[11px]"
                                  >
                                    <Pencil className="size-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </div>
          )
        ) : filteredLedger.length === 0 ? (
          <div className="px-5 py-14 text-center text-sm text-muted-foreground">
            {scopeOrders.length === 0
              ? selectedDay !== null
                ? "No sales recorded on this day."
                : "No sales recorded for this period yet."
              : "No orders match your search or filters."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table aria-label="Order sales ledger" className="w-full text-left text-sm">
              <thead className="border-b border-border bg-secondary/40 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">Order</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Channel &amp; Customer</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLedger.slice(0, 150).map((sale) => {
                  const excluded = isExcludedStatus(sale.status);
                  const pendingPayment = isSalePendingPayment(sale);
                  return (
                    <tr key={sale.id} className="hover:bg-secondary/25">
                      <td className="whitespace-nowrap px-5 py-3.5 align-top">
                        <p className="font-mono text-xs font-bold tabular-nums text-foreground">
                          #{sale.number}
                          {sale.gcashPayment?.referenceNumber ? (
                            <span className="ml-1.5 font-normal text-muted-foreground">
                              ({sale.gcashPayment.referenceNumber})
                            </span>
                          ) : null}
                        </p>
                        <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {new Date(sale.at).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "numeric",
                            minute: "2-digit",
                          })}
                        </p>
                      </td>
                      <td className="max-w-xs px-4 py-3.5 align-top">
                        <p
                          className={`text-sm font-semibold leading-snug ${
                            excluded ? "text-muted-foreground line-through" : "text-foreground"
                          }`}
                        >
                          {sale.lines
                            .map((l) => {
                              const opts = [l.size, ...(l.addons ?? [])]
                                .filter(Boolean)
                                .join(" · ");
                              return opts ? `${l.qty}× ${l.name} (${opts})` : `${l.qty}× ${l.name}`;
                            })
                            .join(", ")}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {excluded ? (
                            <span className="inline-block rounded-full bg-destructive/12 px-2 py-0.5 text-[10px] font-bold text-destructive">
                              {STATUS_LABEL[sale.status]}
                            </span>
                          ) : sale.status !== "done" ? (
                            <span className="inline-block rounded-full bg-primary/12 px-2 py-0.5 text-[10px] font-bold text-primary">
                              {STATUS_LABEL[sale.status]}
                            </span>
                          ) : null}
                          {sale.rewardDiscount && sale.rewardDiscount > 0 ? (
                            <span className="inline-block rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              Reward -{money(sale.rewardDiscount, cafe.settings.currency)}
                            </span>
                          ) : null}
                          {sale.rewardReversed ? (
                            <span className="inline-block rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                              Reward refunded
                            </span>
                          ) : null}
                          {sale.syncedOffline ? (
                            <span className="inline-block rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                              Offline synced
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 align-top text-xs">
                        <p className="font-semibold text-foreground">
                          {sale.source === "online" ? "Website" : "Counter / Dine-in"}
                        </p>
                        <button
                          type="button"
                          onClick={() => openCustomerOrders(sale.customer)}
                          title={`Gather all orders for ${sale.customer ?? "Walk-in"}`}
                          className="mt-0.5 inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <User className="size-3" />
                          {sale.customer ?? (sale.source === "online" ? "Guest" : "Walk-in")}
                        </button>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold text-foreground">
                            {salePaymentLabel(sale)}
                          </span>
                          {pendingPayment ? (
                            <span className="inline-flex rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                              Pending
                            </span>
                          ) : !excluded ? (
                            <span className="inline-flex rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                              Paid
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right align-top">
                        <span
                          className={`font-display text-sm font-bold tabular-nums ${
                            excluded ? "text-muted-foreground line-through" : "text-foreground"
                          }`}
                        >
                          {money(sale.total, cafe.settings.currency)}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right align-top">
                        <div className="inline-flex items-center justify-end gap-1">
                          {pendingPayment && onVerifyPayment ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => onVerifyPayment(sale, true)}
                              aria-label={`Mark sale ${sale.number} as paid`}
                              className="h-7 rounded-lg border-emerald-500/40 bg-emerald-500/10 px-2 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/20 dark:text-emerald-300"
                            >
                              <CheckCircle2 className="size-3.5" />
                              Mark Paid
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDigitalReceiptSale(sale)}
                            aria-label={`Digital receipt for sale ${sale.number}`}
                            className="h-7 rounded-lg px-2 text-[11px]"
                          >
                            <Receipt className="size-3.5" />
                            Receipt
                          </Button>
                          {sale.gcashPayment?.receiptUrl ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setViewingReceipt(sale)}
                              aria-label={`View payment proof for sale ${sale.number}`}
                              className="h-7 rounded-lg px-2 text-[11px]"
                            >
                              <Image className="size-3.5" />
                              Proof
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setEditing(sale)}
                            aria-label={`Edit sale ${sale.number}`}
                            className="h-7 rounded-lg px-2 text-[11px]"
                          >
                            <Pencil className="size-3.5" />
                            Edit
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => onDeleteOrder(sale)}
                            aria-label={`Remove sale ${sale.number}`}
                            className="size-7 rounded-lg text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Edit Sale Status Dialog */}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display">Edit sale #{editing?.number}</DialogTitle>
            <DialogDescription>
              {editing?.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")} ·{" "}
              {editing ? money(editing.total, cafe.settings.currency) : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2 py-2">
            {STATUS_OPTIONS.map((opt) => {
              const selected = editing?.status === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (editing) {
                      onChangeStatus(editing, opt.value);
                      setEditing(null);
                    }
                  }}
                  className={`flex flex-col items-start rounded-xl border px-4 py-3 text-left transition-colors ${
                    selected
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border hover:bg-secondary"
                  }`}
                >
                  <span className="text-sm font-semibold">{opt.label}</span>
                  <span className="text-xs text-muted-foreground">{opt.help}</span>
                </button>
              );
            })}
          </div>
          <DialogFooter className="flex-row justify-between sm:justify-between">
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                if (editing) {
                  onDeleteOrder(editing);
                  setEditing(null);
                }
              }}
            >
              <Trash2 className="size-4" />
              Remove from list
            </Button>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Clear All Sales Dialog */}
      <Dialog open={confirmClearAll} onOpenChange={setConfirmClearAll}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">
              Remove all sales history &amp; orders?
            </DialogTitle>
            <DialogDescription>
              This permanently deletes all {cafe.sales.length} recorded{" "}
              {cafe.sales.length === 1 ? "order" : "orders"} and sales totals. Your menu, stock,
              logo, and cafe settings will stay untouched.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClearAll(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={() => {
                onClearAllOrders?.();
                setConfirmClearAll(false);
              }}
            >
              <Trash2 className="size-4" />
              Remove all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Digital Payment Receipt Viewer */}
      <Dialog
        open={viewingReceipt !== null}
        onOpenChange={(open) => !open && setViewingReceipt(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">
              {viewingReceipt ? salePaymentLabel(viewingReceipt) : "Payment"} Receipt · Order #
              {viewingReceipt?.number}
            </DialogTitle>
            <DialogDescription>
              {viewingReceipt?.gcashPayment?.referenceNumber
                ? `Ref #: ${viewingReceipt.gcashPayment.referenceNumber}`
                : "Attached payment receipt"}
              {viewingReceipt?.gcashPayment?.senderName
                ? ` · From ${viewingReceipt.gcashPayment.senderName}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {viewingReceipt?.gcashPayment?.receiptUrl ? (
            <div className="overflow-hidden rounded-xl border border-border bg-secondary/30 p-2">
              <img
                src={viewingReceipt.gcashPayment.receiptUrl}
                alt={`Payment receipt for order #${viewingReceipt.number}`}
                className="max-h-[65dvh] w-full rounded-lg object-contain"
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setViewingReceipt(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Customer Digital Receipt Viewer */}
      <Dialog
        open={digitalReceiptSale !== null}
        onOpenChange={(open) => !open && setDigitalReceiptSale(null)}
      >
        <DialogContent className="max-w-md border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
          <DialogHeader className="pb-1">
            <DialogTitle className="text-base font-bold text-[#0B1B3B]">
              Customer Digital Receipt
            </DialogTitle>
            <DialogDescription className="text-xs text-[#64748B]">
              Download, copy, SMS, or print the receipt for Order #{digitalReceiptSale?.number}.
            </DialogDescription>
          </DialogHeader>
          {digitalReceiptSale
            ? (() => {
                const totalDiscount =
                  (digitalReceiptSale.rewardDiscount ?? 0) +
                  (digitalReceiptSale.promoDiscount ?? 0) +
                  (digitalReceiptSale.manualDiscount ?? 0);
                const discountParts = [
                  digitalReceiptSale.rewardDiscount
                    ? `Reward (${digitalReceiptSale.rewardLabel ?? "Loyalty"})`
                    : null,
                  digitalReceiptSale.promoDiscount
                    ? (digitalReceiptSale.promoLabel ?? "Promo")
                    : null,
                  digitalReceiptSale.manualDiscount ? "Manual discount" : null,
                ].filter(Boolean);
                return (
                  <CustomerReceiptCard
                    compact
                    receipt={{
                      cafeName: cafe.settings.cafeName,
                      orderNumber: digitalReceiptSale.number,
                      dateLabel: new Date(digitalReceiptSale.at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      }),
                      paymentLabel: salePaymentLabel(digitalReceiptSale),
                      channelLabel:
                        digitalReceiptSale.source === "online" ? "Online Pickup" : "Counter POS",
                      customerName: digitalReceiptSale.customer ?? undefined,
                      customerPhone: digitalReceiptSale.phone ?? undefined,
                      currency: cafe.settings.currency,
                      lines: digitalReceiptSale.lines.map((l) => ({
                        name: l.name,
                        qty: l.qty,
                        unitPrice: l.price,
                        specs:
                          [l.size, ...(l.addons ?? [])].filter(Boolean).join(" · ") || undefined,
                      })),
                      subtotal: digitalReceiptSale.subtotal,
                      discountLabel:
                        discountParts.length > 0 ? discountParts.join(" + ") : undefined,
                      discountAmount: totalDiscount > 0 ? totalDiscount : undefined,
                      total: digitalReceiptSale.total,
                      footerMessage:
                        cafe.settings.homeContent?.footerTagline ||
                        `Thank you for brewing your day with ${cafe.settings.cafeName}!`,
                    }}
                  />
                );
              })()
            : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
