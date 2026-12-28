import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Banknote,
  Bell,
  BellOff,
  BellRing,
  Bike,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  Landmark,
  MapPin,
  MessageSquare,
  Phone,
  Send,
  Smartphone,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CustomerReceiptCard } from "@/components/CustomerReceiptCard";
import { LoyaltyCard } from "@/components/LoyaltyCard";
import { prepareReceiptImage } from "@/components/staff/photo-upload";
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
import { DELIVERY_STATUS_LABELS, VEHICLE_LABELS } from "@/lib/delivery";
import { buildGcashSmsNotifyHref, launchGcashDirectly } from "@/lib/gcash";
import { addRecentOrderId, readOrderSnapshot, saveOrderSnapshot } from "@/lib/order-storage";
import {
  DEFAULT_LOYALTY_SETTINGS,
  isDigitalTransferOrder,
  isExcludedStatus,
  money,
  phoneGroups,
  resolvePaymentMethods,
  salePaymentLabel,
  sanitizeHttpUrl,
} from "@/lib/shop";
import {
  createLoyaltyClaimCode,
  getOrder,
  getShop,
  notifyGcashPayment,
  setCustomerLoyaltyPin,
} from "@/lib/shop.functions";

const orderQuery = (id: string) =>
  queryOptions({
    queryKey: ["order", id],
    queryFn: async () => {
      const [liveOrder, shop] = await Promise.all([getOrder({ data: { id } }), getShop()]);
      if (liveOrder) {
        saveOrderSnapshot(liveOrder);
        return { order: liveOrder, shop };
      }
      const cachedOrder = readOrderSnapshot(id);
      if (cachedOrder) {
        return { order: cachedOrder, shop };
      }
      throw notFound();
    },
    staleTime: 3_000,
    refetchInterval: (q) => {
      const order = q.state.data?.order;
      const status = order?.status;
      if (!status || isExcludedStatus(status)) return false;
      const paid = order?.gcashPayment?.status === "verified";
      const deliveryActive =
        order?.delivery &&
        order.delivery.status !== "completed" &&
        order.delivery.status !== "canceled";
      return status === "done" && paid && !deliveryActive ? false : 5_000;
    },
  });

const pickupSteps = [
  {
    status: "new",
    shortLabel: "Received",
    title: "Order received",
    detail: "Waiting for the counter to start preparing.",
  },
  {
    status: "preparing",
    shortLabel: "Being made",
    title: "Being made",
    detail: "Your drinks and pastries are being handcrafted at the bar.",
  },
  {
    status: "ready",
    shortLabel: "Ready",
    title: "Ready for pickup",
    detail: "Head to the counter and give your order number.",
  },
  {
    status: "done",
    shortLabel: "Picked up",
    title: "Picked up",
    detail: "Thank you for ordering with us.",
  },
];

const deliverySteps = [
  {
    status: "new",
    shortLabel: "Received",
    title: "Order received",
    detail: "Confirming your order and preparing for Lalamove dispatch.",
  },
  {
    status: "preparing",
    shortLabel: "Being made",
    title: "Being made",
    detail: "Your drinks and pastries are being freshly packed for delivery.",
  },
  {
    status: "ready",
    shortLabel: "Rider pickup",
    title: "Ready for Lalamove rider",
    detail: "Packed at the counter and ready for Lalamove handover.",
  },
  {
    status: "done",
    shortLabel: "Delivered",
    title: "Delivered via Lalamove",
    detail: "Thank you for ordering with us.",
  },
];

const statusLabel: Record<string, string> = {
  new: "Order received",
  preparing: "Being made",
  ready: "Ready for pickup",
  done: "Picked up",
  declined: "Order declined",
  cancelled: "Order cancelled",
  voided: "Order voided",
};

const excludedCopy: Record<string, { title: string; detail: string }> = {
  declined: {
    title: "Order declined",
    detail:
      "Sorry, we couldn't take this order right now. Please place a new order or ask at the counter.",
  },
  cancelled: {
    title: "Order cancelled",
    detail:
      "This order has been cancelled. If you sent a digital payment, please speak with our staff.",
  },
  voided: {
    title: "Order voided",
    detail: "This order has been voided and is no longer being prepared.",
  },
};

function playAlertTone(kind: "positive" | "negative") {
  if (typeof window === "undefined") return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const notes = kind === "positive" ? [659.25, 880] : [392, 293.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.12, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch {
    // Ignore audio context restrictions
  }
}

function MissingOrderFallback() {
  const { id } = Route.useParams();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [recovering, setRecovering] = useState(false);
  const triedRef = useRef(false);

  useEffect(() => {
    if (triedRef.current) return;
    triedRef.current = true;
    const cachedOrder = readOrderSnapshot(id);
    if (!cachedOrder) return;
    setRecovering(true);
    void getShop()
      .then((shop) => {
        queryClient.setQueryData(["order", id], { order: cachedOrder, shop });
        return router.invalidate();
      })
      .finally(() => setRecovering(false));
  }, [id, queryClient, router]);

  if (recovering) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm font-medium text-muted-foreground">Loading your order status…</p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="font-display text-xl font-bold text-foreground">
        We couldn&apos;t find that order
      </p>
      <Link
        to="/"
        className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
      >
        <ArrowLeft className="size-4" />
        Back to menu
      </Link>
    </main>
  );
}

