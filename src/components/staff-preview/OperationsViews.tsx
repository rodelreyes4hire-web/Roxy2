import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  CheckCircle2,
  CreditCard,
  Download,
  Flame,
  Gift,
  Minus,
  Plus,
  Receipt,
  Search,
  Smartphone,
  Snowflake,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CustomerReceiptCard, type DigitalReceiptData } from "@/components/CustomerReceiptCard";
import { SalesTrendChart } from "@/components/staff/SalesTrendChart";

import {
  peso,
  type PreviewCategory,
  type PreviewExpense,
  type PreviewInventoryItem,
  type PreviewLoyaltyMember,
  type PreviewOrder,
  type PreviewOrderStage,
  type PreviewPayment,
  type PreviewProduct,
} from "@/components/staff-preview/preview-data";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type DateRangeKey = "today" | "yesterday" | "week" | "month" | "custom";

const RANGE_PRESETS: Record<
  DateRangeKey,
  {
    label: string;
    multiplier: number;
    expensesTotal: number;
    trendLabels: string[];
    trendValues: number[];
  }
> = {
  today: {
    label: "Today",
    multiplier: 1,
    expensesTotal: 3250,
    trendLabels: ["7a", "8a", "9a", "10a", "11a", "12p", "1p", "2p"],
    trendValues: [1150, 2480, 3420, 4180, 2950, 3120, 2340, 1890],
  },
  yesterday: {
    label: "Yesterday",
    multiplier: 0.92,
    expensesTotal: 2980,
    trendLabels: ["7a", "8a", "9a", "10a", "11a", "12p", "1p", "2p"],
    trendValues: [980, 2240, 3100, 3850, 2740, 2910, 2050, 1680],
  },
  week: {
    label: "This Week",
    multiplier: 6.4,
    expensesTotal: 24600,
    trendLabels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
    trendValues: [16400, 18200, 17850, 20400, 24900, 27300, 21530],
  },
  month: {
    label: "This Month",
    multiplier: 24.5,
    expensesTotal: 61210,
    trendLabels: ["W1", "W2", "W3", "W4"],
    trendValues: [118400, 132600, 141200, 134900],
  },
  custom: {
    label: "Custom Range",
    multiplier: 12.2,
    expensesTotal: 34200,
    trendLabels: ["Dec 18", "Dec 19", "Dec 20", "Dec 21", "Dec 22", "Dec 23", "Dec 24"],
    trendValues: [17900, 19200, 22400, 25600, 24100, 21800, 21530],
  },
};

