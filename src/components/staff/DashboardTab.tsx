import { AlertTriangle } from "lucide-react";
import { useState } from "react";

import { SalesTrendChart } from "@/components/staff/SalesTrendChart";

import {
  activeSales,
  isLow,
  itemCost,
  money,
  parseStockSpendDateMs,
  resolvePaymentMethods,
  salePaymentLabel,
  startOfDay,
  stockRestockSummary,
  type CafeSnapshot,
  type Sale,
} from "@/lib/shop";

type RangeKey = "today" | "yesterday" | "week" | "month" | "all";

const DAY_MS = 86_400_000;

const RANGES: Array<{ id: RangeKey; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "This Week" },
  { id: "month", label: "This Month" },
  { id: "all", label: "All Time" },
];

function filterByRange(sales: Sale[], range: RangeKey, now: number): Sale[] {
  const todayStart = startOfDay(now);
  if (range === "today") {
    return sales.filter((s) => Date.parse(s.at) >= todayStart);
  }
  if (range === "yesterday") {
    const yStart = todayStart - DAY_MS;
    return sales.filter((s) => {
      const ts = Date.parse(s.at);
      return ts >= yStart && ts < todayStart;
    });
  }
  if (range === "week") {
    return sales.filter((s) => Date.parse(s.at) >= todayStart - 6 * DAY_MS);
  }
  if (range === "month") {
    const d = new Date(now);
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
    return sales.filter((s) => Date.parse(s.at) >= monthStart);
  }
  return sales;
}

function buildTrendBuckets(
  sales: Sale[],
  range: RangeKey,
  now: number,
): Array<{ label: string; value: number }> {
  const todayStart = startOfDay(now);
  if (range === "today" || range === "yesterday") {
    const base = range === "today" ? todayStart : todayStart - DAY_MS;
    const hours = [7, 9, 11, 13, 15, 17, 19, 21];
    return hours.map((hr, i) => {
      const nextHr = hours[i + 1] ?? 24;
      const from = base + hr * 3_600_000;
      const to = base + nextHr * 3_600_000;
      const val = sales
        .filter((s) => {
          const t = Date.parse(s.at);
          return t >= from && t < to;
        })
        .reduce((sum, s) => sum + s.total, 0);
      const label = hr === 12 ? "12p" : hr > 12 ? `${hr - 12}p` : `${hr}a`;
      return { label, value: val };
    });
  }

  const days = range === "week" ? 7 : 10;
  return Array.from({ length: days }, (_, idx) => {
    const dayStart = todayStart - (days - 1 - idx) * DAY_MS;
    const dayEnd = dayStart + DAY_MS;
    const val = sales
      .filter((s) => {
        const t = Date.parse(s.at);
        return t >= dayStart && t < dayEnd;
      })
      .reduce((sum, s) => sum + s.total, 0);
    const d = new Date(dayStart);
    const label =
      range === "week"
        ? d.toLocaleDateString(undefined, { weekday: "short" })
        : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    return { label, value: val };
  });
}

