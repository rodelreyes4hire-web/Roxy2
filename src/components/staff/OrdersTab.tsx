import { Link } from "@tanstack/react-router";
import {
  Banknote,
  Bell,
  Bike,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  Image,
  MapPin,
  MessageSquare,
  Monitor,
  Phone,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CustomerReceiptCard } from "@/components/CustomerReceiptCard";
import { BaristaKdsView } from "@/components/staff/BaristaKdsView";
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
import { Switch } from "@/components/ui/switch";
import {
  DELIVERY_DISPATCH_STATUSES,
  DELIVERY_STATUS_LABELS,
  VEHICLE_LABELS,
  formatLalamoveBookingClipboard,
  resolveDeliverySettings,
  type DeliveryDispatchStatus,
} from "@/lib/delivery";
import {
  DECLINE_REASONS,
  formatOrderNotification,
  isDigitalTransferOrder,
  isExcludedStatus,
  money,
  salePaymentLabel,
  type CafeSnapshot,
  type OrderStatus,
  type PosStaffRole,
  type Sale,
} from "@/lib/shop";

const ACTIVE_ORDER_RANK: Record<string, number> = {
  new: 0,
  preparing: 1,
  ready: 2,
};

const NEXT_LABEL: Record<string, string> = {
  new: "Start making",
  preparing: "Mark ready for pickup",
  ready: "Complete pickup",
};

const NEXT_STATUS: Record<string, OrderStatus> = {
  new: "preparing",
  preparing: "ready",
  ready: "done",
};

const STATUS_LABEL: Record<string, string> = {
  new: "New",
  preparing: "Being made",
  ready: "Ready for pickup",
  done: "Picked up",
  declined: "Declined",
  cancelled: "Cancelled",
  voided: "Voided",
};

const AVATAR_TONES = [
  "bg-blue-100 text-blue-700",
  "bg-amber-100 text-amber-800",
  "bg-emerald-100 text-emerald-800",
  "bg-slate-200 text-slate-700",
];

function avatarToneFor(orderNumber: number): string {
  return AVATAR_TONES[Math.abs(orderNumber) % AVATAR_TONES.length] ?? AVATAR_TONES[0]!;
}

