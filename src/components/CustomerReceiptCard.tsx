import { Check, Copy, Download, MessageSquare, Printer, Receipt, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export interface DigitalReceiptLine {
  name: string;
  qty: number;
  unitPrice: number;
  specs?: string | undefined;
}

export interface DigitalReceiptData {
  cafeName: string;
  orderNumber: number;
  dateLabel: string;
  paymentLabel: string;
  channelLabel?: string | undefined;
  customerName?: string | undefined;
  customerPhone?: string | undefined;
  pickupEstimate?: string | undefined;
  currency: string;
  lines: DigitalReceiptLine[];
  subtotal?: number | undefined;
  discountLabel?: string | undefined;
  discountAmount?: number | undefined;
  total: number;
  cashReceived?: number | undefined;
  changeDue?: number | undefined;
  footerMessage: string;
  trackingUrl?: string | undefined;
}

function fmtMoney(amount: number, currency: string): string {
  const r = Math.round(amount * 100) / 100;
  return `${currency}${r.toLocaleString("en-PH", {
    minimumFractionDigits: Number.isInteger(r) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatReceiptPlainText(data: DigitalReceiptData): string {
  const divider = "------------------------------";
  const itemLines = data.lines.map((l) => {
    const lineTotal = fmtMoney(l.qty * l.unitPrice, data.currency);
    const base = `${l.qty}x ${l.name} — ${lineTotal}`;
    return l.specs ? `${base}\n   (${l.specs})` : base;
  });

  const parts = [
    `${data.cafeName.toUpperCase()} — DIGITAL RECEIPT`,
    `Order #${data.orderNumber}`,
    `${data.dateLabel} · ${data.paymentLabel}`,
    data.customerName ? `Customer: ${data.customerName}` : null,
    data.pickupEstimate ? `Est. Pickup: ${data.pickupEstimate}` : null,
    divider,
    ...itemLines,
    divider,
    data.discountAmount
      ? `${data.discountLabel ?? "Discount"}: -${fmtMoney(data.discountAmount, data.currency)}`
      : null,
    `TOTAL: ${fmtMoney(data.total, data.currency)}`,
    data.cashReceived !== undefined
      ? `Cash Received: ${fmtMoney(data.cashReceived, data.currency)}`
      : null,
    data.changeDue !== undefined ? `Change: ${fmtMoney(data.changeDue, data.currency)}` : null,
    divider,
    data.footerMessage,
    data.trackingUrl ? `Track order: ${data.trackingUrl}` : null,
  ].filter(Boolean);

  return parts.join("\n");
}