/* -------------------------------------------------------------------------- */
/* 1. EXECUTIVE ANALYTICS DASHBOARD                                           */
/* -------------------------------------------------------------------------- */
export function PreviewDashboardView({
  orders,
  products,
  inventory,
  expenses,
  onNavigate,
}: {
  orders: PreviewOrder[];
  products: PreviewProduct[];
  inventory: PreviewInventoryItem[];
  expenses: PreviewExpense[];
  onNavigate: (section: "inventory" | "orders" | "pos") => void;
}) {
  const [range, setRange] = useState<DateRangeKey>("today");
  const preset = RANGE_PRESETS[range];

  const activeOrders = orders.filter((o) => o.stage !== "cancelled");
  const baseRevenue = activeOrders.reduce((s, o) => s + o.total, 0) + 19610;
  const totalSales = Math.round(baseRevenue * preset.multiplier);
  const totalOrders = Math.round((activeOrders.length + 68) * preset.multiplier);
  const aov = totalOrders > 0 ? totalSales / totalOrders : 0;

  const estExpenses =
    range === "month" ? expenses.reduce((s, e) => s + e.amount, 0) : preset.expensesTotal;
  const estCogs = Math.round(totalSales * 0.27);
  const netProfit = Math.max(0, totalSales - estCogs - estExpenses);
  const marginPct = totalSales > 0 ? Math.round((netProfit / totalSales) * 100) : 0;

  const maxTrend = Math.max(0, ...preset.trendValues);
  const trendPoints = preset.trendValues.map((value, i) => ({
    label: preset.trendLabels[i] ?? "",
    value,
  }));

  const bestSellers = [
    {
      name: "Spanish Latte",
      units: Math.round(42 * preset.multiplier),
      revenue: Math.round(6720 * preset.multiplier),
    },
    {
      name: "Iced Caramel Macchiato",
      units: Math.round(31 * preset.multiplier),
      revenue: Math.round(5270 * preset.multiplier),
    },
    {
      name: "Iced Matcha Latte",
      units: Math.round(24 * preset.multiplier),
      revenue: Math.round(4560 * preset.multiplier),
    },
    {
      name: "Americano",
      units: Math.round(22 * preset.multiplier),
      revenue: Math.round(2530 * preset.multiplier),
    },
    {
      name: "Brioche Ensaymada",
      units: Math.round(19 * preset.multiplier),
      revenue: Math.round(1805 * preset.multiplier),
    },
  ];

  const paymentSplit = [
    { label: "GCash", share: 54, amount: Math.round(totalSales * 0.54) },
    { label: "Cash", share: 31, amount: Math.round(totalSales * 0.31) },
    { label: "Card", share: 15, amount: Math.round(totalSales * 0.15) },
  ];

  const lowStock = inventory.filter((i) => i.stock <= i.minThreshold);

  return (
    <div className="space-y-6">
      {/* Full-width Segmented Date Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-1.5">
        {(Object.keys(RANGE_PRESETS) as DateRangeKey[]).map((key) => {
          const active = range === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setRange(key)}
              className={`h-10 flex-1 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                active
                  ? "bg-[#0057FF] text-white"
                  : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
              }`}
            >
              {RANGE_PRESETS[key].label}
            </button>
          );
        })}
      </div>

      {/* 4-Column KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total Sales",
            value: peso(totalSales),
            meta: `${preset.label} · +12.4% vs prior`,
          },
          {
            label: "Total Orders",
            value: totalOrders.toLocaleString("en-PH"),
            meta: `${activeOrders.length} active · ${products.filter((p) => p.available).length} live items`,
          },
          { label: "Average Order Value", value: peso(aov), meta: "Online & Counter combined" },
          {
            label: "Net Profit / Margin",
            value: `${peso(netProfit)}`,
            meta: `${marginPct}% net margin · after COGS & opex`,
            accent: true,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              {kpi.label}
            </p>
            <p
              className={`mt-2 font-mono text-3xl font-bold tracking-tight tabular-nums ${
                kpi.accent ? "text-[#0057FF]" : "text-[#0B1B3B]"
              }`}
            >
              {kpi.value}
            </p>
            <p className="mt-1.5 text-xs text-[#64748B]">{kpi.meta}</p>
          </div>
        ))}
      </div>

      {/* Two-Column Lower Section */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        {/* Left: Smooth Electric Blue Area Chart + Revenue vs Expenses */}
        <div className="space-y-6">
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B1B3B]">Sales Trend</h2>
                <p className="text-xs text-[#64748B]">
                  {preset.label} · Gross sales velocity across counter &amp; online pickup
                </p>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-[#0057FF]">
                Peak {peso(maxTrend)}
              </span>
            </div>

            <div className="mt-5">
              <SalesTrendChart points={trendPoints} formatValue={peso} />
            </div>
          </section>

          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-bold text-[#0B1B3B]">Revenue vs. Expenses</h2>
              <span className="text-xs font-medium text-[#64748B]">
                {preset.label} · Operating overview
              </span>
            </div>
            <div className="mt-5 space-y-4">
              {[
                { label: "Gross Revenue", value: totalSales, pct: 100, color: "bg-[#0057FF]" },
                {
                  label: "Ingredient COGS (est. 27%)",
                  value: estCogs,
                  pct: Math.min(100, Math.round((estCogs / Math.max(1, totalSales)) * 100)),
                  color: "bg-[#0B1B3B]",
                },
                {
                  label: "Operating Expenses",
                  value: estExpenses,
                  pct: Math.min(100, Math.round((estExpenses / Math.max(1, totalSales)) * 100)),
                  color: "bg-[#FFD400]",
                },
              ].map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-[#0B1B3B]">{row.label}</span>
                    <span className="font-mono font-bold tabular-nums text-[#0B1B3B]">
                      {peso(row.value)}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${Math.max(4, row.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Stacked Clean List Cards */}
        <div className="space-y-6">
          {/* Best-Selling Products */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1B3B]">Best-Selling Products</h2>
              <span className="text-xs text-[#64748B]">Units · Revenue</span>
            </div>
            <ul className="mt-4 divide-y divide-[#E2E8F0]">
              {bestSellers.map((item, idx) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <span className="truncate font-medium text-[#0B1B3B]">
                    <span className="mr-2 font-mono text-xs text-[#64748B]">0{idx + 1}</span>
                    {item.name}
                  </span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-[#64748B]">
                    <strong className="text-[#0B1B3B]">{item.units}</strong> · {peso(item.revenue)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Payment Method Breakdown */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-base font-bold text-[#0B1B3B]">Payment Method Breakdown</h2>
            <ul className="mt-4 space-y-3">
              {paymentSplit.map((pm) => (
                <li key={pm.label} className="space-y-1">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-[#0B1B3B]">
                      {pm.label} ·{" "}
                      <span className="font-mono text-xs text-[#64748B]">{pm.share}%</span>
                    </span>
                    <span className="font-mono font-bold tabular-nums text-[#0B1B3B]">
                      {peso(pm.amount)}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className={`h-full rounded-full ${
                        pm.label === "GCash"
                          ? "bg-[#0057FF]"
                          : pm.label === "Cash"
                            ? "bg-[#FFD400]"
                            : "bg-[#0B1B3B]"
                      }`}
                      style={{ width: `${pm.share}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Low-Stock Ingredient Alerts */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#0B1B3B]">
                <AlertTriangle className="size-4 text-amber-500" />
                Low-Stock Alerts
              </h2>
              <button
                type="button"
                onClick={() => onNavigate("inventory")}
                className="text-xs font-semibold text-[#0057FF] hover:underline"
              >
                Manage stock
              </button>
            </div>
            {lowStock.length === 0 ? (
              <p className="mt-3 text-sm text-[#64748B]">
                All ingredients are above reorder levels.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E2E8F0]">
                {lowStock.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#0B1B3B]">{item.name}</p>
                      <p className="text-xs text-[#64748B]">
                        {item.supplier} · Min {item.minThreshold} {item.unit}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold tabular-nums text-amber-600">
                      {item.stock} {item.unit}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. POS / TILL REGISTER                                                     */
/* -------------------------------------------------------------------------- */
interface PosTicketLine {
  key: string;
  productId: string;
  name: string;
  unitPrice: number;
  qty: number;
  specs?: string;
}

type DiscountPreset = "none" | "senior20" | "student10" | "custom";

function orderToDigitalReceipt(
  order: PreviewOrder,
  opts: {
    footerMessage: string;
    pickupPrepMins: number;
    customerPhone?: string;
    cashReceived?: number;
    changeDue?: number;
  },
): DigitalReceiptData {
  const subtotal = order.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
  return {
    cafeName: "Roxpresso",
    orderNumber: order.number,
    dateLabel: order.createdAtLabel,
    paymentLabel: order.paidLabel,
    channelLabel: order.source,
    customerName: order.customerFirstName,
    customerPhone: opts.customerPhone,
    pickupEstimate:
      order.pickupTime === "Counter" ? `~${opts.pickupPrepMins} mins` : order.pickupTime,
    currency: "₱",
    lines: order.lines.map((l) => ({
      name: l.name,
      qty: l.qty,
      unitPrice: l.unitPrice,
      specs: l.specs,
    })),
    subtotal,
    discountLabel: order.discountLabel,
    discountAmount: order.discountAmount,
    total: order.total,
    cashReceived: opts.cashReceived,
    changeDue: opts.changeDue,
    footerMessage: opts.footerMessage,
  };
}

export function PreviewPosView({
  products,
  members,
  receiptFooterMessage,
  pickupPrepMins,
  onCompleteOrder,
}: {
  products: PreviewProduct[];
  members: PreviewLoyaltyMember[];
  receiptFooterMessage: string;
  pickupPrepMins: number;
  onCompleteOrder: (order: PreviewOrder) => void;
}) {
  const [category, setCategory] = useState<"All" | PreviewCategory>("All");
  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<PosTicketLine[]>([
    {
      key: "spanish-latte::Iced::16oz Large::75%",
      productId: "spanish-latte",
      name: "Spanish Latte",
      unitPrice: 170,
      qty: 1,
      specs: "Iced · 16oz Large · 75%",
    },
  ]);
  const [discountPreset, setDiscountPreset] = useState<DiscountPreset>("none");
  const [customDiscountPct, setCustomDiscountPct] = useState("15");
  const [payment, setPayment] = useState<PreviewPayment>("GCash");
  const [cashReceived, setCashReceived] = useState("");
  const [memberPhone, setMemberPhone] = useState("");

  // Option picker modal for drinks
  const [pickingProduct, setPickingProduct] = useState<PreviewProduct | null>(null);
  const [pickTemp, setPickTemp] = useState<"Hot" | "Iced">("Iced");
  const [pickSize, setPickSize] = useState<"12oz Regular" | "16oz Large">("12oz Regular");
  const [pickSweet, setPickSweet] = useState<"100%" | "75%" | "50%">("100%");

  const [receipt, setReceipt] = useState<{
    order: PreviewOrder;
    customerPhone?: string;
    cashGiven?: number;
    change?: number;
  } | null>(null);

  const visibleProducts = products.filter(
    (p) =>
      (category === "All" || p.category === category) &&
      (!search.trim() || p.name.toLowerCase().includes(search.trim().toLowerCase())),
  );

  function addLine(line: PosTicketLine) {
    setLines((cur) => {
      const found = cur.find((l) => l.key === line.key);
      if (found) {
        return cur.map((l) => (l.key === line.key ? { ...l, qty: l.qty + line.qty } : l));
      }
      return [...cur, line];
    });
  }

  function handleTileClick(product: PreviewProduct) {
    if (!product.available) {
      toast.error(`${product.name} is currently marked unavailable.`);
      return;
    }
    if (product.isDrink) {
      setPickingProduct(product);
      setPickTemp(product.icedAvailable ? "Iced" : "Hot");
      setPickSize("12oz Regular");
      setPickSweet("100%");
      return;
    }
    addLine({
      key: product.id,
      productId: product.id,
      name: product.name,
      unitPrice: product.price,
      qty: 1,
    });
  }

  function confirmDrinkAdd() {
    if (!pickingProduct) return;
    const upcharge = pickSize === "16oz Large" ? 20 : 0;
    const specs = [
      pickTemp,
      pickSize,
      pickingProduct.sweetnessEnabled ? `${pickSweet} sweet` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    addLine({
      key: `${pickingProduct.id}::${specs}`,
      productId: pickingProduct.id,
      name: pickingProduct.name,
      unitPrice: pickingProduct.price + upcharge,
      qty: 1,
      specs,
    });
    setPickingProduct(null);
  }

  function adjustQty(key: string, delta: number) {
    setLines((cur) =>
      cur.map((l) => (l.key === key ? { ...l, qty: l.qty + delta } : l)).filter((l) => l.qty > 0),
    );
  }

  const subtotal = lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
  const discountRate =
    discountPreset === "senior20"
      ? 0.2
      : discountPreset === "student10"
        ? 0.1
        : discountPreset === "custom"
          ? Math.max(0, Math.min(100, Number(customDiscountPct) || 0)) / 100
          : 0;
  const discountAmount = Math.round(subtotal * discountRate * 100) / 100;
  const total = Math.max(0, subtotal - discountAmount);

  const cleanPhone = memberPhone.replace(/\D/g, "");
  const matchedMember =
    cleanPhone.length >= 4 ? (members.find((m) => m.phone.includes(cleanPhone)) ?? null) : null;

  const cashNum = cashReceived.trim() ? Number(cashReceived) : Number.NaN;
  const changeDue = Number.isFinite(cashNum) && cashNum > 0 ? cashNum - total : null;

  function completeSale() {
    if (lines.length === 0) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const newOrder: PreviewOrder = {
      id: `ord-${Date.now()}`,
      number: Math.floor(1050 + Math.random() * 40),
      stage: "preparing",
      source: "POS",
      payment,
      paidLabel: `${payment} Paid`,
      customerFirstName: matchedMember
        ? (matchedMember.name.split(" ")[0] ?? "Walk-in")
        : "Walk-in",
      pickupTime: "Counter",
      createdAtLabel: `Dec 24 · ${nowTime}`,
      lines: lines.map((l) => ({
        productId: l.productId,
        name: l.name,
        qty: l.qty,
        unitPrice: l.unitPrice,
        specs: l.specs,
      })),
      discountLabel:
        discountPreset === "senior20"
          ? "Senior/PWD 20%"
          : discountPreset === "student10"
            ? "Student 10%"
            : discountPreset === "custom"
              ? `Custom ${Math.round(discountRate * 100)}%`
              : undefined,
      discountAmount: discountAmount > 0 ? discountAmount : undefined,
      total,
    };
    onCompleteOrder(newOrder);
    setReceipt({
      order: newOrder,
      customerPhone: matchedMember?.phone ?? (cleanPhone.length >= 10 ? cleanPhone : undefined),
      cashGiven: payment === "Cash" && Number.isFinite(cashNum) ? cashNum : undefined,
      change: payment === "Cash" && changeDue !== null && changeDue >= 0 ? changeDue : undefined,
    });
    setLines([]);
    setCashReceived("");
    setDiscountPreset("none");
    setMemberPhone("");
    toast.success(`Order #${newOrder.number} sent to barista queue`);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.85fr)_minmax(340px,1fr)]">
      {/* Left (~65%): Underlined Category Tabs + Search + 4-Col Product Tiles */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-6 overflow-x-auto">
            {(["All", "Coffee", "Not coffee", "Pastry"] as const).map((cat) => {
              const active = category === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`h-11 shrink-0 border-b-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "border-[#0057FF] text-[#0057FF]"
                      : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="relative mb-2 w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products…"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm text-[#0B1B3B] placeholder:text-[#94A3B8] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4">
          {visibleProducts.map((product) => {
            const qtyInCart = lines
              .filter((l) => l.productId === product.id)
              .reduce((s, l) => s + l.qty, 0);
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => handleTileClick(product)}
                className={`group flex flex-col overflow-hidden rounded-xl border bg-white text-left transition-colors ${
                  !product.available
                    ? "border-[#E2E8F0] opacity-55"
                    : qtyInCart > 0
                      ? "border-[#0057FF] ring-1 ring-[#0057FF]"
                      : "border-[#E2E8F0] hover:border-[#0057FF]/60"
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#F1F5F9]">
                  <img
                    src={product.image}
                    alt={product.name}
                    className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  {qtyInCart > 0 ? (
                    <span className="absolute right-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-md bg-[#0057FF] px-2 font-mono text-xs font-bold tabular-nums text-white">
                      {qtyInCart}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col justify-between gap-2 p-3.5">
                  <p className="text-sm font-semibold leading-snug text-[#0B1B3B]">
                    {product.name}
                  </p>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-sm font-bold tabular-nums text-[#0B1B3B]">
                      {peso(product.price)}
                    </span>
                    <span className="text-[11px] text-[#64748B]">
                      {!product.available ? "Unavailable" : product.isDrink ? "Options" : "1-tap"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right (~35%, Fixed Panel): Current Order Ticket */}
      <aside className="flex flex-col rounded-xl border border-[#E2E8F0] bg-white p-5 lg:sticky lg:top-6 lg:self-start">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3.5">
          <div>
            <h2 className="text-base font-bold text-[#0B1B3B]">Current Order</h2>
            <p className="text-xs text-[#64748B] tabular-nums">
              {lines.reduce((s, l) => s + l.qty, 0)} items · Walk-in Register
            </p>
          </div>
          {lines.length > 0 ? (
            <button
              type="button"
              onClick={() => setLines([])}
              className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#64748B] hover:bg-[#F8FAFC] hover:text-red-600"
            >
              <Trash2 className="size-3.5" />
              Clear
            </button>
          ) : null}
        </div>

        {/* Ticket Items */}
        {lines.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#64748B]">
            Tap a product tile to add items to the order.
          </div>
        ) : (
          <ul className="max-h-60 divide-y divide-[#E2E8F0] overflow-y-auto py-1">
            {lines.map((line) => (
              <li key={line.key} className="flex items-center justify-between gap-2 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#0B1B3B]">{line.name}</p>
                  {line.specs ? (
                    <p className="truncate text-xs text-[#64748B]">{line.specs}</p>
                  ) : null}
                  <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#0B1B3B]">
                    {peso(line.qty * line.unitPrice)}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => adjustQty(line.key, -1)}
                    className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#0B1B3B] hover:bg-[#F8FAFC]"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="w-7 text-center font-mono text-sm font-bold tabular-nums text-[#0B1B3B]">
                    {line.qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustQty(line.key, 1)}
                    className="flex size-9 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#0B1B3B] hover:bg-[#F8FAFC]"
                    aria-label="Increase quantity"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Quick Discount Selector */}
        <div className="space-y-2 border-t border-[#E2E8F0] pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">Discount</p>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: "none", label: "None" },
                { id: "senior20", label: "SC/PWD 20%" },
                { id: "student10", label: "Student 10%" },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDiscountPreset(d.id)}
                className={`h-10 rounded-lg border px-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                  discountPreset === d.id
                    ? "border-[#0057FF] bg-[#0057FF]/8 text-[#0057FF]"
                    : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:bg-[#F8FAFC]"
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>
          {discountPreset === "custom" ? (
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={100}
                value={customDiscountPct}
                onChange={(e) => setCustomDiscountPct(e.target.value)}
                className="h-10 w-24 rounded-lg border border-[#E2E8F0] px-3 font-mono text-sm text-[#0B1B3B]"
              />
              <span className="text-xs text-[#64748B]">% off subtotal</span>
            </div>
          ) : null}
        </div>

        {/* 3-Column Payment Selector with Yellow Active Fill/Border */}
        <div className="mt-4 space-y-2 border-t border-[#E2E8F0] pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
            Payment Method
          </p>
          <div className="grid grid-cols-3 gap-2">
            {(["Cash", "GCash", "Card"] as const).map((pm) => {
              const active = payment === pm;
              const Icon = pm === "Cash" ? Banknote : pm === "GCash" ? Smartphone : CreditCard;
              return (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPayment(pm)}
                  className={`flex h-11 items-center justify-center gap-1.5 rounded-lg border text-sm font-bold whitespace-nowrap transition-colors ${
                    active
                      ? "border-[#FFD400] bg-[#FFD400] text-[#0B1B3B]"
                      : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:bg-[#F8FAFC]"
                  }`}
                >
                  <Icon className="size-4" />
                  {pm}
                </button>
              );
            })}
          </div>

          {payment === "Cash" && lines.length > 0 ? (
            <div className="space-y-2 pt-2">
              <div className="grid grid-cols-4 gap-1.5">
                {[total, 200, 500, 1000].map((val, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCashReceived(String(val))}
                    className="h-9 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-xs font-semibold tabular-nums text-[#0B1B3B] hover:border-[#0057FF]"
                  >
                    {idx === 0 ? "Exact" : `₱${val}`}
                  </button>
                ))}
              </div>
              <input
                type="number"
                inputMode="decimal"
                placeholder="Cash received (₱)"
                value={cashReceived}
                onChange={(e) => setCashReceived(e.target.value)}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
              {changeDue !== null ? (
                <div className="flex items-center justify-between text-xs font-bold tabular-nums">
                  <span className={changeDue >= 0 ? "text-emerald-700" : "text-red-600"}>
                    {changeDue >= 0 ? "Change due" : "Short by"}
                  </span>
                  <span className="font-mono text-sm text-[#0B1B3B]">
                    {peso(Math.abs(changeDue))}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Optional Loyalty Mobile Lookup */}
        <div className="mt-4 space-y-1.5 border-t border-[#E2E8F0] pt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-[#0B1B3B]">
              <Gift className="size-3.5 text-[#0057FF]" />
              Loyalty Mobile Lookup
            </span>
            {matchedMember ? (
              <span className="font-mono font-semibold text-[#0057FF]">
                {matchedMember.name.split(" ")[0]} · {matchedMember.stamps}/
                {matchedMember.stampsGoal} stamps
              </span>
            ) : null}
          </div>
          <input
            type="tel"
            value={memberPhone}
            onChange={(e) => setMemberPhone(e.target.value)}
            placeholder="0917 123 4567 (optional)"
            className="h-10 w-full rounded-lg border border-[#E2E8F0] px-3 font-mono text-sm text-[#0B1B3B] placeholder:text-[#94A3B8] focus:border-[#0057FF] focus:outline-none"
          />
        </div>

        {/* Totals & Electric Blue Complete Order Button */}
        <div className="mt-4 space-y-2 border-t border-[#E2E8F0] pt-4">
          <div className="flex justify-between text-xs text-[#64748B] tabular-nums">
            <span>Subtotal</span>
            <span className="font-mono">{peso(subtotal)}</span>
          </div>
          {discountAmount > 0 ? (
            <div className="flex justify-between text-xs font-semibold text-emerald-700 tabular-nums">
              <span>Discount</span>
              <span className="font-mono">-{peso(discountAmount)}</span>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between pt-1">
            <span className="text-sm font-bold text-[#0B1B3B]">Total</span>
            <span className="font-mono text-2xl font-bold tabular-nums text-[#0B1B3B]">
              {peso(total)}
            </span>
          </div>

          <button
            type="button"
            disabled={lines.length === 0}
            onClick={completeSale}
            className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#0057FF] px-4 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-45"
          >
            <span>Complete Order</span>
            <span>·</span>
            <span className="font-mono tabular-nums">{peso(total)}</span>
          </button>
        </div>
      </aside>

      {/* Drink Options Modal */}
      <Dialog open={pickingProduct !== null} onOpenChange={(o) => !o && setPickingProduct(null)}>
        <DialogContent className="max-w-sm border-[#E2E8F0] bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[#0B1B3B]">
              {pickingProduct?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#64748B]">
              Base {pickingProduct ? peso(pickingProduct.price) : ""} · Select customer specs
            </DialogDescription>
          </DialogHeader>
          {pickingProduct ? (
            <div className="space-y-4 py-1">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Temperature
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(["Hot", "Iced"] as const).map((t) => {
                    const allowed =
                      t === "Hot" ? pickingProduct.hotAvailable : pickingProduct.icedAvailable;
                    const active = pickTemp === t && allowed;
                    return (
                      <button
                        key={t}
                        type="button"
                        disabled={!allowed}
                        onClick={() => setPickTemp(t)}
                        className={`flex h-11 items-center justify-center gap-1.5 rounded-lg border text-sm font-semibold ${
                          !allowed
                            ? "cursor-not-allowed border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] line-through"
                            : active
                              ? "border-[#0057FF] bg-[#0057FF] text-white"
                              : "border-[#E2E8F0] bg-white text-[#0B1B3B]"
                        }`}
                      >
                        {t === "Hot" ? (
                          <Flame className="size-4" />
                        ) : (
                          <Snowflake className="size-4" />
                        )}
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                  Cup Size
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { label: "12oz Regular", add: 0 },
                      { label: "16oz Large", add: 20 },
                    ] as const
                  ).map((sz) => {
                    const active = pickSize === sz.label;
                    return (
                      <button
                        key={sz.label}
                        type="button"
                        onClick={() => setPickSize(sz.label)}
                        className={`flex h-12 flex-col items-center justify-center rounded-lg border text-xs font-bold ${
                          active
                            ? "border-[#0057FF] bg-[#0057FF]/8 text-[#0057FF]"
                            : "border-[#E2E8F0] bg-white text-[#0B1B3B]"
                        }`}
                      >
                        <span>{sz.label}</span>
                        <span className="font-mono text-[11px] font-medium">
                          {sz.add > 0 ? `+₱${sz.add}` : "Included"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {pickingProduct.sweetnessEnabled ? (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                    Sweetness
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(["100%", "75%", "50%"] as const).map((sw) => (
                      <button
                        key={sw}
                        type="button"
                        onClick={() => setPickSweet(sw)}
                        className={`h-10 rounded-lg border font-mono text-sm font-semibold ${
                          pickSweet === sw
                            ? "border-[#0057FF] bg-[#0057FF] text-white"
                            : "border-[#E2E8F0] bg-white text-[#0B1B3B]"
                        }`}
                      >
                        {sw}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">Sweetness option disabled for this drink.</p>
              )}
            </div>
          ) : null}
          <DialogFooter>
            <button
              type="button"
              onClick={confirmDrinkAdd}
              className="h-11 w-full rounded-lg bg-[#0057FF] text-sm font-bold text-white"
            >
              Add to Order ·{" "}
              {pickingProduct
                ? peso(pickingProduct.price + (pickSize === "16oz Large" ? 20 : 0))
                : ""}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Customer Digital Receipt Preview Dialog */}
      <Dialog open={receipt !== null} onOpenChange={(o) => !o && setReceipt(null)}>
        <DialogContent className="max-w-md border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
          <DialogHeader className="pb-1">
            <div className="flex items-center gap-2 text-[#0057FF]">
              <CheckCircle2 className="size-5" />
              <DialogTitle className="text-base font-bold text-[#0B1B3B]">
                Order Completed · Customer Receipt Ready
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-[#64748B]">
              Download, share, SMS, or print the digital receipt for your customer.
            </DialogDescription>
          </DialogHeader>
          {receipt ? (
            <CustomerReceiptCard
              compact
              receipt={orderToDigitalReceipt(receipt.order, {
                footerMessage: receiptFooterMessage,
                pickupPrepMins,
                customerPhone: receipt.customerPhone,
                cashReceived: receipt.cashGiven,
                changeDue: receipt.change,
              })}
            />
          ) : null}
          <DialogFooter className="pt-1">
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="h-11 w-full rounded-xl bg-[#0B1B3B] text-sm font-bold text-white hover:opacity-95"
            >
              Start Next Order
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. LIVE ORDER QUEUE & FULFILLMENT KANBAN BOARD                             */
/* -------------------------------------------------------------------------- */
const KANBAN_COLUMNS: Array<{
  stage: Exclude<PreviewOrderStage, "cancelled">;
  title: string;
  nextStage?: Exclude<PreviewOrderStage, "cancelled">;
  ctaLabel?: string;
  yellowCta?: boolean;
}> = [
  { stage: "pending", title: "Pending", nextStage: "preparing", ctaLabel: "Start Preparing" },
  {
    stage: "preparing",
    title: "Preparing",
    nextStage: "ready",
    ctaLabel: "Mark Ready",
    yellowCta: true,
  },
  {
    stage: "ready",
    title: "Ready for Pickup",
    nextStage: "completed",
    ctaLabel: "Complete",
    yellowCta: true,
  },
  { stage: "completed", title: "Completed" },
];

export function PreviewOrdersKanbanView({
  orders,
  receiptFooterMessage,
  pickupPrepMins,
  onMoveStage,
}: {
  orders: PreviewOrder[];
  receiptFooterMessage: string;
  pickupPrepMins: number;
  onMoveStage: (orderId: string, next: PreviewOrderStage) => void;
}) {
  const [sourceFilter, setSourceFilter] = useState<"all" | "Online" | "POS" | "cancelled">("all");
  const [receiptOrder, setReceiptOrder] = useState<PreviewOrder | null>(null);

  const filtered = orders.filter((o) => {
    if (sourceFilter === "cancelled") return o.stage === "cancelled";
    if (o.stage === "cancelled") return false;
    if (sourceFilter === "Online") return o.source === "Online";
    if (sourceFilter === "POS") return o.source === "POS";
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Clean Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: "all", label: "All Active" },
              { id: "Online", label: "Online Orders" },
              { id: "POS", label: "POS / Counter" },
              {
                id: "cancelled",
                label: `Cancelled (${orders.filter((o) => o.stage === "cancelled").length})`,
              },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setSourceFilter(f.id)}
              className={`h-10 rounded-lg border px-4 text-sm font-semibold whitespace-nowrap transition-colors ${
                sourceFilter === f.id
                  ? "border-[#0057FF] bg-[#0057FF] text-white"
                  : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:bg-[#F8FAFC]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <p className="text-xs font-medium text-[#64748B]">
          Click any action button to advance tickets live
        </p>
      </div>

      {sourceFilter === "cancelled" ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-white">
          <ul className="divide-y divide-[#E2E8F0]">
            {filtered.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-mono text-sm font-bold text-[#0B1B3B]">
                    #{order.number} · {order.customerFirstName}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {order.createdAtLabel} · {order.source} · {order.paidLabel}
                  </p>
                </div>
                <span className="font-mono text-sm font-bold text-[#64748B] line-through">
                  {peso(order.total)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {KANBAN_COLUMNS.map((col) => {
            const colOrders = filtered.filter((o) => o.stage === col.stage);
            return (
              <div key={col.stage} className="flex flex-col gap-3">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2.5">
                  <h3 className="text-sm font-bold text-[#0B1B3B]">{col.title}</h3>
                  <span className="font-mono text-xs font-bold tabular-nums text-[#64748B]">
                    {colOrders.length}
                  </span>
                </div>

                {colOrders.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-white/60 py-10 text-center text-xs text-[#64748B]">
                    No orders in {col.title.toLowerCase()}
                  </div>
                ) : (
                  colOrders.map((order) => (
                    <article
                      key={order.id}
                      className="flex flex-col gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-base font-bold tabular-nums text-[#0B1B3B]">
                          #{order.number}
                        </span>
                        <span className="text-xs font-medium text-[#64748B]">
                          {order.pickupTime} · {order.customerFirstName}
                        </span>
                      </div>

                      <p className="text-xs text-[#64748B]">
                        {order.source} ·{" "}
                        <strong className="font-semibold text-[#0B1B3B]">{order.paidLabel}</strong>
                      </p>

                      <ul className="space-y-1.5 border-y border-[#E2E8F0] py-2.5 text-sm">
                        {order.lines.map((line, i) => (
                          <li key={i}>
                            <p className="font-semibold text-[#0B1B3B]">
                              <span className="font-mono">{line.qty}×</span> {line.name}
                            </p>
                            {line.specs ? (
                              <p className="text-xs text-[#64748B]">{line.specs}</p>
                            ) : null}
                          </li>
                        ))}
                      </ul>

                      <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
                        <span>{order.createdAtLabel}</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(order)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[11px] font-semibold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                          >
                            <Receipt className="size-3" />
                            Receipt
                          </button>
                          <span className="font-mono text-sm font-bold tabular-nums text-[#0B1B3B]">
                            {peso(order.total)}
                          </span>
                        </div>
                      </div>

                      {col.nextStage && col.ctaLabel ? (
                        <button
                          type="button"
                          onClick={() => {
                            onMoveStage(order.id, col.nextStage!);
                            toast.success(`Order #${order.number} moved to ${col.nextStage}`);
                          }}
                          className={`flex h-11 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-bold transition-opacity hover:opacity-95 ${
                            col.yellowCta
                              ? "bg-[#FFD400] text-[#0B1B3B]"
                              : "bg-[#0057FF] text-white"
                          }`}
                        >
                          <span>{col.ctaLabel}</span>
                          <ArrowRight className="size-4" />
                        </button>
                      ) : null}
                    </article>
                  ))
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Order Customer Receipt Dialog */}
      <Dialog open={receiptOrder !== null} onOpenChange={(o) => !o && setReceiptOrder(null)}>
        <DialogContent className="max-w-md border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
          <DialogHeader className="pb-1">
            <DialogTitle className="text-base font-bold text-[#0B1B3B]">
              Customer Digital Receipt
            </DialogTitle>
            <DialogDescription className="text-xs text-[#64748B]">
              Send or print a copy of this order receipt for the customer.
            </DialogDescription>
          </DialogHeader>
          {receiptOrder ? (
            <CustomerReceiptCard
              compact
              receipt={orderToDigitalReceipt(receiptOrder, {
                footerMessage: receiptFooterMessage,
                pickupPrepMins,
              })}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SALES & REPORTS LEDGER VIEW                                                */
/* -------------------------------------------------------------------------- */
export function PreviewSalesView({
  orders,
  receiptFooterMessage,
  pickupPrepMins,
}: {
  orders: PreviewOrder[];
  receiptFooterMessage: string;
  pickupPrepMins: number;
}) {
  const [search, setSearch] = useState("");
  const [paymentFilter, setPaymentFilter] = useState<"All" | PreviewPayment>("All");
  const [receiptOrder, setReceiptOrder] = useState<PreviewOrder | null>(null);

  const filtered = orders.filter((o) => {
    if (paymentFilter !== "All" && o.payment !== paymentFilter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      String(o.number).includes(q) ||
      o.customerFirstName.toLowerCase().includes(q) ||
      o.lines.some((l) => l.name.toLowerCase().includes(q))
    );
  });

  const activeTotal = filtered
    .filter((o) => o.stage !== "cancelled")
    .reduce((s, o) => s + o.total, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["All", "GCash", "Cash", "Card"] as const).map((pm) => (
            <button
              key={pm}
              type="button"
              onClick={() => setPaymentFilter(pm)}
              className={`h-10 rounded-lg border px-4 text-sm font-semibold whitespace-nowrap ${
                paymentFilter === pm
                  ? "border-[#0057FF] bg-[#0057FF] text-white"
                  : "border-[#E2E8F0] bg-white text-[#0B1B3B]"
              }`}
            >
              {pm}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order # or item…"
              className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-white pl-9 pr-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => toast.success("Sample CSV report downloaded")}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#0B1B3B] hover:bg-[#F8FAFC]"
          >
            <Download className="size-4 text-[#0057FF]" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3.5 text-sm">
          <span className="font-bold text-[#0B1B3B]">Transactions ({filtered.length})</span>
          <span className="font-mono font-bold tabular-nums text-[#0057FF]">
            Net {peso(activeTotal)}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wider text-[#64748B]">
              <tr>
                <th className="px-5 py-3">Order #</th>
                <th className="px-4 py-3">Date · Payment</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3 text-right">Total</th>
                <th className="px-5 py-3 text-right">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {filtered.map((o) => (
                <tr key={o.id} className="hover:bg-[#F8FAFC]">
                  <td className="whitespace-nowrap px-5 py-3.5 font-mono font-bold text-[#0B1B3B]">
                    #{o.number}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-xs text-[#64748B]">
                    {o.createdAtLabel} ·{" "}
                    <span className="font-semibold text-[#0B1B3B]">{o.paidLabel}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3.5 text-[#0B1B3B]">
                    {o.customerFirstName} ·{" "}
                    <span className="text-xs text-[#64748B]">{o.source}</span>
                  </td>
                  <td className="px-4 py-3.5 text-[#0B1B3B]">
                    {o.lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}
                  </td>
                  <td
                    className={`whitespace-nowrap px-4 py-3.5 text-right font-mono font-bold tabular-nums ${
                      o.stage === "cancelled" ? "text-[#94A3B8] line-through" : "text-[#0B1B3B]"
                    }`}
                  >
                    {peso(o.total)}
                  </td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => setReceiptOrder(o)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                    >
                      <Receipt className="size-3.5" />
                      Receipt
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sales Receipt Dialog */}
      <Dialog open={receiptOrder !== null} onOpenChange={(o) => !o && setReceiptOrder(null)}>
        <DialogContent className="max-w-md border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
          <DialogHeader className="pb-1">
            <DialogTitle className="text-base font-bold text-[#0B1B3B]">
              Customer Digital Receipt
            </DialogTitle>
            <DialogDescription className="text-xs text-[#64748B]">
              Download, copy, or print the receipt for Order #{receiptOrder?.number}.
            </DialogDescription>
          </DialogHeader>
          {receiptOrder ? (
            <CustomerReceiptCard
              compact
              receipt={orderToDigitalReceipt(receiptOrder, {
                footerMessage: receiptFooterMessage,
                pickupPrepMins,
              })}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
