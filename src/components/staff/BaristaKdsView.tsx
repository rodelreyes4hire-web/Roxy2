import {
  ArrowLeft,
  Banknote,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Coffee,
  Maximize2,
  Minimize2,
  Monitor,
  Play,
  Volume2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  isDigitalTransferOrder,
  isExcludedStatus,
  salePaymentLabel,
  type CafeSnapshot,
  type OrderStatus,
  type Sale,
} from "@/lib/shop";

const KDS_PREFS_KEY = "roxpresso_kds_prefs_v1";

interface KdsPrefs {
  soundEnabled: boolean;
  warnMinutes: number;
  urgentMinutes: number;
}

const DEFAULT_KDS_PREFS: KdsPrefs = {
  soundEnabled: true,
  warnMinutes: 3,
  urgentMinutes: 6,
};

const TARGET_PRESETS: Array<{ label: string; warn: number; urgent: number }> = [
  { label: "Fast (2m / 4m)", warn: 2, urgent: 4 },
  { label: "Standard (3m / 6m)", warn: 3, urgent: 6 },
  { label: "Relaxed (5m / 10m)", warn: 5, urgent: 10 },
];

function readKdsPrefs(): KdsPrefs {
  if (typeof window === "undefined") return DEFAULT_KDS_PREFS;
  try {
    const raw = window.localStorage.getItem(KDS_PREFS_KEY);
    if (!raw) return DEFAULT_KDS_PREFS;
    const parsed = JSON.parse(raw) as Partial<KdsPrefs> | null;
    if (!parsed) return DEFAULT_KDS_PREFS;
    return {
      soundEnabled: parsed.soundEnabled !== false,
      warnMinutes:
        typeof parsed.warnMinutes === "number" &&
        parsed.warnMinutes >= 1 &&
        parsed.warnMinutes <= 20
          ? parsed.warnMinutes
          : 3,
      urgentMinutes:
        typeof parsed.urgentMinutes === "number" &&
        parsed.urgentMinutes >= 2 &&
        parsed.urgentMinutes <= 30
          ? parsed.urgentMinutes
          : 6,
    };
  } catch {
    return DEFAULT_KDS_PREFS;
  }
}

function saveKdsPrefs(prefs: KdsPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KDS_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage errors
  }
}

/** Synthesizes a clean barista two-tone service bell chime using Web Audio API (no external asset needed). */
function playServiceBellChime(): void {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [
      { freq: 880, start: 0, duration: 0.22 },
      { freq: 1174.66, start: 0.14, duration: 0.38 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(0.22, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.duration + 0.05);
    }
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Browser blocked autoplay or audio unavailable
  }
}