function downloadReceiptPng(data: DigitalReceiptData): void {
  if (typeof document === "undefined") return;
  const width = 640;
  const padX = 44;
  const lineHeight = 32;

  const extraLines = data.lines.reduce((count, l) => count + (l.specs ? 2 : 1), 0);
  const height =
    360 +
    extraLines * 30 +
    (data.discountAmount ? 32 : 0) +
    (data.cashReceived !== undefined ? 64 : 0);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Crisp white receipt background
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);

  // Electric Blue top brand bar
  ctx.fillStyle = "#0057FF";
  ctx.fillRect(0, 0, width, 16);

  let y = 64;
  ctx.fillStyle = "#0B1B3B";
  ctx.font = "800 28px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(data.cafeName.toUpperCase(), width / 2, y);

  y += 28;
  ctx.fillStyle = "#64748B";
  ctx.font = "600 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("OFFICIAL DIGITAL RECEIPT", width / 2, y);

  y += 38;
  ctx.fillStyle = "#0057FF";
  ctx.font = "800 32px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(`ORDER #${data.orderNumber}`, width / 2, y);

  y += 28;
  ctx.fillStyle = "#475569";
  ctx.font = "500 15px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${data.dateLabel}  ·  ${data.paymentLabel}`, width / 2, y);

  if (data.customerName) {
    y += 24;
    ctx.fillText(
      `Customer: ${data.customerName}${data.pickupEstimate ? `  ·  Est. ${data.pickupEstimate}` : ""}`,
      width / 2,
      y,
    );
  }

  // Dashed divider
  const drawDashed = (yy: number) => {
    ctx.save();
    ctx.strokeStyle = "#CBD5E1";
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(padX, yy);
    ctx.lineTo(width - padX, yy);
    ctx.stroke();
    ctx.restore();
  };

  y += 26;
  drawDashed(y);
  y += 34;

  // Items
  for (const item of data.lines) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#0B1B3B";
    ctx.font = "700 18px system-ui, -apple-system, sans-serif";
    ctx.fillText(`${item.qty} × ${item.name}`, padX, y);

    ctx.textAlign = "right";
    ctx.font = "700 18px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(fmtMoney(item.qty * item.unitPrice, data.currency), width - padX, y);

    if (item.specs) {
      y += 22;
      ctx.textAlign = "left";
      ctx.fillStyle = "#64748B";
      ctx.font = "500 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(item.specs, padX + 18, y);
    }
    y += lineHeight;
  }

  drawDashed(y - 6);
  y += 28;

  if (data.discountAmount) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#047857";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(data.discountLabel ?? "Discount", padX, y);
    ctx.textAlign = "right";
    ctx.font = "700 16px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(`-${fmtMoney(data.discountAmount, data.currency)}`, width - padX, y);
    y += 30;
  }

  ctx.textAlign = "left";
  ctx.fillStyle = "#0B1B3B";
  ctx.font = "800 22px system-ui, -apple-system, sans-serif";
  ctx.fillText("TOTAL PAID", padX, y);
  ctx.textAlign = "right";
  ctx.fillStyle = "#0057FF";
  ctx.font = "800 26px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(fmtMoney(data.total, data.currency), width - padX, y);

  if (data.cashReceived !== undefined) {
    y += 28;
    ctx.textAlign = "left";
    ctx.fillStyle = "#64748B";
    ctx.font = "500 15px system-ui, -apple-system, sans-serif";
    ctx.fillText("Cash Received", padX, y);
    ctx.textAlign = "right";
    ctx.font = "600 15px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(fmtMoney(data.cashReceived, data.currency), width - padX, y);
  }

  if (data.changeDue !== undefined) {
    y += 24;
    ctx.textAlign = "left";
    ctx.fillStyle = "#047857";
    ctx.font = "700 15px system-ui, -apple-system, sans-serif";
    ctx.fillText("Change Returned", padX, y);
    ctx.textAlign = "right";
    ctx.font = "700 15px ui-monospace, SFMono-Regular, monospace";
    ctx.fillText(fmtMoney(data.changeDue, data.currency), width - padX, y);
  }

  y += 28;
  drawDashed(y);
  y += 36;

  ctx.textAlign = "center";
  ctx.fillStyle = "#475569";
  ctx.font = "600 16px system-ui, -apple-system, sans-serif";
  ctx.fillText(data.footerMessage || `Thank you for ordering with ${data.cafeName}!`, width / 2, y);

  const link = document.createElement("a");
  link.download = `${data.cafeName.toLowerCase().replace(/\s+/g, "-")}-receipt-${data.orderNumber}.png`;
  link.href = canvas.toDataURL("image/png");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function CustomerReceiptCard({
  receipt,
  compact = false,
}: {
  receipt: DigitalReceiptData;
  compact?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formatReceiptPlainText(receipt));
      setCopied(true);
      toast.success("Digital receipt copied!");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy receipt automatically.");
    }
  }

  async function handleShare() {
    const text = formatReceiptPlainText(receipt);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${receipt.cafeName} Receipt — Order #${receipt.orderNumber}`,
          text,
        });
        return;
      } catch {
        // User cancelled or share unavailable — fall back to copy
      }
    }
    await handleCopy();
  }

  function handleDownload() {
    downloadReceiptPng(receipt);
    toast.success(`Saved receipt #${receipt.orderNumber} image`);
  }

  const smsHref = receipt.customerPhone
    ? `sms:${receipt.customerPhone}?body=${encodeURIComponent(formatReceiptPlainText(receipt))}`
    : null;

  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white text-[#0B1B3B]">
      {/* Brand Accent Bar */}
      <div className="h-1.5 w-full bg-[#0057FF]" />

      <div className={compact ? "space-y-3 p-4" : "space-y-4 p-5"}>
        <div className="text-center">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#0057FF]">
            <Receipt className="size-3.5" />
            Official Digital Receipt
          </p>
          <p className="mt-1 text-base font-extrabold tracking-tight text-[#0B1B3B]">
            {receipt.cafeName}
          </p>
          <p className="mt-0.5 font-mono text-2xl font-extrabold tabular-nums text-[#0B1B3B]">
            Order #{receipt.orderNumber}
          </p>
          <p className="mt-1 text-xs text-[#64748B]">
            {receipt.dateLabel} · {receipt.paymentLabel}
            {receipt.channelLabel ? ` · ${receipt.channelLabel}` : ""}
          </p>
          {receipt.customerName || receipt.pickupEstimate ? (
            <p className="mt-0.5 text-xs text-[#64748B]">
              {receipt.customerName ? `Customer: ${receipt.customerName}` : ""}
              {receipt.customerName && receipt.pickupEstimate ? " · " : ""}
              {receipt.pickupEstimate ? `Est. ${receipt.pickupEstimate}` : ""}
            </p>
          ) : null}
        </div>

        {/* Itemized List */}
        <ul className="divide-y divide-dashed divide-[#CBD5E1] border-y border-dashed border-[#CBD5E1] py-1">
          {receipt.lines.map((l, idx) => (
            <li key={idx} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-[#0B1B3B]">
                  <span className="font-mono">{l.qty}×</span> {l.name}
                </p>
                {l.specs ? <p className="text-xs text-[#64748B]">{l.specs}</p> : null}
              </div>
              <span className="shrink-0 font-mono text-sm font-semibold tabular-nums text-[#0B1B3B]">
                {fmtMoney(l.qty * l.unitPrice, receipt.currency)}
              </span>
            </li>
          ))}
        </ul>

        {/* Totals */}
        <div className="space-y-1 text-sm">
          {receipt.subtotal !== undefined && receipt.discountAmount ? (
            <div className="flex justify-between text-xs text-[#64748B] tabular-nums">
              <span>Subtotal</span>
              <span className="font-mono">{fmtMoney(receipt.subtotal, receipt.currency)}</span>
            </div>
          ) : null}
          {receipt.discountAmount ? (
            <div className="flex justify-between text-xs font-semibold text-emerald-700 tabular-nums">
              <span>{receipt.discountLabel ?? "Discount"}</span>
              <span className="font-mono">
                -{fmtMoney(receipt.discountAmount, receipt.currency)}
              </span>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between pt-1">
            <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
              Total Paid
            </span>
            <span className="font-mono text-xl font-extrabold tabular-nums text-[#0057FF]">
              {fmtMoney(receipt.total, receipt.currency)}
            </span>
          </div>
          {receipt.cashReceived !== undefined ? (
            <div className="flex justify-between text-xs text-[#64748B] tabular-nums">
              <span>Cash Received</span>
              <span className="font-mono">{fmtMoney(receipt.cashReceived, receipt.currency)}</span>
            </div>
          ) : null}
          {receipt.changeDue !== undefined ? (
            <div className="flex justify-between text-xs font-bold text-emerald-700 tabular-nums">
              <span>Change Returned</span>
              <span className="font-mono">{fmtMoney(receipt.changeDue, receipt.currency)}</span>
            </div>
          ) : null}
        </div>

        {/* Custom Footer Message */}
        <p className="border-t border-dashed border-[#CBD5E1] pt-3 text-center text-xs font-medium text-[#64748B]">
          {receipt.footerMessage}
        </p>

        {/* Actions: Save PNG, Share/Copy, SMS, Print */}
        <div className="grid grid-cols-2 gap-2 pt-1 sm:flex sm:flex-wrap">
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#0057FF] px-3 text-xs font-bold text-white whitespace-nowrap hover:opacity-95"
          >
            <Download className="size-3.5" />
            Save Receipt
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#0B1B3B] whitespace-nowrap hover:bg-[#F8FAFC]"
          >
            {copied ? (
              <Check className="size-3.5 text-emerald-600" />
            ) : (
              <Share2 className="size-3.5 text-[#0057FF]" />
            )}
            {copied ? "Copied!" : "Share / Copy"}
          </button>
          {smsHref ? (
            <a
              href={smsHref}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-[#FFD400] px-3 text-xs font-bold text-[#0B1B3B] whitespace-nowrap hover:opacity-95"
            >
              <MessageSquare className="size-3.5" />
              SMS Receipt
            </a>
          ) : (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#0B1B3B] whitespace-nowrap hover:bg-[#F8FAFC]"
            >
              <Copy className="size-3.5" />
              Copy Text
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined") window.print();
            }}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#0B1B3B] whitespace-nowrap hover:bg-[#F8FAFC]"
            aria-label="Print receipt"
          >
            <Printer className="size-3.5" />
            Print
          </button>
        </div>
      </div>
    </div>
  );
}