function initials(name: string): string {
  return name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function formatAgo(iso: string): string {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function isSameLocalDay(iso: string, now: Date): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function computeAvgPrepMinutes(sales: Sale[]): number | null {
  const durations: number[] = [];
  for (const s of sales) {
    if (!s.statusHistory || s.statusHistory.length < 2) continue;
    const startMs = Date.parse(s.at);
    const readyEntry = s.statusHistory.find((h) => h.status === "ready" || h.status === "done");
    if (!readyEntry) continue;
    const endMs = Date.parse(readyEntry.at);
    const mins = (endMs - startMs) / 60_000;
    if (Number.isFinite(mins) && mins >= 0.5 && mins <= 90) {
      durations.push(mins);
    }
  }
  if (durations.length === 0) return null;
  return Math.max(1, Math.round(durations.reduce((a, b) => a + b, 0) / durations.length));
}

function trackingUrl(id: string): string {
  if (typeof window === "undefined") return `/order/${id}`;
  return `${window.location.origin}/order/${id}`;
}

interface OrdersTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  role?: PosStaffRole;
  lalamoveConfigured?: boolean;
  onToggleShopOpen: (open: boolean) => void;
  onChangeStatus: (sale: Sale, status: OrderStatus, note?: string) => void;
  onVerifyPayment: (sale: Sale, verified: boolean) => void;
  onDeleteOrder: (sale: Sale) => void;
  onOpenCounterTill?: () => void;
  onUpdateDelivery?: (input: {
    orderId: string;
    status?: DeliveryDispatchStatus | undefined;
    shareLink?: string | null | undefined;
    driverName?: string | null | undefined;
    driverPhone?: string | null | undefined;
    driverPlate?: string | null | undefined;
    fee?: number | undefined;
  }) => Promise<{ ok: boolean; reason?: string }>;
  onDispatchLalamove?: (orderId: string) => Promise<{ ok: boolean; reason?: string }>;
  onRefreshLalamove?: (orderId: string) => Promise<{ ok: boolean; reason?: string }>;
}

export function OrdersTab({
  cafe,
  busy,
  role = "owner",
  lalamoveConfigured = false,
  onToggleShopOpen,
  onChangeStatus,
  onVerifyPayment,
  onDeleteOrder,
  onOpenCounterTill,
  onUpdateDelivery,
  onDispatchLalamove,
  onRefreshLalamove,
}: OrdersTabProps) {
  const isCashier = role === "cashier";
  const [channelFilter, setChannelFilter] = useState<"all" | "online" | "delivery" | "counter">(
    "all",
  );
  const [kdsOpen, setKdsOpen] = useState(false);
  const [declining, setDeclining] = useState<Sale | null>(null);
  const [declineNote, setDeclineNote] = useState<string>(DECLINE_REASONS[0]);
  const [notifying, setNotifying] = useState<Sale | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<{
    orderNumber: number;
    methodLabel: string;
    url: string;
    referenceNumber?: string | undefined;
    senderName?: string | undefined;
  } | null>(null);
  const [digitalReceiptSale, setDigitalReceiptSale] = useState<Sale | null>(null);

  // Lalamove Dispatch Dialog state
  const [dispatchOrderId, setDispatchOrderId] = useState<string | null>(null);
  const [dispatchStatus, setDispatchStatus] = useState<DeliveryDispatchStatus>("pending_booking");
  const [dispatchShareLink, setDispatchShareLink] = useState("");
  const [dispatchDriverName, setDispatchDriverName] = useState("");
  const [dispatchDriverPlate, setDispatchDriverPlate] = useState("");
  const [dispatchDriverPhone, setDispatchDriverPhone] = useState("");
  const [dispatchBusy, setDispatchBusy] = useState(false);

  const deliverySettings = resolveDeliverySettings(cafe.settings.delivery);
  const dispatchSale = dispatchOrderId
    ? (cafe.sales.find((s) => s.id === dispatchOrderId) ?? null)
    : null;

  function openDispatchDialog(sale: Sale) {
    setDispatchOrderId(sale.id);
    setDispatchStatus(sale.delivery?.status ?? "pending_booking");
    setDispatchShareLink(sale.delivery?.shareLink ?? "");
    setDispatchDriverName(sale.delivery?.driverName ?? "");
    setDispatchDriverPlate(sale.delivery?.driverPlate ?? "");
    setDispatchDriverPhone(sale.delivery?.driverPhone ?? "");
  }

  async function handleCopyLalamoveBooking(sale: Sale) {
    if (!sale.delivery) return;
    const summary = sale.lines
      .map((l) => {
        const mods = [l.size, ...(l.addons ?? [])].filter(Boolean).join(", ");
        return `${l.qty}x ${l.name}${mods ? ` (${mods})` : ""}`;
      })
      .join(", ");
    const text = formatLalamoveBookingClipboard({
      cafeName: cafe.settings.cafeName,
      orderNumber: sale.number,
      customerName: sale.customer,
      customerPhone: sale.phone,
      delivery: sale.delivery,
      settings: deliverySettings,
      itemsSummary: summary,
    });
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Lalamove booking details copied!");
    } catch {
      toast.error("Could not copy automatically.");
    }
  }

  async function handleSaveDispatchUpdate() {
    if (!dispatchSale || !onUpdateDelivery) return;
    setDispatchBusy(true);
    try {
      const res = await onUpdateDelivery({
        orderId: dispatchSale.id,
        status: dispatchStatus,
        shareLink: dispatchShareLink.trim() || null,
        driverName: dispatchDriverName.trim() || null,
        driverPlate: dispatchDriverPlate.trim() || null,
        driverPhone: dispatchDriverPhone.trim() || null,
      });
      if (!res.ok) {
        toast.error(res.reason ?? "Could not update Lalamove dispatch.");
        return;
      }
      toast.success("Lalamove delivery details updated — customer tracker synced!");
    } finally {
      setDispatchBusy(false);
    }
  }

  async function handleApiBookLalamove() {
    if (!dispatchSale || !onDispatchLalamove) return;
    setDispatchBusy(true);
    try {
      const res = await onDispatchLalamove(dispatchSale.id);
      if (!res.ok) {
        toast.error(res.reason ?? "Could not book Lalamove rider.");
        return;
      }
      toast.success("Lalamove rider booked via API!");
    } finally {
      setDispatchBusy(false);
    }
  }

  async function handleApiRefreshLalamove() {
    if (!dispatchSale || !onRefreshLalamove) return;
    setDispatchBusy(true);
    try {
      const res = await onRefreshLalamove(dispatchSale.id);
      if (!res.ok) {
        toast.error(res.reason ?? "Could not refresh Lalamove status.");
        return;
      }
      toast.success("Lalamove rider status refreshed.");
    } finally {
      setDispatchBusy(false);
    }
  }

  const now = new Date();
  const todayValidSales = cafe.sales.filter(
    (s) => !isExcludedStatus(s.status) && isSameLocalDay(s.at, now),
  );
  const todayRevenue = todayValidSales.reduce((sum, s) => sum + s.total, 0);

  const allOrders = cafe.sales.filter((s) => {
    if (channelFilter === "all") return true;
    if (channelFilter === "delivery") return Boolean(s.delivery);
    return s.source === channelFilter;
  });
  const open = allOrders
    .filter((s) => !isExcludedStatus(s.status) && s.status !== "done")
    .sort(
      (a, b) =>
        (ACTIVE_ORDER_RANK[a.status] ?? 9) - (ACTIVE_ORDER_RANK[b.status] ?? 9) ||
        Date.parse(a.at) - Date.parse(b.at),
    );
  const recentDone = allOrders
    .filter((s) => s.status === "done")
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 15);
  const declined = allOrders
    .filter((s) => isExcludedStatus(s.status))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 12);

  const avgPrepMins = computeAvgPrepMinutes(allOrders);

  function openDeclineDialog(sale: Sale) {
    setDeclineNote(DECLINE_REASONS[0]);
    setDeclining(sale);
  }

  function confirmDecline() {
    if (!declining) return;
    const note = declineNote.trim() || undefined;
    const updated: Sale = {
      ...declining,
      status: "declined",
      statusNote: note,
    };
    onChangeStatus(declining, "declined", note);
    setDeclining(null);
    setNotifying(updated);
  }

  async function copyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Notification message copied.");
    } catch {
      toast.error("Couldn't copy automatically. Select the text below to copy.");
    }
  }

  const notifyText = notifying
    ? formatOrderNotification({
        cafeName: cafe.settings.cafeName,
        number: notifying.number,
        status: notifying.status,
        customer: notifying.customer,
        note: notifying.statusNote,
        trackingUrl: trackingUrl(notifying.id),
      })
    : "";

  const notifySmsHref = notifying?.phone
    ? `sms:${notifying.phone.replace(/\D/g, "")}?body=${encodeURIComponent(notifyText)}`
    : null;

  return (
    <div className="space-y-8">
      {kdsOpen ? (
        <BaristaKdsView
          cafe={cafe}
          busy={busy}
          onExit={() => setKdsOpen(false)}
          onChangeStatus={onChangeStatus}
          onVerifyPayment={onVerifyPayment}
        />
      ) : null}
      {/* Online Orders Toggle (visible below xl where header switch collapses) */}
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/90 bg-card px-5 py-3.5 xl:hidden">
        <div>
          <p className="text-sm font-bold text-foreground">Taking online orders</p>
          <p className="text-xs text-muted-foreground">
            {cafe.settings.shopOpen
              ? "Customers can browse the menu and place pickup orders."
              : "Online ordering is paused on the storefront."}
          </p>
        </div>
        <Switch
          checked={cafe.settings.shopOpen}
          disabled={busy}
          onCheckedChange={onToggleShopOpen}
          aria-label="Taking website orders"
        />
      </div>

      {/* 2-Column Live Operations Workspace */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Left: Live Pickup Queue */}
        <div className="space-y-8">
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                Live Order Queue ·{" "}
                <span className="font-normal text-muted-foreground tabular-nums">
                  {open.length} active
                </span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setKdsOpen(true)}
                  className="h-9 gap-1.5 rounded-xl border-[#0057FF]/30 bg-[#EFF6FF] px-3 text-xs font-bold text-[#0057FF] whitespace-nowrap hover:bg-[#0057FF] hover:text-white"
                >
                  <Monitor className="size-3.5" />
                  Kitchen Display
                </Button>
                <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1">
                  {(
                    [
                      { id: "all", label: "All Orders" },
                      { id: "online", label: "Online" },
                      { id: "delivery", label: "Delivery" },
                      { id: "counter", label: "Counter POS" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setChannelFilter(opt.id)}
                      className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        channelFilter === opt.id
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {open.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center">
                <p className="font-display text-base font-bold text-foreground">
                  No active orders in queue
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  New Counter POS and Online Pickup orders appear here automatically as they come
                  in.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {open.map((sale) => {
                  const nextStatus = NEXT_STATUS[sale.status] ?? "done";
                  const isCounter = sale.source === "counter";
                  const payLabel = salePaymentLabel(sale);
                  const isDigital = isDigitalTransferOrder(sale);
                  const isPaymentConfirmed = isCounter || sale.gcashPayment?.status === "verified";
                  const summary = sale.lines
                    .map((l) => {
                      const mods = [l.size, ...(l.addons ?? [])].filter(Boolean).join(", ");
                      return `${l.qty}× ${l.name}${mods ? ` (${mods})` : ""}`;
                    })
                    .join(", ");

                  return (
                    <article
                      key={sale.id}
                      className="rounded-2xl border border-border/90 bg-card p-4 transition-colors hover:border-border"
                    >
                      {/* Top Header Row: Avatar, Order #, Customer, Payment Status */}
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            className={`flex size-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold ${avatarToneFor(sale.number)}`}
                          >
                            {initials(sale.customer ?? "Guest")}
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-2">
                              <span className="font-mono text-sm font-bold tabular-nums text-foreground">
                                #{sale.number}
                              </span>
                              <span className="truncate text-sm font-bold text-foreground">
                                · {sale.customer ?? (isCounter ? "Walk-in" : "Guest")}
                              </span>
                              <span
                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                                  sale.delivery
                                    ? "bg-[#FFF4ED] text-[#C2410C]"
                                    : isCounter
                                      ? "bg-[#EFF6FF] text-[#0057FF]"
                                      : "bg-secondary text-foreground"
                                }`}
                              >
                                {sale.delivery ? "Lalamove" : isCounter ? "Counter POS" : "Online"}
                              </span>
                              <span
                                suppressHydrationWarning
                                className={`text-xs ${
                                  sale.status === "new"
                                    ? "font-semibold text-primary"
                                    : "text-muted-foreground"
                                }`}
                              >
                                ·{" "}
                                {sale.delivery && sale.status === "ready"
                                  ? "Ready for rider"
                                  : STATUS_LABEL[sale.status]}{" "}
                                · {formatAgo(sale.at)}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                              <span className="font-display font-bold tabular-nums text-foreground">
                                {money(sale.total, cafe.settings.currency)}
                              </span>
                              {sale.rewardDiscount && sale.rewardDiscount > 0 ? (
                                <span className="font-semibold text-emerald-700">
                                  Reward -{money(sale.rewardDiscount, cafe.settings.currency)}
                                </span>
                              ) : null}
                              {sale.phone ? (
                                <span className="tabular-nums">{sale.phone}</span>
                              ) : null}
                              {!isCounter ? (
                                <Link
                                  to="/order/$id"
                                  params={{ id: sale.id }}
                                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                                >
                                  Tracker <ExternalLink className="size-3" />
                                </Link>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        {/* Inline Payment Verification State */}
                        <div className="flex flex-wrap items-center gap-2">
                          {isCounter ? (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="size-3.5" aria-hidden />
                              {payLabel} paid · Counter
                            </span>
                          ) : isDigital ? (
                            sale.gcashPayment?.status === "verified" ? (
                              <>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                  <CheckCircle2 className="size-3.5" aria-hidden />
                                  {payLabel} verified
                                </span>
                                {sale.gcashPayment.referenceNumber ? (
                                  <span className="font-mono text-xs text-muted-foreground">
                                    Ref {sale.gcashPayment.referenceNumber}
                                  </span>
                                ) : null}
                                {sale.gcashPayment.receiptUrl ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setViewingReceipt({
                                        orderNumber: sale.number,
                                        methodLabel: payLabel,
                                        url: sale.gcashPayment!.receiptUrl!,
                                        referenceNumber: sale.gcashPayment?.referenceNumber,
                                        senderName: sale.gcashPayment?.senderName,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                  >
                                    <Image className="size-3.5" aria-hidden />
                                    Receipt
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onVerifyPayment(sale, false)}
                                  className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                                >
                                  Undo
                                </button>
                              </>
                            ) : sale.gcashPayment?.status === "sent" ? (
                              <>
                                <div className="flex flex-wrap items-center gap-2 text-xs">
                                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                                    {payLabel} sent
                                    {sale.gcashPayment.referenceNumber
                                      ? ` · Ref ${sale.gcashPayment.referenceNumber}`
                                      : ""}
                                  </span>
                                  {sale.gcashPayment.receiptUrl ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setViewingReceipt({
                                          orderNumber: sale.number,
                                          methodLabel: payLabel,
                                          url: sale.gcashPayment!.receiptUrl!,
                                          referenceNumber: sale.gcashPayment?.referenceNumber,
                                          senderName: sale.gcashPayment?.senderName,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-2 hover:underline"
                                    >
                                      <Image className="size-3.5" aria-hidden />
                                      View receipt
                                    </button>
                                  ) : null}
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => onVerifyPayment(sale, true)}
                                  className="h-8 gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <ShieldCheck className="size-3.5" />
                                  Verify {payLabel}
                                </Button>
                              </>
                            ) : (
                              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                <span>Awaiting {payLabel} notice</span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => onVerifyPayment(sale, true)}
                                  className="font-semibold text-primary hover:underline"
                                >
                                  Mark verified
                                </button>
                              </div>
                            )
                          ) : isPaymentConfirmed ? (
                            <>
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                <CheckCircle2 className="size-3.5" aria-hidden />
                                {sale.payment === "Card" ? "Card paid" : "Cash paid"}
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => onVerifyPayment(sale, false)}
                                className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                              >
                                Undo
                              </button>
                            </>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                {sale.payment === "Card"
                                  ? "Unpaid · Card"
                                  : "Unpaid · Pay at counter"}
                              </span>
                              <Button
                                type="button"
                                size="sm"
                                disabled={busy}
                                onClick={() => onVerifyPayment(sale, true)}
                                className="h-8 gap-1 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                <Banknote className="size-3.5" />
                                Confirm payment
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Lalamove Delivery Info Bar */}
                      {sale.delivery ? (
                        <div className="mt-3 rounded-xl border border-[#FED7AA]/80 bg-[#FFF7ED] px-3.5 py-2.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 font-bold text-[#9A3412]">
                              <Bike className="size-3.5 shrink-0 text-[#F26722]" />
                              <span>Lalamove · {DELIVERY_STATUS_LABELS[sale.delivery.status]}</span>
                              <span className="font-normal text-[#9A3412]/80">
                                ({VEHICLE_LABELS[sale.delivery.vehicleType]})
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {sale.delivery.shareLink ? (
                                <a
                                  href={sale.delivery.shareLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-bold text-[#C2410C] hover:underline"
                                >
                                  Live link <ExternalLink className="size-3" />
                                </a>
                              ) : null}
                              <button
                                type="button"
                                onClick={() => openDispatchDialog(sale)}
                                className="font-bold text-[#0057FF] hover:underline"
                              >
                                {sale.delivery.lalamoveOrderId || sale.delivery.shareLink
                                  ? "Manage dispatch"
                                  : "Book Lalamove"}
                              </button>
                            </div>
                          </div>
                          <div className="mt-1 flex items-start gap-1.5 text-[#7C2D12]">
                            <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#F26722]" />
                            <div className="min-w-0 leading-snug">
                              <span className="font-semibold">{sale.delivery.address}</span>
                              {sale.delivery.landmark ? (
                                <span className="text-[#9A3412]">
                                  {" "}
                                  · Landmark: {sale.delivery.landmark}
                                </span>
                              ) : null}
                              {sale.delivery.notes ? (
                                <span className="text-[#9A3412]">
                                  {" "}
                                  · Note: {sale.delivery.notes}
                                </span>
                              ) : null}
                            </div>
                          </div>
                          {sale.delivery.driverName || sale.delivery.driverPlate ? (
                            <p className="mt-1 text-[11px] font-semibold text-[#7C2D12]">
                              Rider:{" "}
                              {[
                                sale.delivery.driverName,
                                sale.delivery.driverPlate
                                  ? `Plate ${sale.delivery.driverPlate}`
                                  : null,
                                sale.delivery.driverPhone,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      {/* Bottom Body: Order Items + Action Controls */}
                      <div className="mt-3 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                        <p className="text-sm leading-relaxed text-foreground/90">{summary}</p>
                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() => onChangeStatus(sale, nextStatus)}
                            className="h-9 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground hover:bg-primary/95"
                          >
                            <Check className="size-3.5" />
                            {sale.delivery && sale.status === "preparing"
                              ? "Mark ready for rider"
                              : sale.delivery && sale.status === "ready"
                                ? "Mark delivered"
                                : NEXT_LABEL[sale.status]}
                          </Button>
                          {sale.delivery ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => openDispatchDialog(sale)}
                              className="h-9 rounded-xl border-[#F26722]/40 bg-[#FFF4ED] px-2.5 text-xs font-bold text-[#C2410C] hover:bg-[#FFEDD5] hover:text-[#9A3412]"
                            >
                              <Bike className="size-3.5" />
                              Lalamove
                            </Button>
                          ) : null}
                          {isPaymentConfirmed ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDigitalReceiptSale(sale)}
                              className="h-9 rounded-xl px-2.5 text-xs"
                            >
                              <Receipt className="size-3.5" />
                              Receipt
                            </Button>
                          ) : null}
                          {!isCounter ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => setNotifying(sale)}
                              className="h-9 rounded-xl px-2.5 text-xs"
                            >
                              <Bell className="size-3.5" />
                              Notify
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() =>
                              isCounter ? onChangeStatus(sale, "voided") : openDeclineDialog(sale)
                            }
                            className="h-9 rounded-xl px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                          >
                            <XCircle className="size-3.5" />
                            {isCounter ? "Void" : "Decline"}
                          </Button>
                          {!isCashier ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => onDeleteOrder(sale)}
                              aria-label={`Remove order ${sale.number}`}
                              className="size-9 rounded-xl p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {declined.length > 0 ? (
            <section className="space-y-3">
              <h2 className="font-display text-lg font-bold text-foreground">
                Declined / cancelled
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border/90 bg-card">
                {declined.map((sale) => (
                  <li
                    key={sale.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">
                        {sale.customer ?? "Guest"}{" "}
                        <span className="font-mono text-muted-foreground tabular-nums">
                          #{sale.number}
                        </span>{" "}
                        <span className="text-xs font-semibold text-destructive">
                          · {STATUS_LABEL[sale.status]}
                        </span>
                      </p>
                      <p
                        className="truncate text-xs text-muted-foreground"
                        suppressHydrationWarning
                      >
                        {sale.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")} ·{" "}
                        {formatAgo(sale.at)}
                      </p>
                      {sale.statusNote ? (
                        <p className="mt-0.5 text-xs text-foreground/80">
                          Reason: {sale.statusNote}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-sm text-muted-foreground line-through tabular-nums">
                        {money(sale.total, cafe.settings.currency)}
                      </span>
                      {sale.gcashPayment?.receiptUrl ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setViewingReceipt({
                              orderNumber: sale.number,
                              methodLabel: salePaymentLabel(sale),
                              url: sale.gcashPayment!.receiptUrl!,
                              referenceNumber: sale.gcashPayment?.referenceNumber,
                              senderName: sale.gcashPayment?.senderName,
                            })
                          }
                          className="h-8 rounded-lg px-2.5 text-xs"
                        >
                          <Image className="size-3.5" />
                          Receipt
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setNotifying(sale)}
                        className="h-8 rounded-lg px-2.5 text-xs"
                      >
                        <Bell className="size-3" />
                        Notify
                      </Button>
                      <Link
                        to="/order/$id"
                        params={{ id: sale.id }}
                        className="inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-primary hover:bg-secondary"
                      >
                        View <ExternalLink className="size-3" />
                      </Link>
                      {!isCashier ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => onDeleteOrder(sale)}
                          aria-label={`Remove order ${sale.number}`}
                          className="size-8 rounded-lg p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {recentDone.length > 0 ? (
            <section className="space-y-3">
              <h2 className="font-display text-lg font-bold text-foreground">
                Completed &amp; picked up recently
              </h2>
              <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border/90 bg-card">
                {recentDone.map((sale) => {
                  const isCounter = sale.source === "counter";
                  return (
                    <li
                      key={sale.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-foreground">
                          <span>{sale.customer ?? (isCounter ? "Walk-in" : "Guest")}</span>
                          <span className="font-mono text-muted-foreground tabular-nums">
                            #{sale.number}
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                              sale.delivery
                                ? "bg-[#FFF4ED] text-[#C2410C]"
                                : isCounter
                                  ? "bg-[#EFF6FF] text-[#0057FF]"
                                  : "bg-secondary text-foreground"
                            }`}
                          >
                            {sale.delivery ? "Lalamove" : isCounter ? "Counter POS" : "Online"}
                          </span>
                          {sale.rewardDiscount && sale.rewardDiscount > 0 ? (
                            <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              Reward -{money(sale.rewardDiscount, cafe.settings.currency)}
                            </span>
                          ) : null}
                        </p>
                        <p
                          className="truncate text-xs text-muted-foreground"
                          suppressHydrationWarning
                        >
                          {sale.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")} ·{" "}
                          {salePaymentLabel(sale)} · {formatAgo(sale.at)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {isCounter || sale.gcashPayment?.status === "verified" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDigitalReceiptSale(sale)}
                            className="h-8 rounded-lg px-2.5 text-xs"
                          >
                            <Receipt className="size-3.5" />
                            Receipt
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            disabled={busy}
                            onClick={() => onVerifyPayment(sale, true)}
                            className="h-8 gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Banknote className="size-3.5" />
                            Confirm payment
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => onChangeStatus(sale, "voided")}
                          className="h-8 rounded-lg px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                        >
                          <XCircle className="size-3.5" />
                          Void
                        </Button>
                        {sale.gcashPayment?.receiptUrl ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setViewingReceipt({
                                orderNumber: sale.number,
                                methodLabel: salePaymentLabel(sale),
                                url: sale.gcashPayment!.receiptUrl!,
                                referenceNumber: sale.gcashPayment?.referenceNumber,
                                senderName: sale.gcashPayment?.senderName,
                              })
                            }
                            className="h-8 rounded-lg px-2.5 text-xs"
                          >
                            <Image className="size-3.5" />
                            Proof
                          </Button>
                        ) : null}
                        <span className="font-display text-sm font-bold tabular-nums text-foreground">
                          {money(sale.total, cafe.settings.currency)}
                        </span>
                        {!isCashier ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => onDeleteOrder(sale)}
                            aria-label={`Remove order ${sale.number}`}
                            className="size-8 rounded-lg p-0 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </div>

        {/* Right: Live Metrics Rail & Counter POS Shortcut */}
        <aside className="space-y-4 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-border/90 bg-card p-5">
            <h3 className="font-display text-sm font-bold text-foreground">
              {isCashier ? "Queue status" : "Live metrics"}
            </h3>
            {!isCashier ? (
              <div className="mt-4">
                <p className="text-xs font-medium text-muted-foreground">Today&apos;s Sales</p>
                <p className="font-display mt-0.5 text-3xl font-extrabold tabular-nums text-foreground">
                  {money(todayRevenue, cafe.settings.currency)}
                </p>
              </div>
            ) : null}
            <div
              className={`grid grid-cols-2 gap-4 ${
                isCashier ? "mt-3" : "mt-4 border-t border-border/80 pt-4"
              }`}
            >
              <div>
                <p className="text-xs text-muted-foreground">Active Orders</p>
                <p className="font-display mt-0.5 text-2xl font-extrabold tabular-nums text-foreground">
                  {open.length}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">
                  {avgPrepMins !== null ? "Avg Prep" : "Orders Today"}
                </p>
                <p className="font-display mt-0.5 text-2xl font-extrabold tabular-nums text-foreground">
                  {avgPrepMins !== null ? `${avgPrepMins}m` : todayValidSales.length}
                </p>
              </div>
            </div>
          </div>

          {onOpenCounterTill ? (
            <button
              type="button"
              onClick={onOpenCounterTill}
              className="flex w-full items-center justify-between rounded-2xl border border-border/90 bg-card p-4 text-left transition-colors hover:border-primary/40"
            >
              <div>
                <p className="font-display text-sm font-bold text-foreground">Counter POS</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Ring up walk-in orders &amp; award stamps
                </p>
              </div>
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            </button>
          ) : null}
        </aside>
      </div>

      {/* Decline order dialog */}
      <Dialog open={declining !== null} onOpenChange={(open) => !open && setDeclining(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Decline order #{declining?.number}?</DialogTitle>
            <DialogDescription>
              The customer&apos;s tracker updates immediately, stock is restored, and this order is
              excluded from sales.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Quick reason</Label>
              <div className="grid gap-1.5">
                {DECLINE_REASONS.map((reason) => {
                  const selected = declineNote === reason;
                  return (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setDeclineNote(reason)}
                      className={`rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                        selected
                          ? "border-primary bg-accent font-semibold text-accent-foreground"
                          : "border-border bg-background text-foreground hover:bg-secondary"
                      }`}
                    >
                      {reason}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="decline-note">Message shown to customer</Label>
              <Input
                id="decline-note"
                value={declineNote}
                maxLength={240}
                placeholder="Tell the customer why this order was declined"
                onChange={(e) => setDeclineNote(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeclining(null)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busy} onClick={confirmDecline}>
              <XCircle className="size-4" />
              Decline &amp; notify
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send status notification dialog */}
      <Dialog open={notifying !== null} onOpenChange={(open) => !open && setNotifying(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">
              Notify {notifying?.customer ?? "customer"}
            </DialogTitle>
            <DialogDescription>
              Order #{notifying?.number} is now{" "}
              <span className="font-semibold text-foreground">
                {notifying ? STATUS_LABEL[notifying.status] : ""}
              </span>
              . Share this message directly if needed.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="rounded-lg border border-border bg-secondary/40 p-3 text-sm leading-relaxed text-foreground">
              {notifyText}
            </div>
            {notifying?.phone ? (
              <p className="font-mono text-xs text-muted-foreground">Mobile: {notifying.phone}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                No mobile number on this order. Copy the message to send via chat.
              </p>
            )}
          </div>
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <Button variant="outline" onClick={() => void copyMessage(notifyText)}>
              <Copy className="size-4" />
              Copy message
            </Button>
            <div className="flex gap-2">
              {notifySmsHref ? (
                <Button asChild>
                  <a href={notifySmsHref}>
                    <MessageSquare className="size-4" />
                    Send SMS
                  </a>
                </Button>
              ) : null}
              <Button variant="secondary" onClick={() => setNotifying(null)}>
                Done
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Digital payment receipt preview dialog */}
      <Dialog
        open={viewingReceipt !== null}
        onOpenChange={(open) => !open && setViewingReceipt(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">
              {viewingReceipt?.methodLabel ?? "Payment"} Receipt · Order #
              {viewingReceipt?.orderNumber}
            </DialogTitle>
            <DialogDescription>
              {viewingReceipt?.referenceNumber
                ? `Ref #: ${viewingReceipt.referenceNumber}`
                : "Uploaded by customer"}
              {viewingReceipt?.senderName ? ` · From ${viewingReceipt.senderName}` : ""}
            </DialogDescription>
          </DialogHeader>
          {viewingReceipt ? (
            <div className="overflow-hidden rounded-xl border border-border bg-secondary/30 p-2">
              <img
                src={viewingReceipt.url}
                alt={`${viewingReceipt.methodLabel} receipt for order #${viewingReceipt.orderNumber}`}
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

      {/* Customer Digital Receipt Dialog */}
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
              Save, share, SMS, or print the receipt for Order #{digitalReceiptSale?.number}.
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
                      paymentLabel:
                        digitalReceiptSale.source === "counter"
                          ? `${salePaymentLabel(digitalReceiptSale)} Paid`
                          : isDigitalTransferOrder(digitalReceiptSale)
                            ? `${salePaymentLabel(digitalReceiptSale)} Verified`
                            : digitalReceiptSale.payment === "Card"
                              ? "Card Paid"
                              : "Cash Paid · Counter",
                      channelLabel: digitalReceiptSale.delivery
                        ? "Lalamove Delivery"
                        : digitalReceiptSale.source === "online"
                          ? "Online Pickup"
                          : "Counter POS",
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
                      trackingUrl:
                        digitalReceiptSale.source === "online"
                          ? trackingUrl(digitalReceiptSale.id)
                          : undefined,
                    }}
                  />
                );
              })()
            : null}
        </DialogContent>
      </Dialog>

      {/* Lalamove Delivery Dispatch Dialog */}
      <Dialog
        open={dispatchSale !== null}
        onOpenChange={(open) => !open && setDispatchOrderId(null)}
      >
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-display">
              <Bike className="size-5 text-[#F26722]" />
              Lalamove Dispatch · Order #{dispatchSale?.number}
            </DialogTitle>
            <DialogDescription>
              Book a rider in Lalamove and sync live tracking &amp; rider info directly to{" "}
              {dispatchSale?.customer ?? "the customer"}&apos;s order tracker.
            </DialogDescription>
          </DialogHeader>

          {dispatchSale?.delivery ? (
            <div className="space-y-4 py-1">
              {/* Pickup & Drop-off Summary */}
              <div className="space-y-2 rounded-xl border border-border bg-secondary/40 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-foreground">
                    {VEHICLE_LABELS[dispatchSale.delivery.vehicleType]}
                  </span>
                  <span className="font-semibold text-[#C2410C]">
                    {DELIVERY_STATUS_LABELS[dispatchSale.delivery.status]}
                  </span>
                </div>
                <div className="space-y-1 text-muted-foreground">
                  <p>
                    <strong className="text-foreground">Pickup:</strong>{" "}
                    {deliverySettings.pickupAddress || cafe.settings.cafeName}
                  </p>
                  <p>
                    <strong className="text-foreground">Drop-off:</strong>{" "}
                    {dispatchSale.delivery.address}
                    {dispatchSale.delivery.landmark ? ` (${dispatchSale.delivery.landmark})` : ""}
                  </p>
                  {dispatchSale.phone ? (
                    <p className="inline-flex items-center gap-1 tabular-nums">
                      <Phone className="size-3" />
                      {dispatchSale.customer ?? "Customer"} · {dispatchSale.phone}
                    </p>
                  ) : null}
                  {dispatchSale.delivery.notes ? (
                    <p>
                      <strong className="text-foreground">Notes:</strong>{" "}
                      {dispatchSale.delivery.notes}
                    </p>
                  ) : null}
                  {dispatchSale.delivery.lalamoveOrderId ? (
                    <p className="font-mono text-[11px]">
                      Lalamove Ref: {dispatchSale.delivery.lalamoveOrderId}
                    </p>
                  ) : null}
                </div>
              </div>

              {/* Quick Direct Booking + API Actions */}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopyLalamoveBooking(dispatchSale)}
                  className="h-9 rounded-xl text-xs font-bold"
                >
                  <Copy className="size-3.5" />
                  Copy Booking Details
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  asChild
                  className="h-9 rounded-xl text-xs font-bold"
                >
                  <a href="https://web.lalamove.com/" target="_blank" rel="noopener noreferrer">
                    Open Lalamove Web
                    <ExternalLink className="size-3.5" />
                  </a>
                </Button>
                {lalamoveConfigured && onDispatchLalamove ? (
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || dispatchBusy}
                    onClick={() => void handleApiBookLalamove()}
                    className="h-9 rounded-xl bg-[#F26722] text-xs font-bold text-white hover:bg-[#EA580C]"
                  >
                    <Bike className="size-3.5" />
                    {dispatchSale.delivery.lalamoveOrderId
                      ? "Re-book via API"
                      : "Book via Lalamove API"}
                  </Button>
                ) : null}
                {lalamoveConfigured &&
                dispatchSale.delivery.lalamoveOrderId &&
                onRefreshLalamove ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || dispatchBusy}
                    onClick={() => void handleApiRefreshLalamove()}
                    className="h-9 rounded-xl text-xs font-bold"
                  >
                    <RefreshCw className={`size-3.5 ${dispatchBusy ? "animate-spin" : ""}`} />
                    Refresh Rider Status
                  </Button>
                ) : null}
              </div>

              {/* Manual / Sync Dispatch Fields */}
              <div className="space-y-3 border-t border-border pt-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="lalamove-dispatch-status" className="text-xs font-semibold">
                    Dispatch Status
                  </Label>
                  <select
                    id="lalamove-dispatch-status"
                    value={dispatchStatus}
                    onChange={(e) => setDispatchStatus(e.target.value as DeliveryDispatchStatus)}
                    className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm font-semibold text-foreground focus:border-primary focus:outline-none"
                  >
                    {DELIVERY_DISPATCH_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {DELIVERY_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-1.5">
                  <Label htmlFor="lalamove-share-link" className="text-xs font-semibold">
                    Lalamove Live Tracking Link (shown on customer tracker)
                  </Label>
                  <Input
                    id="lalamove-share-link"
                    type="url"
                    value={dispatchShareLink}
                    onChange={(e) => setDispatchShareLink(e.target.value)}
                    placeholder="https://share.lalamove.com/..."
                    className="h-10 text-sm"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="grid gap-1.5">
                    <Label htmlFor="lalamove-rider-name" className="text-xs font-semibold">
                      Rider Name
                    </Label>
                    <Input
                      id="lalamove-rider-name"
                      value={dispatchDriverName}
                      maxLength={80}
                      onChange={(e) => setDispatchDriverName(e.target.value)}
                      placeholder="e.g. Marco R."
                      className="h-10 text-sm"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="lalamove-rider-plate" className="text-xs font-semibold">
                      Plate Number
                    </Label>
                    <Input
                      id="lalamove-rider-plate"
                      value={dispatchDriverPlate}
                      maxLength={32}
                      onChange={(e) => setDispatchDriverPlate(e.target.value)}
                      placeholder="e.g. 123 ABC"
                      className="h-10 text-sm uppercase"
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="lalamove-rider-phone" className="text-xs font-semibold">
                      Rider Phone
                    </Label>
                    <Input
                      id="lalamove-rider-phone"
                      type="tel"
                      value={dispatchDriverPhone}
                      maxLength={32}
                      onChange={(e) => setDispatchDriverPhone(e.target.value)}
                      placeholder="09XX XXX XXXX"
                      className="h-10 text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDispatchOrderId(null)}>
              Close
            </Button>
            {onUpdateDelivery ? (
              <Button
                disabled={busy || dispatchBusy}
                onClick={() => void handleSaveDispatchUpdate()}
                className="bg-[#0057FF] text-white hover:bg-[#0057FF]/95"
              >
                {dispatchBusy ? "Saving…" : "Save Delivery Update"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