export function DashboardTab({
  cafe,
  onNavigate,
}: {
  cafe: CafeSnapshot;
  onNavigate: (tab: "inventory" | "orders" | "till" | "costs" | "sales") => void;
}) {
  const [range, setRange] = useState<RangeKey>("today");
  const now = Date.now();
  const currency = cafe.settings.currency;

  const scopedAll = filterByRange(cafe.sales, range, now);
  const validSales = activeSales(scopedAll);
  const totalSales = validSales.reduce((sum, s) => sum + s.total, 0);
  const totalOrders = validSales.length;
  const avgOrderValue = totalOrders > 0 ? totalSales / totalOrders : 0;

  // Estimate COGS from linked menu recipes
  const itemCostMap = new Map<string, number>();
  for (const item of cafe.items) {
    itemCostMap.set(item.id, itemCost(item, cafe.ingredients));
  }
  const estCogs = validSales.reduce(
    (sum, s) =>
      sum +
      s.lines.reduce((lineSum, line) => {
        const unit = itemCostMap.get(line.itemId) ?? line.price * cafe.settings.targetFoodCost;
        return lineSum + unit * line.qty;
      }, 0),
    0,
  );
  const grossProfit = Math.max(0, totalSales - estCogs);
  const marginPct = totalSales > 0 ? Math.round((grossProfit / totalSales) * 100) : 0;

  // Logged stock spend & current stock value on hand for Sales vs. Stock Spend
  const todayStart = startOfDay(now);
  const allSpendEntries = cafe.settings.homeContent?.stockSpendEntries ?? [];
  const loggedStockSpend = allSpendEntries
    .filter((entry) => {
      const ts = parseStockSpendDateMs(entry.date);
      if (ts === null) return false;
      if (range === "today") return ts >= todayStart;
      if (range === "yesterday") return ts >= todayStart - DAY_MS && ts < todayStart;
      if (range === "week") return ts >= todayStart - 6 * DAY_MS;
      if (range === "month") {
        const d = new Date(now);
        const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
        return ts >= monthStart;
      }
      return true;
    })
    .reduce((sum, entry) => sum + entry.amount, 0);
  const stockSummary = stockRestockSummary(cafe.ingredients);
  const inventoryValue = stockSummary.stockValueOnHand;
  const fullRestockCost = stockSummary.fullRestockCost;
  const reorderCost = stockSummary.reorderCost;
  const targetExpense = loggedStockSpend > 0 ? loggedStockSpend : fullRestockCost;
  const targetLabel = loggedStockSpend > 0 ? "Logged Stock Spend" : "Full Restock Price";
  const netVsTarget = totalSales - targetExpense;
  const coveragePct = targetExpense > 0 ? Math.round((totalSales / targetExpense) * 100) : 0;
  const comparisonPeak = Math.max(
    1,
    totalSales,
    loggedStockSpend,
    estCogs,
    inventoryValue,
    fullRestockCost,
  );

  // Trend chart buckets
  const buckets = buildTrendBuckets(validSales, range, now);

  // Best-selling products
  const productTotals = new Map<string, { name: string; units: number; revenue: number }>();
  for (const sale of validSales) {
    for (const line of sale.lines) {
      const cur = productTotals.get(line.name) ?? { name: line.name, units: 0, revenue: 0 };
      cur.units += line.qty;
      cur.revenue += line.qty * line.price;
      productTotals.set(line.name, cur);
    }
  }
  const bestSellers = Array.from(productTotals.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  // Payment breakdown (supports all configured digital banks, e-wallets, cash, card)
  const configuredMethods = resolvePaymentMethods(cafe.settings);
  const paymentTotals = new Map<string, number>();
  for (const sale of validSales) {
    const label = salePaymentLabel(sale);
    paymentTotals.set(label, (paymentTotals.get(label) ?? 0) + sale.total);
  }
  const paymentSplit: Array<{ label: string; amount: number; share: number; color: string }> = [];
  const seenPaymentKeys = new Set<string>();
  for (const m of configuredMethods) {
    const amount = paymentTotals.get(m.name) ?? 0;
    if (!m.enabledOnline && !m.enabledPos && amount <= 0) continue;
    seenPaymentKeys.add(m.name.toLowerCase());
    const share = totalSales > 0 ? Math.round((amount / totalSales) * 100) : 0;
    paymentSplit.push({
      label: m.name,
      amount,
      share,
      color:
        m.accentColor ||
        (m.kind === "cash" ? "#FFD400" : m.kind === "card" ? "#0B1B3B" : "#0057FF"),
    });
  }
  for (const [label, amount] of paymentTotals.entries()) {
    if (seenPaymentKeys.has(label.toLowerCase())) continue;
    seenPaymentKeys.add(label.toLowerCase());
    const share = totalSales > 0 ? Math.round((amount / totalSales) * 100) : 0;
    paymentSplit.push({ label, amount, share, color: "#0057FF" });
  }

  const lowStock = cafe.ingredients.filter((i) => isLow(i));
  const activeRangeLabel = RANGES.find((r) => r.id === range)?.label ?? "Today";

  return (
    <div className="space-y-6">
      {/* Segmented Date Filter */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white p-1.5">
        {RANGES.map((r) => {
          const active = range === r.id;
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => setRange(r.id)}
              className={`h-10 flex-1 rounded-lg px-3 text-sm font-semibold whitespace-nowrap transition-colors ${
                active
                  ? "bg-[#0057FF] text-white"
                  : "text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0B1B3B]"
              }`}
            >
              {r.label}
            </button>
          );
        })}
      </div>

      {/* 4-Column KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          {
            label: "Total Sales",
            value: money(totalSales, currency),
            meta: `${activeRangeLabel} · Online & Counter`,
          },
          {
            label: "Total Orders",
            value: totalOrders.toLocaleString("en-PH"),
            meta: `${cafe.items.length} menu items live`,
          },
          {
            label: "Average Order Value",
            value: money(avgOrderValue, currency),
            meta: "Completed & active tickets",
          },
          {
            label: "Est. Gross Profit",
            value: money(grossProfit, currency),
            meta: `${marginPct}% margin · after recipe COGS`,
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
        <div className="space-y-6">
          {/* Sales Trend Area Chart */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#0B1B3B]">Sales Trend</h2>
                <p className="text-xs text-[#64748B]">
                  {activeRangeLabel} · Gross sales velocity across counter &amp; online pickup
                </p>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-[#0057FF]">
                Peak {money(Math.max(0, ...buckets.map((b) => b.value)), currency)}
              </span>
            </div>

            <div className="mt-5">
              <SalesTrendChart points={buckets} formatValue={(value) => money(value, currency)} />
            </div>
          </section>

          {/* Sales vs. Stock Spend */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-[#0B1B3B]">Sales vs. Stock Spend</h2>
                  {targetExpense > 0 ? (
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-bold tabular-nums ${
                        netVsTarget >= 0
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      {netVsTarget >= 0
                        ? `Net: +${money(netVsTarget, currency)}`
                        : `Net: -${money(Math.abs(netVsTarget), currency)}`}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-[#64748B]">
                  {activeRangeLabel} · Current sales vs. total stocks, restock prices &amp; expenses
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate("sales")}
                  className="text-xs font-semibold text-[#0057FF] hover:underline"
                >
                  Log purchases
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate("costs")}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#0B1B3B] hover:underline"
                >
                  Adjust prices
                </button>
              </div>
            </div>

            {targetExpense > 0 ? (
              <div className="mt-4 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-semibold ${
                      netVsTarget >= 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {netVsTarget >= 0
                      ? `Expenses hit (${coveragePct}% of ${targetLabel})`
                      : `${coveragePct}% of ${targetLabel} covered · ${money(Math.abs(netVsTarget), currency)} left`}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-[#0B1B3B]">
                    {money(totalSales, currency)} / {money(targetExpense, currency)}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E2E8F0]">
                  <div
                    className={`h-full rounded-full ${
                      netVsTarget >= 0 ? "bg-emerald-600" : "bg-amber-500"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(4, coveragePct))}%` }}
                  />
                </div>
              </div>
            ) : null}

            <div className="mt-5 space-y-4">
              {[
                {
                  label: "Current Sales",
                  value: totalSales,
                  pct: Math.round((totalSales / comparisonPeak) * 100),
                  color: "bg-[#0057FF]",
                },
                {
                  label: "Logged Stock Spend",
                  value: loggedStockSpend,
                  pct: Math.round((loggedStockSpend / comparisonPeak) * 100),
                  color: "bg-amber-500",
                },
                {
                  label: `Full Restock Price (${stockSummary.ingredientCount} items)`,
                  value: fullRestockCost,
                  pct: Math.round((fullRestockCost / comparisonPeak) * 100),
                  color: "bg-rose-500",
                },
                {
                  label: "Current Stock Value on Hand",
                  value: inventoryValue,
                  pct: Math.round((inventoryValue / comparisonPeak) * 100),
                  color: "bg-emerald-600",
                },
                {
                  label: "Est. Recipe Stock Used (COGS)",
                  value: estCogs,
                  pct: Math.round((estCogs / comparisonPeak) * 100),
                  color: "bg-[#0B1B3B]",
                },
              ].map((row) => (
                <div key={row.label} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-sm">
                    <span className="font-medium text-[#0B1B3B]">{row.label}</span>
                    <span className="font-mono font-bold tabular-nums text-[#0B1B3B]">
                      {money(row.value, currency)}
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${row.value > 0 ? Math.max(4, row.pct) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[#E2E8F0] pt-4 sm:grid-cols-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Low/Out Reorder
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-amber-700">
                  {money(reorderCost, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Net vs. {loggedStockSpend > 0 ? "Logged" : "Restock"}
                </p>
                <p
                  className={`mt-1 font-mono text-lg font-bold tabular-nums ${
                    netVsTarget >= 0 ? "text-emerald-700" : "text-rose-600"
                  }`}
                >
                  {money(netVsTarget, currency)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Est. Profit After COGS
                </p>
                <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#0B1B3B]">
                  {money(grossProfit, currency)}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* Right Column */}
        <div className="space-y-6">
          {/* Best-Selling Products */}
          <section className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1B3B]">Best-Selling Products</h2>
              <span className="text-xs text-[#64748B]">Units · Revenue</span>
            </div>
            {bestSellers.length === 0 ? (
              <p className="mt-4 text-sm text-[#64748B]">
                No completed orders in this date range yet.
              </p>
            ) : (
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
                      <strong className="text-[#0B1B3B]">{item.units}</strong> ·{" "}
                      {money(item.revenue, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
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
                      {money(pm.amount, currency)}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#F1F5F9]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${pm.amount > 0 ? Math.max(4, pm.share) : 0}%`,
                        backgroundColor: pm.color,
                      }}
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
                {lowStock.slice(0, 6).map((item) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-[#0B1B3B]">{item.name}</p>
                      <p className="text-xs text-[#64748B]">
                        Low alert at {item.lowAt} {item.unit}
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