export const Route = createFileRoute("/order/$id")({
  head: () => ({
    meta: [
      { title: "Your order — Roxpresso" },
      { name: "description", content: "Follow your order live until it is ready for pickup." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Your order — Roxpresso" },
      {
        property: "og:description",
        content: "Follow your order live until it is ready for pickup.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) => {
    if (!/^[0-9a-f-]{36}$/i.test(params.id)) throw notFound();
    return context.queryClient.ensureQueryData(orderQuery(params.id));
  },
  component: OrderPage,
  errorComponent: MissingOrderFallback,
  notFoundComponent: MissingOrderFallback,
});

function OrderPage() {
  const { id } = Route.useParams();
  const { data } = useSuspenseQuery(orderQuery(id));
  const queryClient = useQueryClient();
  const callSetPin = useServerFn(setCustomerLoyaltyPin);
  const callCreateClaimCode = useServerFn(createLoyaltyClaimCode);
  const callNotifyGcash = useServerFn(notifyGcashPayment);
  const { order, shop } = data;
  const closedCopy = excludedCopy[order.status];
  const isDeliveryOrder = Boolean(order.delivery);
  const steps = isDeliveryOrder ? deliverySteps : pickupSteps;
  const at = Math.max(
    0,
    steps.findIndex((s) => s.status === order.status),
  );
  const step = steps[at] ?? steps[0];

  const isDigitalTransfer = isDigitalTransferOrder(order);
  const isPaymentConfirmed = order.gcashPayment?.status === "verified";
  const paymentMethods = resolvePaymentMethods(shop);
  const targetMethodId = order.paymentMethodId ?? order.gcashPayment?.methodId;
  const targetMethodName = order.paymentMethod ?? order.gcashPayment?.methodName;
  const matchedMethod =
    (targetMethodId ? paymentMethods.find((m) => m.id === targetMethodId) : undefined) ??
    (targetMethodName
      ? paymentMethods.find(
          (m) => m.name.trim().toLowerCase() === targetMethodName.trim().toLowerCase(),
        )
      : undefined) ??
    paymentMethods.find((m) => m.id === "gcash");
  const methodLabel = salePaymentLabel(order);
  const isGcashMethod =
    (matchedMethod?.id ?? "").toLowerCase() === "gcash" ||
    methodLabel.trim().toLowerCase() === "gcash";
  const accountNumber =
    matchedMethod?.accountNumber || (isGcashMethod ? shop.gcashNumber : undefined) || "";
  const accountName =
    matchedMethod?.accountName || (isGcashMethod ? shop.gcashName : undefined) || "";
  const qrDataUrl =
    matchedMethod?.qrDataUrl || (isGcashMethod ? shop.gcashQrDataUrl : undefined) || null;
  const paymentUrl =
    sanitizeHttpUrl(
      matchedMethod?.paymentUrl || (isGcashMethod ? shop.gcashPaymentUrl : undefined),
    ) ?? null;
  const methodInstructions = matchedMethod?.instructions?.trim() || "";
  const accountDigits = accountNumber.replace(/\D/g, "");
  const isPhMobileNumber = /^09\d{9}$/.test(accountDigits);
  const formattedAccountNumber = isPhMobileNumber ? phoneGroups(accountNumber) : accountNumber;
  const methodAccentColor = matchedMethod?.accentColor || (isGcashMethod ? "#007DFE" : "#0052FF");

  const [permission, setPermission] = useState<NotificationPermission | "unsupported">("default");
  const prevStatus = useRef<string>(order.status);
  const prevGcashStatus = useRef<string | undefined>(order.gcashPayment?.status);

  const [refNumber, setRefNumber] = useState(order.gcashPayment?.referenceNumber ?? "");
  const [senderName, setSenderName] = useState(order.gcashPayment?.senderName ?? "");
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);
  const [preparingReceipt, setPreparingReceipt] = useState(false);
  const [notifyingPayment, setNotifyingPayment] = useState(false);
  const [editingNotice, setEditingNotice] = useState(false);
  const [receiptPreviewOpen, setReceiptPreviewOpen] = useState(false);
  const receiptInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPermission("unsupported");
      return;
    }
    setPermission(Notification.permission);
  }, []);

  useEffect(() => {
    addRecentOrderId(id);
    saveOrderSnapshot(order);
  }, [id, order]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const prefix = statusLabel[order.status] ?? "Order update";
    document.title = `(${prefix}) Order #${order.number} — ${shop.cafeName}`;
  }, [order.status, order.number, shop.cafeName]);

  useEffect(() => {
    if (prevStatus.current === order.status) return;
    prevStatus.current = order.status;

    const declined = isExcludedStatus(order.status);
    const title = `${statusLabel[order.status] ?? "Order updated"} — #${order.number}`;
    const body = order.statusNote?.trim()
      ? order.statusNote.trim()
      : declined
        ? "Please check your order page or ask at the counter."
        : (step?.detail ?? "Your order status has changed.");

    playAlertTone(declined ? "negative" : "positive");
    if (declined) toast.error(title, { description: body, duration: 10_000 });
    else toast.success(title, { description: body, duration: 7_000 });

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      try {
        new Notification(title, { body });
      } catch {
        // Ignore restricted frame notification blocks
      }
    }
  }, [order.status, order.number, order.statusNote, step?.detail]);

  useEffect(() => {
    const nextPaymentStatus = order.gcashPayment?.status;
    if (prevGcashStatus.current !== "verified" && nextPaymentStatus === "verified") {
      playAlertTone("positive");
      toast.success(isDigitalTransfer ? `${methodLabel} payment verified!` : "Payment confirmed!", {
        description: `Order #${order.number} is paid — your Official Digital Receipt is ready.`,
        duration: 7_000,
      });
    }
    prevGcashStatus.current = nextPaymentStatus;
  }, [isDigitalTransfer, methodLabel, order.gcashPayment?.status, order.number]);

  async function enableAlerts() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      toast.info("We'll still alert you on this page with a sound and banner.");
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        playAlertTone("positive");
        toast.success("Order alerts are on.");
      } else {
        toast.info("Keep this page open to see live updates.");
      }
    } catch {
      toast.info("Keep this page open to receive live order updates.");
    }
  }

  async function copyAccountNumber(num: string) {
    try {
      await navigator.clipboard.writeText(num);
      toast.success(`${methodLabel} number copied.`);
    } catch {
      toast.info(formattedAccountNumber || num);
    }
  }

  async function handleOpenPaymentLink() {
    if (isGcashMethod) {
      const res = await launchGcashDirectly({
        gcashNumber: accountNumber,
        gcashPaymentUrl: paymentUrl,
      });
      if (res.platform === "custom-link") {
        toast.success(
          res.copiedNumber
            ? "Opening GCash payment link (GCash number copied too)."
            : "Opening GCash payment link…",
        );
        return;
      }
      if (res.platform === "android" || res.platform === "ios") {
        toast.success(
          res.copiedNumber
            ? `GCash number copied (${phoneGroups(accountNumber)}) — opening GCash app.`
            : "Opening GCash app…",
          {
            description: "Paste the number and send the exact total, then tap Notify Cafe below.",
            duration: 6_000,
          },
        );
        return;
      }
      toast.info(
        res.copiedNumber
          ? `GCash number copied (${phoneGroups(accountNumber)}).`
          : "Open the GCash app on your phone to complete payment.",
        {
          description: qrDataUrl
            ? "Scan the QR code below or send to the GCash number, then tap Notify Cafe."
            : "Send the exact amount in GCash, then return here and tap Notify Cafe.",
          duration: 6_000,
        },
      );
      return;
    }

    if (accountNumber && typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(accountNumber);
      } catch {
        // Ignore clipboard errors
      }
    }
    if (paymentUrl && typeof document !== "undefined") {
      const a = document.createElement("a");
      a.href = paymentUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success(`Opening ${methodLabel} payment link…`);
    }
  }

  async function handleSelectReceipt(file: File | null) {
    if (!file) return;
    setPreparingReceipt(true);
    try {
      const prepared = await prepareReceiptImage(file);
      setReceiptDataUrl(prepared);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read receipt image.");
    } finally {
      setPreparingReceipt(false);
    }
  }

  async function handleNotifyPayment(e: React.FormEvent) {
    e.preventDefault();
    setNotifyingPayment(true);
    try {
      const res = await callNotifyGcash({
        data: {
          orderId: order.id,
          referenceNumber: refNumber.trim() || undefined,
          senderName: senderName.trim() || undefined,
          receiptDataUrl: receiptDataUrl ?? undefined,
        },
      });
      if (!res.ok) {
        toast.error(res.reason);
        return;
      }
      setEditingNotice(false);
      setReceiptDataUrl(null);
      queryClient.setQueryData(["order", id], {
        order: { ...order, gcashPayment: res.notice },
        shop,
      });
      await queryClient.invalidateQueries({ queryKey: ["order", id] });
      playAlertTone("positive");
      toast.success("Cafe notified!", {
        description: `Our staff received your ${methodLabel} payment notice and will verify it shortly.`,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send payment notice.");
    } finally {
      setNotifyingPayment(false);
    }
  }

  const history = [...(order.statusHistory ?? [])].reverse();

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-border/80 bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between gap-3 px-4 sm:px-5">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            {shop.logoDataUrl ? (
              <img
                src={shop.logoDataUrl}
                alt={`${shop.cafeName} logo`}
                className={`w-auto shrink-0 object-contain ${
                  shop.logoSize === "small"
                    ? "h-7 max-w-[115px]"
                    : shop.logoSize === "large"
                      ? "h-10 max-w-[170px]"
                      : "h-9 max-w-[145px]"
                }`}
              />
            ) : (
              <span className="font-display truncate text-xl font-extrabold tracking-tight text-foreground">
                {shop.cafeName}
              </span>
            )}
          </Link>

          {order.status !== "done" && !closedCopy && permission !== "unsupported" ? (
            permission === "granted" ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                <BellRing className="size-3.5" aria-hidden />
                Alerts on
              </span>
            ) : (
              <Button
                size="sm"
                variant={permission === "denied" ? "ghost" : "secondary"}
                onClick={() => void enableAlerts()}
                className="h-8 rounded-full px-3 text-xs font-semibold"
              >
                {permission === "denied" ? (
                  <BellOff className="size-3.5" />
                ) : (
                  <Bell className="size-3.5" />
                )}
                {permission === "denied" ? "Alerts blocked" : "Turn on alerts"}
              </Button>
            )
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4 py-6 sm:px-5 sm:py-8">
        {/* Ticket & 4-Step Progress Card */}
        <section className="space-y-5 rounded-2xl border border-border/90 bg-card p-5">
          <div className="flex items-baseline justify-between gap-4 border-b border-border/80 pb-4">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Order number
              </p>
              <p className="font-mono mt-1 text-4xl font-bold leading-none tracking-tight text-foreground tabular-nums sm:text-5xl">
                #{order.number}
              </p>
            </div>
            <span className="text-xs font-semibold text-muted-foreground">
              {isDigitalTransfer
                ? `${methodLabel} payment`
                : order.payment === "Card"
                  ? "Card payment"
                  : "Pay at counter"}
            </span>
          </div>

          {closedCopy ? (
            <div
              className="rounded-xl border border-destructive/30 bg-destructive/10 p-4"
              role="alert"
              aria-live="assertive"
            >
              <h1 className="font-display text-2xl font-bold text-destructive">
                {closedCopy.title}
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground">{closedCopy.detail}</p>
              {order.statusNote ? (
                <p className="mt-3 rounded-lg bg-background/80 px-3 py-2 text-xs font-medium text-foreground">
                  Note from cafe: {order.statusNote}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4" role="status" aria-live="polite">
              {/* Numbered 4-Step Progress Stepper */}
              <ol className="grid grid-cols-4 gap-1.5 text-center" aria-label="Order progress">
                {steps.map((s, idx) => {
                  const completed = idx < at;
                  const active = idx <= at;
                  const current = idx === at;
                  return (
                    <li key={s.status} className="flex flex-col items-center gap-1.5">
                      <span
                        className={`flex size-7 items-center justify-center rounded-full font-display text-xs font-bold transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground shadow-xs shadow-primary/25"
                            : "border border-border bg-secondary/70 text-muted-foreground"
                        }`}
                      >
                        {completed ? <Check className="size-3.5" aria-hidden /> : idx + 1}
                      </span>
                      <span
                        className={`text-[11px] leading-tight ${
                          current
                            ? "font-bold text-foreground"
                            : "font-medium text-muted-foreground"
                        }`}
                      >
                        {s.shortLabel}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <div className="rounded-xl bg-secondary/50 px-4 py-3 text-center">
                <h1 className="font-display text-lg font-extrabold text-foreground sm:text-xl">
                  {step?.title}
                </h1>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  {step?.detail}
                </p>
              </div>

              {order.statusNote ? (
                <p className="rounded-xl border border-border bg-secondary/60 px-3.5 py-2.5 text-sm text-foreground">
                  Note from cafe: {order.statusNote}
                </p>
              ) : null}
            </div>
          )}
        </section>

        {/* Lalamove Delivery Partner Card */}
        {order.delivery && !closedCopy ? (
          <section
            aria-label="Lalamove delivery status"
            className="space-y-3 rounded-2xl border border-[#F26722]/35 bg-[#FFF7F3] p-5 text-foreground dark:bg-[#F26722]/10"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex size-8 items-center justify-center rounded-xl bg-[#F26722] text-white">
                  <Bike className="size-4" aria-hidden />
                </span>
                <div>
                  <h2 className="font-display text-sm font-extrabold text-foreground">
                    Lalamove Delivery · {VEHICLE_LABELS[order.delivery.vehicleType]}
                  </h2>
                  <p className="text-xs font-semibold text-[#C84B10] dark:text-[#FF9866]">
                    {DELIVERY_STATUS_LABELS[order.delivery.status]}
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold tabular-nums text-muted-foreground">
                {order.delivery.feeMode === "customer_pays_rider"
                  ? "Fee paid to rider"
                  : order.delivery.fee > 0
                    ? `Delivery ${money(order.delivery.fee, shop.currency)}`
                    : "Free delivery"}
              </span>
            </div>

            <div className="space-y-1 rounded-xl border border-border/70 bg-card px-3.5 py-2.5 text-xs">
              <p className="flex items-start gap-1.5 font-semibold text-foreground">
                <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#F26722]" aria-hidden />
                <span>{order.delivery.address}</span>
              </p>
              {order.delivery.landmark ? (
                <p className="pl-5 text-muted-foreground">Landmark: {order.delivery.landmark}</p>
              ) : null}
              {order.delivery.notes ? (
                <p className="pl-5 text-muted-foreground">Note: {order.delivery.notes}</p>
              ) : null}
            </div>

            {order.delivery.driverName ||
            order.delivery.driverPlate ||
            order.delivery.driverPhone ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-bold text-foreground">
                    Rider: {order.delivery.driverName || "Assigned Lalamove Rider"}
                  </p>
                  {order.delivery.driverPlate ? (
                    <p className="font-mono text-muted-foreground">
                      Plate: {order.delivery.driverPlate}
                    </p>
                  ) : null}
                </div>
                {order.delivery.driverPhone ? (
                  <a
                    href={`tel:${order.delivery.driverPhone.replace(/[^\d+]/g, "")}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-secondary/50 px-2.5 font-semibold text-foreground hover:bg-secondary"
                  >
                    <Phone className="size-3.5" aria-hidden />
                    {order.delivery.driverPhone}
                  </a>
                ) : null}
              </div>
            ) : null}

            {order.delivery.shareLink && sanitizeHttpUrl(order.delivery.shareLink) ? (
              <a
                href={sanitizeHttpUrl(order.delivery.shareLink)!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#F26722] px-5 font-display text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#e05b19]"
              >
                <ExternalLink className="size-4" aria-hidden />
                Track live on Lalamove
              </a>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Your live Lalamove rider tracking link will appear here automatically once booked by
                our barista.
              </p>
            )}
          </section>
        ) : null}

        {/* Dedicated Digital Bank / E-Wallet Payment Card */}
        {isDigitalTransfer && !closedCopy ? (
          order.gcashPayment?.status === "verified" ? (
            <section className="space-y-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-50/90 p-5 dark:bg-emerald-950/30">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-sm font-extrabold text-foreground">
                    {methodLabel} payment verified
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Confirmed by {shop.cafeName}
                    {order.gcashPayment.verifiedAt ? (
                      <span suppressHydrationWarning>
                        {" "}
                        ·{" "}
                        {new Date(order.gcashPayment.verifiedAt).toLocaleTimeString([], {
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>
              {order.gcashPayment.referenceNumber || order.gcashPayment.senderName ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-foreground/85">
                  {order.gcashPayment.referenceNumber ? (
                    <span>
                      Ref #:{" "}
                      <span className="font-mono font-semibold">
                        {order.gcashPayment.referenceNumber}
                      </span>
                    </span>
                  ) : null}
                  {order.gcashPayment.senderName ? (
                    <span>From: {order.gcashPayment.senderName}</span>
                  ) : null}
                </div>
              ) : null}
              {order.gcashPayment.receiptUrl ? (
                <button
                  type="button"
                  onClick={() => setReceiptPreviewOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl border border-border bg-card p-1.5 pr-3 text-xs font-semibold text-foreground hover:bg-secondary/40"
                >
                  <img
                    src={order.gcashPayment.receiptUrl}
                    alt={`Uploaded ${methodLabel} receipt`}
                    className="size-10 rounded-lg object-cover"
                  />
                  View uploaded receipt
                </button>
              ) : null}
            </section>
          ) : order.status !== "done" ? (
            <section className="space-y-3.5 rounded-2xl border border-amber-300/80 bg-[#FFF7CC] p-5 text-slate-900">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="flex size-6 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: methodAccentColor }}
                  >
                    {matchedMethod?.kind === "bank" ? (
                      <Landmark className="size-3.5" aria-hidden />
                    ) : (
                      <Smartphone className="size-3.5" aria-hidden />
                    )}
                  </span>
                  <h2 className="font-display text-sm font-extrabold text-slate-900">
                    Pay with {methodLabel}
                  </h2>
                </div>
                {order.gcashPayment?.status === "sent" ? (
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="size-3.5" aria-hidden />
                    Cafe notified
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-slate-700">Step 1 of 2</span>
                )}
              </div>

              {accountNumber || qrDataUrl || paymentUrl ? (
                <div className="space-y-3">
                  {accountNumber ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/90 px-3.5 py-2.5 text-slate-900">
                      <div className="min-w-0">
                        <p className="text-xs text-slate-600">
                          Send{" "}
                          <span className="font-bold text-slate-900 tabular-nums">
                            {money(order.total, shop.currency)}
                          </span>{" "}
                          to{accountName ? ` ${accountName}` : ""}:
                        </p>
                        <p className="font-mono text-lg font-bold tracking-tight tabular-nums sm:text-xl">
                          {formattedAccountNumber}
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void copyAccountNumber(accountNumber)}
                        className="h-8 gap-1.5 rounded-lg border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                      >
                        <Copy className="size-3.5" />
                        Copy
                      </Button>
                    </div>
                  ) : null}

                  {methodInstructions ? (
                    <p className="rounded-xl bg-white/70 px-3 py-2 text-xs leading-relaxed text-slate-700">
                      {methodInstructions}
                    </p>
                  ) : null}

                  {qrDataUrl ? (
                    <div className="flex flex-col items-center gap-2 rounded-xl bg-white p-3 text-center">
                      <img
                        src={qrDataUrl}
                        alt={`${shop.cafeName} ${methodLabel} QR code`}
                        className="max-h-48 w-auto max-w-[200px] rounded object-contain"
                      />
                      <a
                        href={qrDataUrl}
                        download={`${shop.cafeName.toLowerCase().replace(/\s+/g, "-")}-${methodLabel.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-qr.png`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F52FF] hover:underline"
                      >
                        <Download className="size-3.5" />
                        Save QR to scan in {methodLabel}
                      </a>
                    </div>
                  ) : null}

                  {isGcashMethod || paymentUrl ? (
                    <Button
                      type="button"
                      onClick={() => void handleOpenPaymentLink()}
                      style={{ backgroundColor: methodAccentColor }}
                      className="h-11 w-full justify-center gap-2 rounded-full font-display text-sm font-bold text-white shadow-sm hover:opacity-95"
                    >
                      <ExternalLink className="size-4" />
                      {paymentUrl
                        ? `Pay directly in ${methodLabel}`
                        : isGcashMethod
                          ? "Open GCash App"
                          : `Open ${methodLabel}`}
                    </Button>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-slate-800">
                  Pay {money(order.total, shop.currency)} via {methodLabel} at the counter upon
                  pickup.
                </p>
              )}

              <div className="space-y-3 border-t border-amber-300/60 pt-3.5">
                {order.gcashPayment?.status === "sent" && !editingNotice ? (
                  <div className="space-y-2.5 rounded-xl bg-white/90 p-3.5 text-slate-900">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            Payment sent — cafe notified
                          </p>
                          <p className="text-xs text-slate-600">
                            Waiting for staff to verify
                            {order.gcashPayment.notifiedAt ? (
                              <span suppressHydrationWarning>
                                {" "}
                                · Sent at{" "}
                                {new Date(order.gcashPayment.notifiedAt).toLocaleTimeString([], {
                                  hour: "numeric",
                                  minute: "2-digit",
                                })}
                              </span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setRefNumber(order.gcashPayment?.referenceNumber ?? "");
                          setSenderName(order.gcashPayment?.senderName ?? "");
                          setEditingNotice(true);
                        }}
                        className="shrink-0 text-xs font-semibold text-[#0F52FF] hover:underline"
                      >
                        Edit
                      </button>
                    </div>

                    {order.gcashPayment.referenceNumber || order.gcashPayment.senderName ? (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        {order.gcashPayment.referenceNumber ? (
                          <span>
                            Ref #:{" "}
                            <span className="font-mono font-semibold text-slate-900">
                              {order.gcashPayment.referenceNumber}
                            </span>
                          </span>
                        ) : null}
                        {order.gcashPayment.senderName ? (
                          <span>
                            From:{" "}
                            <span className="font-medium text-slate-900">
                              {order.gcashPayment.senderName}
                            </span>
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    {order.gcashPayment.receiptUrl ? (
                      <button
                        type="button"
                        onClick={() => setReceiptPreviewOpen(true)}
                        className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-1.5 pr-3 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                      >
                        <img
                          src={order.gcashPayment.receiptUrl}
                          alt={`Uploaded ${methodLabel} receipt`}
                          className="size-10 rounded-lg object-cover"
                        />
                        View attached receipt
                      </button>
                    ) : null}

                    {isPhMobileNumber ? (
                      <div className="pt-1">
                        <a
                          href={buildGcashSmsNotifyHref({
                            gcashNumber: accountNumber,
                            cafeName: shop.cafeName,
                            orderNumber: order.number,
                            total: order.total,
                            currency: shop.currency,
                            methodName: methodLabel,
                            referenceNumber: order.gcashPayment.referenceNumber,
                            senderName: order.gcashPayment.senderName,
                          })}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F52FF] hover:underline"
                        >
                          <MessageSquare className="size-3.5" />
                          Also send SMS confirmation to cafe
                        </a>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleNotifyPayment(e)} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-800">
                        Already paid? Notify {shop.cafeName}
                      </p>
                      {editingNotice ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNotice(false);
                            setReceiptDataUrl(null);
                          }}
                          className="text-xs font-semibold text-slate-700 hover:underline"
                        >
                          Cancel
                        </button>
                      ) : null}
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label
                          htmlFor="gcash-ref"
                          className="text-[11px] font-semibold text-slate-700"
                        >
                          {methodLabel} Reference No. (optional)
                        </Label>
                        <Input
                          id="gcash-ref"
                          value={refNumber}
                          onChange={(e) => setRefNumber(e.target.value)}
                          placeholder="e.g. 9012 3456 7890"
                          maxLength={40}
                          className="h-9 rounded-xl border-amber-200 bg-white text-sm text-slate-900"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label
                          htmlFor="gcash-sender"
                          className="text-[11px] font-semibold text-slate-700"
                        >
                          Sender name (optional)
                        </Label>
                        <Input
                          id="gcash-sender"
                          value={senderName}
                          onChange={(e) => setSenderName(e.target.value)}
                          placeholder={`Name on ${methodLabel}`}
                          maxLength={60}
                          className="h-9 rounded-xl border-amber-200 bg-white text-sm text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <input
                        ref={receiptInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          void handleSelectReceipt(f);
                          e.target.value = "";
                        }}
                      />
                      {receiptDataUrl ? (
                        <div className="flex items-center justify-between gap-2 rounded-xl bg-white/90 p-2 text-slate-900">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <img
                              src={receiptDataUrl}
                              alt={`${methodLabel} receipt preview`}
                              className="size-11 shrink-0 rounded-lg object-cover"
                            />
                            <span className="truncate text-xs font-medium">
                              Receipt screenshot ready
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setReceiptDataUrl(null)}
                            aria-label="Remove receipt screenshot"
                            className="flex size-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                          >
                            <X className="size-4" />
                          </button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={preparingReceipt}
                          onClick={() => receiptInputRef.current?.click()}
                          className="h-9 w-full justify-center gap-1.5 rounded-xl border-amber-300/80 bg-white/85 text-xs font-semibold text-slate-900 hover:bg-white"
                        >
                          <ImagePlus className="size-3.5" />
                          {preparingReceipt
                            ? "Preparing receipt…"
                            : `Attach ${methodLabel} receipt screenshot (optional)`}
                        </Button>
                      )}
                    </div>

                    <Button
                      type="submit"
                      disabled={notifyingPayment || preparingReceipt}
                      className="h-11 w-full justify-center gap-2 rounded-full bg-[#0F52FF] font-display text-sm font-bold text-white shadow-sm hover:bg-[#0D46DF]"
                    >
                      <Send className="size-4" />
                      {notifyingPayment
                        ? "Notifying cafe…"
                        : editingNotice
                          ? "Update payment notification"
                          : "I've Sent Payment — Notify Cafe"}
                    </Button>
                  </form>
                )}
              </div>
            </section>
          ) : null
        ) : null}

        {/* Official Customer Digital Receipt (only generated after cashier confirms payment) */}
        {isPaymentConfirmed && !closedCopy ? (
          <section aria-label="Digital receipt" className="space-y-2">
            <CustomerReceiptCard
              receipt={{
                cafeName: shop.cafeName,
                orderNumber: order.number,
                dateLabel: new Date(order.gcashPayment?.verifiedAt ?? order.at).toLocaleString([], {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                }),
                paymentLabel: isDigitalTransfer
                  ? `${methodLabel} Verified`
                  : order.payment === "Card"
                    ? "Card Paid"
                    : "Cash Paid · Counter",
                channelLabel: isDeliveryOrder ? "Lalamove Delivery" : "Online Pickup",
                customerPhone: order.phone || undefined,
                currency: shop.currency,
                lines: order.lines.map((l) => ({
                  name: l.name,
                  qty: l.qty,
                  unitPrice: l.price,
                  specs: [l.size, ...(l.addons ?? [])].filter(Boolean).join(" · ") || undefined,
                })),
                total: order.total,
                footerMessage:
                  shop.homeContent?.footerTagline ||
                  `Thank you for brewing your day with ${shop.cafeName}!`,
                trackingUrl: typeof window !== "undefined" ? window.location.href : undefined,
              }}
            />
          </section>
        ) : (
          <section
            aria-label="Order summary"
            className="overflow-hidden rounded-2xl border border-border/90 bg-card text-foreground"
          >
            <div className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Banknote className="size-4 text-primary" aria-hidden />
                  <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-foreground">
                    Order Summary
                  </h2>
                </div>
                {!closedCopy ? (
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Payment pending
                  </span>
                ) : null}
              </div>

              <ul className="divide-y divide-dashed divide-border border-y border-dashed border-border py-1">
                {order.lines.map((l, idx) => {
                  const specs = [l.size, ...(l.addons ?? [])].filter(Boolean).join(" · ");
                  return (
                    <li
                      key={idx}
                      className="flex items-baseline justify-between gap-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">
                          <span className="font-mono">{l.qty}×</span> {l.name}
                        </p>
                        {specs ? <p className="text-xs text-muted-foreground">{specs}</p> : null}
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-foreground">
                        {money(l.qty * l.price, shop.currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>

              <div className="flex items-baseline justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Total Due
                </span>
                <span className="font-mono text-xl font-extrabold tabular-nums text-primary">
                  {money(order.total, shop.currency)}
                </span>
              </div>

              {!closedCopy ? (
                <div className="rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-3 text-xs leading-relaxed text-muted-foreground">
                  {isDigitalTransfer ? (
                    <>
                      Your{" "}
                      <span className="font-semibold text-foreground">
                        Official Digital Receipt
                      </span>{" "}
                      will be generated here automatically once the cashier verifies your{" "}
                      {methodLabel} payment.
                    </>
                  ) : (
                    <>
                      Pay{" "}
                      <span className="font-semibold text-foreground tabular-nums">
                        {money(order.total, shop.currency)}
                      </span>{" "}
                      at the cashier counter. Your{" "}
                      <span className="font-semibold text-foreground">
                        Official Digital Receipt
                      </span>{" "}
                      will be generated here automatically once the cashier confirms your payment.
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </section>
        )}

        {history.length > 0 ? (
          <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <Clock className="size-3.5" />
              Status updates
            </h2>
            <ol className="space-y-2.5">
              {history.map((entry, idx) => (
                <li
                  key={`${entry.status}-${entry.at}-${idx}`}
                  className="flex items-baseline justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p
                      className={`font-medium ${
                        isExcludedStatus(entry.status) ? "text-destructive" : "text-foreground"
                      }`}
                    >
                      {statusLabel[entry.status] ?? entry.status}
                    </p>
                    {entry.note ? (
                      <p className="text-xs text-muted-foreground">{entry.note}</p>
                    ) : null}
                  </div>
                  <span
                    className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground"
                    suppressHydrationWarning
                  >
                    {new Date(entry.at).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {shop.loyalty?.enabled && order.loyaltyCustomer ? (
          <section>
            <LoyaltyCard
              customer={order.loyaltyCustomer}
              settings={shop.loyalty ?? DEFAULT_LOYALTY_SETTINGS}
              enableClaimControls
              onSetPin={async (pin) => {
                const res = await callSetPin({
                  data: { phone: order.loyaltyCustomer!.phone, pin },
                });
                if (res.ok) {
                  toast.success("4-digit PIN saved.");
                  await queryClient.invalidateQueries({ queryKey: ["order", id] });
                }
                return res;
              }}
              onGenerateClaimCode={async (pin) => {
                return callCreateClaimCode({
                  data: { phone: order.loyaltyCustomer!.phone, pin },
                });
              }}
            />
          </section>
        ) : shop.loyalty?.enabled && !closedCopy && order.status !== "done" ? (
          <p className="rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            {shop.loyalty.mode === "stamps"
              ? `Collect ${shop.loyalty.stampsNeeded} stamps to unlock a ${shop.loyalty.rewardLabel} when your order is picked up.`
              : `Earn 1 pt per ${shop.currency}${shop.loyalty.pointsPerPeso} spent toward a ${shop.loyalty.rewardLabel} when picked up.`}
          </p>
        ) : null}

        <div className="pt-2">
          <Link
            to="/"
            className="inline-flex h-10 items-center gap-1.5 text-sm font-semibold text-primary underline-offset-4 hover:underline"
          >
            <ArrowLeft className="size-4" />
            Order something else
          </Link>
        </div>
      </main>

      <Dialog open={receiptPreviewOpen} onOpenChange={setReceiptPreviewOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">
              {methodLabel} Receipt · Order #{order.number}
            </DialogTitle>
            <DialogDescription>
              {order.gcashPayment?.referenceNumber
                ? `Ref #: ${order.gcashPayment.referenceNumber}`
                : "Attached payment receipt"}
              {order.gcashPayment?.senderName ? ` · From ${order.gcashPayment.senderName}` : ""}
            </DialogDescription>
          </DialogHeader>
          {order.gcashPayment?.receiptUrl ? (
            <div className="overflow-hidden rounded-xl border border-border bg-secondary/30 p-2">
              <img
                src={order.gcashPayment.receiptUrl}
                alt={`${methodLabel} receipt for order #${order.number}`}
                className="max-h-[65dvh] w-full rounded-lg object-contain"
              />
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setReceiptPreviewOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