function formatElapsed(elapsedSec: number): string {
  const safe = Math.max(0, Math.floor(elapsedSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface BaristaKdsViewProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onExit: () => void;
  onChangeStatus: (sale: Sale, status: OrderStatus, note?: string) => void;
  onVerifyPayment: (sale: Sale, verified: boolean) => void;
}

export function BaristaKdsView({
  cafe,
  busy,
  onExit,
  onChangeStatus,
  onVerifyPayment,
}: BaristaKdsViewProps) {
  const [prefs, setPrefs] = useState<KdsPrefs>(() => readKdsPrefs());
  const [channelFilter, setChannelFilter] = useState<"all" | "counter" | "online">("all");
  const [mobileLane, setMobileLane] = useState<"new" | "preparing" | "ready">("new");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const seenNewIdsRef = useRef<Set<string> | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Tick every second for live prep timers
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Track browser fullscreen state
  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  // Cleanup Wake Lock on unmount
  useEffect(() => {
    return () => {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => undefined);
        wakeLockRef.current = null;
      }
    };
  }, []);

  const activeOrders = useMemo(() => {
    return cafe.sales
      .filter((s) => !isExcludedStatus(s.status) && s.status !== "done")
      .filter((s) => (channelFilter === "all" ? true : s.source === channelFilter))
      .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }, [cafe.sales, channelFilter]);

  const newOrders = useMemo(() => activeOrders.filter((s) => s.status === "new"), [activeOrders]);
  const makingOrders = useMemo(
    () => activeOrders.filter((s) => s.status === "preparing"),
    [activeOrders],
  );
  const readyOrders = useMemo(
    () => activeOrders.filter((s) => s.status === "ready"),
    [activeOrders],
  );

  // Sound alert whenever a new order enters the queue
  useEffect(() => {
    const allNewIds = cafe.sales.filter((s) => s.status === "new").map((s) => s.id);
    if (seenNewIdsRef.current === null) {
      seenNewIdsRef.current = new Set(allNewIds);
      return;
    }
    let hasArrival = false;
    for (const id of allNewIds) {
      if (!seenNewIdsRef.current.has(id)) {
        hasArrival = true;
        seenNewIdsRef.current.add(id);
      }
    }
    // Keep set trimmed to current active new IDs
    const currentSet = new Set(allNewIds);
    for (const oldId of Array.from(seenNewIdsRef.current)) {
      if (!currentSet.has(oldId)) seenNewIdsRef.current.delete(oldId);
    }
    if (hasArrival && prefs.soundEnabled) {
      playServiceBellChime();
    }
  }, [cafe.sales, prefs.soundEnabled]);

  // All-day drink batching strip for New + Making orders
  const batchSummary = useMemo(() => {
    const counts = new Map<string, { label: string; qty: number }>();
    for (const sale of [...newOrders, ...makingOrders]) {
      for (const line of sale.lines) {
        const key = line.name.trim().toLowerCase();
        const existing = counts.get(key);
        if (existing) {
          existing.qty += line.qty;
        } else {
          counts.set(key, { label: line.name, qty: line.qty });
        }
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.qty - a.qty || a.label.localeCompare(b.label))
      .slice(0, 8);
  }, [newOrders, makingOrders]);

  function updatePrefs(patch: Partial<KdsPrefs>) {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveKdsPrefs(next);
      return next;
    });
  }

  function handleToggleSound() {
    const nextEnabled = !prefs.soundEnabled;
    updatePrefs({ soundEnabled: nextEnabled });
    if (nextEnabled) {
      playServiceBellChime();
      toast.success("Kitchen chimes enabled.");
    } else {
      toast.message("Kitchen chimes muted.");
    }
  }

  function handleTestChime() {
    playServiceBellChime();
    toast.success("Played test barista chime.");
  }

  async function handleToggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (containerRef.current?.requestFullscreen) {
        await containerRef.current.requestFullscreen();
      } else {
        toast.message("Fullscreen isn't supported in this browser.");
      }
    } catch {
      toast.message("Could not toggle fullscreen mode.");
    }
  }

  async function handleToggleWakeLock() {
    try {
      if (wakeLockActive && wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        setWakeLockActive(false);
        return;
      }
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
      };
      if (!nav.wakeLock?.request) {
        toast.message("Screen wake lock isn't available on this device.");
        return;
      }
      const lock = await nav.wakeLock.request("screen");
      wakeLockRef.current = lock;
      setWakeLockActive(true);
      toast.success("Screen will stay awake while Kitchen Display is open.");
    } catch {
      toast.message("Could not keep screen awake in this browser.");
    }
  }

  function getUrgency(sale: Sale): {
    label: string;
    timerText: string;
    badgeClass: string;
    headerClass: string;
  } {
    const elapsedSec = Math.max(0, (nowMs - Date.parse(sale.at)) / 1000);
    const elapsedMin = elapsedSec / 60;
    const timerText = formatElapsed(elapsedSec);
    if (elapsedMin >= prefs.urgentMinutes) {
      return {
        label: "Urgent",
        timerText,
        badgeClass: "bg-red-600 text-white",
        headerClass: "border-b-red-200 bg-red-50/90 dark:border-b-red-900/60 dark:bg-red-950/40",
      };
    }
    if (elapsedMin >= prefs.warnMinutes) {
      return {
        label: "Caution",
        timerText,
        badgeClass: "bg-amber-500 text-slate-950",
        headerClass:
          "border-b-amber-200 bg-amber-50/90 dark:border-b-amber-900/60 dark:bg-amber-950/35",
      };
    }
    return {
      label: "On time",
      timerText,
      badgeClass: "bg-emerald-600 text-white",
      headerClass: "border-b-border/80 bg-secondary/40",
    };
  }

  function renderTicketCard(sale: Sale) {
    const urgency = getUrgency(sale);
    const isCounter = sale.source === "counter";
    const isDigital = isDigitalTransferOrder(sale);
    const isPaymentConfirmed = isCounter || sale.gcashPayment?.status === "verified";
    const nextStatus: OrderStatus =
      sale.status === "new" ? "preparing" : sale.status === "preparing" ? "ready" : "done";
    const actionLabel =
      sale.status === "new"
        ? "Start Making"
        : sale.status === "preparing"
          ? "Mark Ready"
          : "Complete Pickup";
    const ActionIcon =
      sale.status === "new" ? Play : sale.status === "preparing" ? Coffee : CheckCircle2;

    return (
      <article
        key={sale.id}
        data-testid={`kds-ticket-${sale.number}`}
        className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-xs"
      >
        <div
          className={`flex items-start justify-between gap-3 border-b px-4 py-3 ${urgency.headerClass}`}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-xl font-extrabold tabular-nums text-foreground">
                #{sale.number}
              </span>
              <span className="truncate text-sm font-bold text-foreground">
                {sale.customer ?? (isCounter ? "Walk-in" : "Guest")}
              </span>
            </div>
            <p className="mt-0.5 text-xs font-medium text-muted-foreground">
              <span>{isCounter ? "Counter POS" : "Online"}</span>
              <span aria-hidden="true"> · </span>
              <span>{salePaymentLabel(sale)}</span>
              {!isPaymentConfirmed && isDigital ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    Unverified payment
                  </span>
                </>
              ) : null}
            </p>
          </div>
          <div
            className={`inline-flex shrink-0 flex-col items-end rounded-xl px-2.5 py-1 text-right ${urgency.badgeClass}`}
          >
            <span className="font-mono text-sm font-extrabold leading-tight tabular-nums">
              {urgency.timerText}
            </span>
            <span className="text-[10px] font-semibold leading-tight opacity-95">
              {urgency.label}
            </span>
          </div>
        </div>

        <ul className="flex-1 divide-y divide-border/60 px-4 py-2">
          {sale.lines.map((line, idx) => {
            const notesAddon = (line.addons ?? []).find((a) =>
              a.trim().toLowerCase().startsWith("note:"),
            );
            const otherMods = [
              line.size,
              ...(line.addons ?? []).filter((a) => a !== notesAddon),
            ].filter(Boolean);
            return (
              <li key={`${line.itemId}-${idx}`} className="py-2.5">
                <div className="flex items-start gap-2.5">
                  <span className="inline-flex min-w-7 shrink-0 items-center justify-center rounded-lg bg-foreground/10 px-1.5 py-0.5 font-mono text-sm font-extrabold tabular-nums text-foreground">
                    {line.qty}×
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-bold leading-snug text-foreground">{line.name}</p>
                    {otherMods.length > 0 ? (
                      <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                        {otherMods.join(" · ")}
                      </p>
                    ) : null}
                    {notesAddon ? (
                      <p className="mt-1 rounded-lg bg-amber-100 px-2 py-1 text-xs font-bold text-amber-950 dark:bg-amber-900/40 dark:text-amber-100">
                        {notesAddon.replace(/^note:\s*/i, "Note: ")}
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-col gap-2 border-t border-border/70 bg-secondary/20 p-3">
          {!isPaymentConfirmed && isDigital ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => onVerifyPayment(sale, true)}
              className="min-h-[44px] w-full gap-1.5 rounded-xl border-emerald-600/40 bg-emerald-50 text-xs font-bold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <Banknote className="size-4" />
              Confirm payment
            </Button>
          ) : null}
          <Button
            type="button"
            disabled={busy}
            onClick={() => onChangeStatus(sale, nextStatus)}
            className={`min-h-[48px] w-full gap-2 rounded-xl text-sm font-extrabold ${
              sale.status === "new"
                ? "bg-[#0057FF] text-white hover:bg-[#0046D1]"
                : sale.status === "preparing"
                  ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                  : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            <ActionIcon className="size-4" />
            {actionLabel}
          </Button>
        </div>
      </article>
    );
  }

  const lanes: Array<{
    id: "new" | "preparing" | "ready";
    title: string;
    orders: Sale[];
    emptyText: string;
    dotClass: string;
  }> = [
    {
      id: "new",
      title: "New",
      orders: newOrders,
      emptyText: "No new tickets waiting.",
      dotClass: "bg-[#0057FF]",
    },
    {
      id: "preparing",
      title: "Making",
      orders: makingOrders,
      emptyText: "Nothing on the espresso bar.",
      dotClass: "bg-amber-500",
    },
    {
      id: "ready",
      title: "Ready",
      orders: readyOrders,
      emptyText: "All ready drinks picked up.",
      dotClass: "bg-emerald-600",
    },
  ];

  const activeTargetValue = `${prefs.warnMinutes}/${prefs.urgentMinutes}`;

  return (
    <div
      ref={containerRef}
      data-testid="barista-kds-view"
      className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
    >
      {/* Top Barista KDS Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onExit}
            className="min-h-[44px] gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap"
          >
            <ArrowLeft className="size-4" />
            Exit KDS
          </Button>
          <div className="min-w-0">
            <h1 className="font-display truncate text-lg font-extrabold tracking-tight sm:text-xl">
              Kitchen Display
            </h1>
            <p className="text-xs text-muted-foreground tabular-nums">
              {activeOrders.length} active · {newOrders.length} new · {makingOrders.length} making ·{" "}
              {readyOrders.length} ready
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Channel Filter */}
          <div className="flex items-center gap-1 rounded-xl border border-border bg-background p-1">
            {(
              [
                { id: "all", label: "All" },
                { id: "counter", label: "Counter POS" },
                { id: "online", label: "Online" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setChannelFilter(opt.id)}
                className={`min-h-[36px] rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                  channelFilter === opt.id
                    ? "bg-[#0057FF] text-white"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Timer Threshold Preset */}
          <label className="hidden items-center gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-muted-foreground sm:flex">
            <Clock className="size-3.5" aria-hidden />
            <span className="sr-only">Prep timer target</span>
            <select
              value={activeTargetValue}
              onChange={(e) => {
                const [w, u] = e.target.value.split("/").map(Number);
                if (w && u) updatePrefs({ warnMinutes: w, urgentMinutes: u });
              }}
              aria-label="Prep timer target"
              className="bg-transparent text-xs font-bold text-foreground focus:outline-none"
            >
              {TARGET_PRESETS.map((p) => (
                <option key={p.label} value={`${p.warn}/${p.urgent}`}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          {/* Sound Alerts Toggle & Test Chime */}
          <Button
            type="button"
            variant={prefs.soundEnabled ? "default" : "outline"}
            size="sm"
            onClick={handleToggleSound}
            aria-label={prefs.soundEnabled ? "Mute new order chimes" : "Enable new order chimes"}
            className={`min-h-[44px] gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap ${
              prefs.soundEnabled ? "bg-foreground text-background hover:bg-foreground/90" : ""
            }`}
          >
            {prefs.soundEnabled ? <Bell className="size-4" /> : <BellOff className="size-4" />}
            <span>{prefs.soundEnabled ? "Chime On" : "Muted"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTestChime}
            aria-label="Test chime"
            className="min-h-[44px] gap-1.5 rounded-xl px-2.5 text-xs font-bold whitespace-nowrap"
          >
            <Volume2 className="size-4" />
            <span className="hidden sm:inline">Test</span>
          </Button>

          {/* Keep Screen Awake */}
          <Button
            type="button"
            variant={wakeLockActive ? "default" : "outline"}
            size="sm"
            onClick={() => void handleToggleWakeLock()}
            aria-label="Keep screen awake"
            className="hidden min-h-[44px] gap-1.5 rounded-xl px-2.5 text-xs font-bold whitespace-nowrap md:inline-flex"
          >
            <Monitor className="size-4" />
            <span>{wakeLockActive ? "Awake" : "Keep Awake"}</span>
          </Button>

          {/* Fullscreen Toggle */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleToggleFullscreen()}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            className="hidden min-h-[44px] rounded-xl px-2.5 sm:inline-flex"
          >
            {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </Button>
        </div>
      </header>

      {/* All-Day Batch Summary Strip */}
      {batchSummary.length > 0 ? (
        <div className="flex items-center gap-3 overflow-x-auto border-b border-border bg-secondary/40 px-4 py-2 text-xs sm:px-6">
          <span className="shrink-0 font-bold text-muted-foreground">To make</span>
          <div className="flex items-center gap-4">
            {batchSummary.map((entry) => (
              <span
                key={entry.label}
                className="shrink-0 font-semibold text-foreground whitespace-nowrap"
              >
                <span className="font-mono font-extrabold tabular-nums text-[#0057FF]">
                  {entry.qty}×
                </span>{" "}
                {entry.label}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {/* Mobile Swimlane Switcher (< md) */}
      <div className="grid grid-cols-3 gap-1 border-b border-border bg-card p-2 md:hidden">
        {lanes.map((lane) => (
          <button
            key={lane.id}
            type="button"
            onClick={() => setMobileLane(lane.id)}
            className={`min-h-[44px] rounded-xl px-2 text-xs font-bold transition-colors ${
              mobileLane === lane.id ? "bg-[#0057FF] text-white" : "bg-secondary/50 text-foreground"
            }`}
          >
            {lane.title}{" "}
            <span className="font-mono tabular-nums opacity-85">({lane.orders.length})</span>
          </button>
        ))}
      </div>

      {/* 3-Column Swimlane Board */}
      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 md:grid-cols-3 md:overflow-hidden sm:p-5">
        {lanes.map((lane) => (
          <section
            key={lane.id}
            aria-label={`${lane.title} orders`}
            className={`${
              mobileLane === lane.id ? "flex" : "hidden"
            } min-h-0 flex-col rounded-2xl border border-border/80 bg-secondary/25 md:flex`}
          >
            <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className={`size-2.5 rounded-full ${lane.dotClass}`} aria-hidden />
                <h2 className="font-display text-base font-extrabold text-foreground">
                  {lane.title}
                </h2>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-muted-foreground">
                {lane.orders.length}
              </span>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-3">
              {lane.orders.length === 0 ? (
                <div className="flex min-h-[160px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/60 px-4 text-center">
                  <p className="text-sm font-semibold text-muted-foreground">{lane.emptyText}</p>
                </div>
              ) : (
                lane.orders.map((sale) => renderTicketCard(sale))
              )}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
