import {
  Activity,
  Globe,
  Laptop,
  MapPin,
  Monitor,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Tablet,
  Trash2,
  TrendingUp,
  Users,
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  money,
  summarizeWebAnalytics,
  type StoredWebAnalytics,
  type WebAnalyticsPeriod,
  type WebAnalyticsTrendPoint,
} from "@/lib/shop";

const PERIODS: Array<{ id: WebAnalyticsPeriod; label: string }> = [
  { id: "today", label: "Today" },
  { id: "7d", label: "7 Days" },
  { id: "30d", label: "30 Days" },
  { id: "all", label: "All Time" },
];

const CHART_HEIGHT = 216;
const CHART_PAD_TOP = 20;
const CHART_PLOT_BOTTOM = 186;
const CHART_PLOT_HEIGHT = CHART_PLOT_BOTTOM - CHART_PAD_TOP;
const CHART_LABEL_Y = 207;

function formatShortTimestamp(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const d = new Date(ts);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function TrafficTrendChart({
  points,
  metric,
}: {
  points: WebAnalyticsTrendPoint[];
  metric: "visits" | "orders";
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const gradientId = useId();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.round(el.getBoundingClientRect().width);
      if (next > 0) {
        setMeasuredWidth((prev) => (prev === next ? prev : next));
      }
    };

    updateWidth();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateWidth);
      return () => window.removeEventListener("resize", updateWidth);
    }

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const width = measuredWidth > 0 ? measuredWidth : 560;
  const maxLabelLen = Math.max(0, ...points.map((p) => p.label.length));
  const padX = maxLabelLen > 4 ? 24 : 16;
  const plotWidth = Math.max(1, width - padX * 2);

  const values = points.map((p) => (metric === "visits" ? p.visits : p.orders));
  const maxValue = Math.max(0, ...values);
  const scaleMax = maxValue > 0 ? maxValue : 1;
  const strokeColor = metric === "visits" ? "#0057FF" : "#059669";

  const plotPoints = points.map((point, index) => {
    const value = metric === "visits" ? point.visits : point.orders;
    const x = points.length <= 1 ? width / 2 : padX + (index / (points.length - 1)) * plotWidth;
    const y =
      maxValue > 0 ? CHART_PLOT_BOTTOM - (value / scaleMax) * CHART_PLOT_HEIGHT : CHART_PLOT_BOTTOM;
    return { ...point, value, index, x, y };
  });

  const linePath = plotPoints
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
    .join(" ");

  const firstPoint = plotPoints[0];
  const lastPoint = plotPoints[plotPoints.length - 1];
  const areaPath =
    firstPoint && lastPoint
      ? `${linePath} L ${lastPoint.x.toFixed(2)} ${CHART_PLOT_BOTTOM} L ${firstPoint.x.toFixed(2)} ${CHART_PLOT_BOTTOM} Z`
      : "";

  const minLabelSpacing = maxLabelLen > 4 ? 54 : 36;
  const labelStep =
    plotPoints.length > 1
      ? Math.max(1, Math.ceil((minLabelSpacing * (plotPoints.length - 1)) / plotWidth))
      : 1;

  const gridLines = [0, 1 / 3, 2 / 3, 1].map((ratio) => ({
    y: Math.round(CHART_PAD_TOP + CHART_PLOT_HEIGHT * ratio) + 0.5,
    isBaseline: ratio === 1,
  }));

  const activePoint =
    activeLabel !== null ? (plotPoints.find((pt) => pt.label === activeLabel) ?? null) : null;

  return (
    <div
      ref={containerRef}
      className="relative w-full select-none"
      onMouseLeave={() => setActiveLabel(null)}
    >
      {activePoint ? (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg bg-[#0B1B3B] px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white shadow-sm tabular-nums"
          style={{
            left: `${Math.min(Math.max(activePoint.x, 60), Math.max(60, width - 60))}px`,
          }}
        >
          <span className="text-white/75">{activePoint.label}</span>
          <span className="mx-1.5 text-white/40">·</span>
          <span className="font-mono text-[#FFD400]">
            {activePoint.visits} {activePoint.visits === 1 ? "visit" : "visits"}
          </span>
          <span className="mx-1.5 text-white/40">·</span>
          <span className="font-mono text-emerald-300">
            {activePoint.orders} {activePoint.orders === 1 ? "order" : "orders"}
          </span>
        </div>
      ) : null}

      <svg
        viewBox={`0 0 ${width} ${CHART_HEIGHT}`}
        width={measuredWidth > 0 ? width : "100%"}
        height={CHART_HEIGHT}
        className="block w-full overflow-visible"
        role="img"
        aria-label={metric === "visits" ? "Website visits trend" : "Online orders trend"}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.2" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {gridLines.map((line) => (
          <line
            key={line.y}
            x1={padX}
            y1={line.y}
            x2={width - padX}
            y2={line.y}
            stroke="#E2E8F0"
            strokeWidth={1}
            strokeDasharray={line.isBaseline ? undefined : "3 3"}
          />
        ))}

        {areaPath ? <path d={areaPath} fill={`url(#${gradientId})`} /> : null}

        {linePath ? (
          <path
            d={linePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {plotPoints.map((pt) => {
          const isHovered = activeLabel === pt.label;
          return (
            <g
              key={pt.label}
              className="cursor-pointer"
              onMouseEnter={() => setActiveLabel(pt.label)}
              onClick={() => setActiveLabel((cur) => (cur === pt.label ? null : pt.label))}
            >
              {isHovered ? (
                <circle cx={pt.x} cy={pt.y} r={9.5} fill={strokeColor} fillOpacity={0.16} />
              ) : null}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isHovered ? 5 : 4}
                fill="#FFFFFF"
                stroke={strokeColor}
                strokeWidth={2.5}
              />
              <circle cx={pt.x} cy={pt.y} r={15} fill="transparent">
                <title>
                  {pt.label}: {pt.visits} visits, {pt.orders} orders
                </title>
              </circle>
            </g>
          );
        })}

        {plotPoints.map((pt) => {
          const lastIdx = plotPoints.length - 1;
          const isLast = pt.index === lastIdx;
          const tooCloseToLast = !isLast && labelStep > 1 && lastIdx - pt.index < labelStep;
          const shouldShow =
            labelStep === 1 || isLast || (pt.index % labelStep === 0 && !tooCloseToLast);
          if (!shouldShow) return null;
          return (
            <text
              key={`lbl-${pt.label}`}
              x={pt.x}
              y={CHART_LABEL_Y}
              textAnchor="middle"
              fill={activeLabel === pt.label ? "#0B1B3B" : "#64748B"}
              fontSize="11"
              fontWeight={activeLabel === pt.label ? "600" : "500"}
              className="tabular-nums"
            >
              {pt.label}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

export function WebAnalyticsTab({
  analytics,
  currency,
  loading,
  refreshing,
  clearing,
  onRefresh,
  onClear,
}: {
  analytics: StoredWebAnalytics;
  currency: string;
  loading: boolean;
  refreshing: boolean;
  clearing: boolean;
  onRefresh: () => void;
  onClear: () => void;
}) {
  const [period, setPeriod] = useState<WebAnalyticsPeriod>("7d");
  const [chartMetric, setChartMetric] = useState<"visits" | "orders">("visits");
  const [activityTab, setActivityTab] = useState<"orders" | "visits">("orders");
  const [confirmClear, setConfirmClear] = useState(false);

  const summary = useMemo(() => summarizeWebAnalytics(analytics, period), [analytics, period]);

  const maxLocActivity = useMemo(
    () => Math.max(1, ...summary.locations.map((l) => Math.max(l.orders * 4, l.visits))),
    [summary.locations],
  );

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-xl border border-[#E2E8F0] bg-white"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-xl border border-[#E2E8F0] bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Period Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-display text-xl font-extrabold tracking-tight text-[#0B1B3B]">
            Web Analytics
          </h2>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Live storefront visits, customer order locations, traffic channels, and device split.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  period === p.id
                    ? "bg-[#0057FF] text-white"
                    : "text-[#64748B] hover:text-[#0B1B3B]"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={refreshing}
            className="h-8 rounded-lg border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#0B1B3B]"
          >
            <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          {confirmClear ? (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="destructive"
                disabled={clearing}
                onClick={() => {
                  onClear();
                  setConfirmClear(false);
                }}
                className="h-8 rounded-lg px-2.5 text-xs font-semibold"
              >
                Confirm Reset
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setConfirmClear(false)}
                className="h-8 rounded-lg px-2.5 text-xs"
              >
                Cancel
              </Button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={
                clearing || (analytics.visits.length === 0 && analytics.orderOrigins.length === 0)
              }
              onClick={() => setConfirmClear(true)}
              className="h-8 rounded-lg border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#64748B] hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
              Reset
            </Button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Website Visits</span>
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0057FF]">
              <Globe className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#0B1B3B]">
            {summary.totalVisits.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {summary.uniqueVisitors.toLocaleString()} unique · {summary.returningVisitorRate}%
            returning
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Online Orders</span>
            <span className="flex size-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <ShoppingBag className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#0B1B3B]">
            {summary.onlineOrders.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {summary.conversionRate}% conversion · {money(summary.onlineRevenue, currency)}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Top Order Location</span>
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#FEF9C3] text-[#0B1B3B]">
              <MapPin className="size-4" />
            </span>
          </div>
          <p className="mt-2 truncate text-lg font-bold text-[#0B1B3B]">
            {summary.topOrderLocation ? summary.topOrderLocation.label : "No location data yet"}
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            {summary.topOrderLocation
              ? `${summary.topOrderLocation.orders} ${summary.topOrderLocation.orders === 1 ? "order" : "orders"} · ${summary.topOrderLocation.visits} visits`
              : "Visits & orders will appear here"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#64748B]">Mobile Share</span>
            <span className="flex size-8 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#0057FF]">
              <Smartphone className="size-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#0B1B3B]">
            {summary.mobileShare}%
          </p>
          <p className="mt-1 text-xs text-[#64748B] tabular-nums">
            Desktop {summary.devices.find((d) => d.device === "desktop")?.share ?? 0}% · Tablet{" "}
            {summary.devices.find((d) => d.device === "tablet")?.share ?? 0}%
          </p>
        </div>
      </div>

      {/* Visits & Online Orders Trend Chart */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0B1B3B]">
              <TrendingUp className="size-4 text-[#0057FF]" />
              Traffic & Order Trend
            </h3>
            <p className="text-xs text-[#64748B]">
              Hover or tap any point to compare website visits and online orders.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setChartMetric("visits")}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                chartMetric === "visits"
                  ? "bg-[#0057FF] text-white"
                  : "text-[#64748B] hover:text-[#0B1B3B]"
              }`}
            >
              Visits
            </button>
            <button
              type="button"
              onClick={() => setChartMetric("orders")}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                chartMetric === "orders"
                  ? "bg-emerald-600 text-white"
                  : "text-[#64748B] hover:text-[#0B1B3B]"
              }`}
            >
              Online Orders
            </button>
          </div>
        </div>
        <TrafficTrendChart points={summary.trend} metric={chartMetric} />
      </div>

      {/* Order Locations + Sources & Devices */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Where Orders & Visits Come From */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0B1B3B]">
                <MapPin className="size-4 text-[#0057FF]" />
                Where Orders & Visits Come From
              </h3>
              <p className="text-xs text-[#64748B]">
                Grouped by city/region detected from incoming storefront requests.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-[#64748B] tabular-nums">
              {summary.locations.length} {summary.locations.length === 1 ? "area" : "areas"}
            </span>
          </div>

          {summary.locations.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-8 text-center">
              <MapPin className="mx-auto size-6 text-[#94A3B8]" />
              <p className="mt-2 text-sm font-semibold text-[#0B1B3B]">No location activity yet</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Open your storefront or place an online test order to see customer locations here.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {summary.locations.slice(0, 10).map((loc) => {
                const weight = Math.max(loc.orders * 4, loc.visits);
                const pct = Math.max(6, Math.round((weight / maxLocActivity) * 100));
                return (
                  <div
                    key={loc.label}
                    className="rounded-lg border border-[#F1F5F9] bg-[#F8FAFC]/60 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-bold text-[#0B1B3B]">
                          {loc.label}
                        </span>
                        {loc.locationSource === "timezone" ? (
                          <span className="rounded bg-[#EFF6FF] px-1.5 py-0.5 text-[10px] font-semibold text-[#0057FF]">
                            Est. area
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
                        <span className="font-bold text-emerald-700">
                          {loc.orders} {loc.orders === 1 ? "order" : "orders"}
                        </span>
                        <span className="text-[#64748B]">
                          {loc.visits} {loc.visits === 1 ? "visit" : "visits"}
                        </span>
                        {loc.revenue > 0 ? (
                          <span className="font-bold text-[#0B1B3B]">
                            {money(loc.revenue, currency)}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div
                        className="h-full rounded-full bg-[#0057FF] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Traffic Sources & Device Breakdown */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0B1B3B]">
              <Users className="size-4 text-[#0057FF]" />
              Traffic Sources
            </h3>
            <p className="mt-0.5 text-xs text-[#64748B]">
              Where visitors found your website (links, social media, QR, or direct).
            </p>

            {summary.sources.length === 0 ? (
              <p className="mt-4 text-xs text-[#64748B]">No referral traffic recorded yet.</p>
            ) : (
              <div className="mt-4 space-y-2.5">
                {summary.sources.slice(0, 8).map((src) => (
                  <div key={src.source} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="truncate font-semibold text-[#0B1B3B]">{src.source}</span>
                      <span className="font-mono text-[#64748B] tabular-nums">
                        {src.visits} visits · {src.orders} orders ({src.share}%)
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
                      <div
                        className="h-full rounded-full bg-[#0057FF]"
                        style={{ width: `${Math.max(4, src.share)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
            <h3 className="font-display flex items-center gap-2 text-sm font-bold text-[#0B1B3B]">
              <Monitor className="size-4 text-[#0057FF]" />
              Devices & Browsers
            </h3>
            <div className="mt-4 grid grid-cols-3 gap-2">
              {summary.devices.map((d) => {
                const Icon =
                  d.device === "mobile" ? Smartphone : d.device === "tablet" ? Tablet : Laptop;
                return (
                  <div
                    key={d.device}
                    className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 text-center"
                  >
                    <Icon className="mx-auto size-4 text-[#0057FF]" />
                    <p className="mt-1 text-xs font-bold text-[#0B1B3B]">{d.label}</p>
                    <p className="font-mono text-sm font-extrabold text-[#0057FF] tabular-nums">
                      {d.share}%
                    </p>
                    <p className="font-mono text-[10px] text-[#64748B] tabular-nums">
                      {d.visits}v · {d.orders}o
                    </p>
                  </div>
                );
              })}
            </div>

            {summary.browsers.length > 0 ? (
              <div className="mt-4 border-t border-[#F1F5F9] pt-3">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  Top Browsers
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {summary.browsers.map((b) => (
                    <span
                      key={b.browser}
                      className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-xs font-medium text-[#0B1B3B] tabular-nums"
                    >
                      {b.browser} <span className="font-mono text-[#64748B]">{b.share}%</span>
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Live Activity Log: Order Origins & Website Visits */}
      <div className="rounded-xl border border-[#E2E8F0] bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="size-4 text-[#0057FF]" />
            <h3 className="font-display text-sm font-bold text-[#0B1B3B]">Recent Activity</h3>
          </div>
          <div className="inline-flex rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setActivityTab("orders")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                activityTab === "orders"
                  ? "bg-[#0057FF] text-white"
                  : "text-[#64748B] hover:text-[#0B1B3B]"
              }`}
            >
              Order Locations ({summary.recentOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setActivityTab("visits")}
              className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                activityTab === "visits"
                  ? "bg-[#0057FF] text-white"
                  : "text-[#64748B] hover:text-[#0B1B3B]"
              }`}
            >
              Website Visits ({summary.recentVisits.length})
            </button>
          </div>
        </div>

        {activityTab === "orders" ? (
          summary.recentOrders.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#64748B]">
              No online orders tracked in this time range yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                    <th className="pb-2 pr-3">Order</th>
                    <th className="pb-2 pr-3">Location</th>
                    <th className="pb-2 pr-3">Source</th>
                    <th className="pb-2 pr-3">Device</th>
                    <th className="pb-2 pr-3 text-right">Amount</th>
                    <th className="pb-2 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {summary.recentOrders.map((order) => (
                    <tr key={order.orderId} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 pr-3 font-mono font-bold text-[#0B1B3B]">
                        #{order.orderNumber}
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-[#0B1B3B]">
                        {order.locationLabel}
                      </td>
                      <td className="py-2.5 pr-3 text-[#64748B]">{order.source}</td>
                      <td className="py-2.5 pr-3 capitalize text-[#64748B]">
                        {order.device} · {order.browser}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono font-bold text-[#0B1B3B] tabular-nums">
                        {money(order.total, currency)}
                      </td>
                      <td className="py-2.5 text-right font-mono text-[#64748B] tabular-nums">
                        {formatShortTimestamp(order.at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : summary.recentVisits.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#64748B]">
            No website visits recorded in this time range yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-wide text-[#64748B]">
                  <th className="pb-2 pr-3">Location</th>
                  <th className="pb-2 pr-3">Source</th>
                  <th className="pb-2 pr-3">Device</th>
                  <th className="pb-2 pr-3">Page</th>
                  <th className="pb-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {summary.recentVisits.map((visit) => (
                  <tr key={visit.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-2.5 pr-3 font-medium text-[#0B1B3B]">
                      {visit.locationLabel}
                    </td>
                    <td className="py-2.5 pr-3 text-[#64748B]">{visit.source}</td>
                    <td className="py-2.5 pr-3 capitalize text-[#64748B]">
                      {visit.device} · {visit.browser}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[#64748B]">{visit.path}</td>
                    <td className="py-2.5 text-right font-mono text-[#64748B] tabular-nums">
                      {formatShortTimestamp(visit.at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
