import { useServerFn } from "@tanstack/react-start";
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  Check,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ImagePlus,
  Landmark,
  Plus,
  QrCode,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { prepareReceiptImage } from "@/components/staff/photo-upload";
import {
  resolvePaymentMethods,
  sanitizeHttpUrl,
  type CafeSettings,
  type PaymentMethodConfig,
  type PaymentMethodKind,
} from "@/lib/shop";
import { uploadHeroBannerAsset } from "@/lib/shop.functions";

const KIND_OPTIONS: Array<{ value: PaymentMethodKind; label: string }> = [
  { value: "ewallet", label: "E-Wallet" },
  { value: "bank", label: "Digital Bank" },
  { value: "cash", label: "Cash" },
  { value: "card", label: "Card" },
];

const ACCENT_PRESETS = [
  { label: "GCash Blue", hex: "#007DFE" },
  { label: "Maya Green", hex: "#00B14F" },
  { label: "MariBank Orange", hex: "#EA580C" },
  { label: "GoTyme Sky", hex: "#0EA5E9" },
  { label: "BPI Red", hex: "#B91C1C" },
  { label: "BDO Blue", hex: "#0033A0" },
  { label: "Royal Blue", hex: "#0057FF" },
  { label: "Navy", hex: "#0B1B3B" },
] as const;

const QUICK_ADD_PRESETS: Array<{
  id: string;
  name: string;
  kind: PaymentMethodKind;
  accentColor: string;
  instructions: string;
}> = [
  {
    id: "qrph",
    name: "QRPh",
    kind: "ewallet",
    accentColor: "#0057FF",
    instructions: "Scan QRPh with any Philippine bank or e-wallet app.",
  },
  {
    id: "bpi",
    name: "BPI",
    kind: "bank",
    accentColor: "#B91C1C",
    instructions: "Transfer via BPI app or InstaPay QR.",
  },
  {
    id: "bdo",
    name: "BDO",
    kind: "bank",
    accentColor: "#0033A0",
    instructions: "Transfer via BDO Online / BDO Pay.",
  },
  {
    id: "unionbank",
    name: "UnionBank",
    kind: "bank",
    accentColor: "#F97316",
    instructions: "Transfer via UnionBank Online or InstaPay.",
  },
  {
    id: "seabank",
    name: "SeaBank",
    kind: "bank",
    accentColor: "#EA580C",
    instructions: "Transfer via SeaBank / InstaPay QR.",
  },
];

function slugifyId(name: string, existingIds: Set<string>): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "payment";
  if (!existingIds.has(base)) return base;
  let i = 2;
  while (existingIds.has(`${base}-${i}`)) i += 1;
  return `${base}-${i}`;
}

export function PaymentKindIcon({
  kind,
  className = "size-4",
}: {
  kind: PaymentMethodKind;
  className?: string;
}) {
  if (kind === "cash") return <Banknote className={className} />;
  if (kind === "card") return <CreditCard className={className} />;
  if (kind === "bank") return <Landmark className={className} />;
  return <Smartphone className={className} />;
}

interface PaymentMethodsManagerProps {
  settings: CafeSettings;
  busy: boolean;
  onSaveSettings: (patch: Partial<CafeSettings>) => Promise<unknown>;
}

export function PaymentMethodsManager({
  settings,
  busy,
  onSaveSettings,
}: PaymentMethodsManagerProps) {
  const callUploadAsset = useServerFn(uploadHeroBannerAsset);
  const [methods, setMethods] = useState<PaymentMethodConfig[]>(() =>
    resolvePaymentMethods(settings),
  );
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [uploadingForId, setUploadingForId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetIdRef = useRef<string | null>(null);

  useEffect(() => {
    setMethods(resolvePaymentMethods(settings));
    setDirty(false);
  }, [settings]);

  function updateMethod(id: string, patch: Partial<PaymentMethodConfig>) {
    setMethods((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    setDirty(true);
  }

  function moveMethod(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= methods.length) return;
    setMethods((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      if (moved) next.splice(target, 0, moved);
      return next;
    });
    setDirty(true);
  }

  function removeMethod(id: string) {
    if (methods.length <= 1) {
      toast.error("Keep at least one payment method.");
      return;
    }
    setMethods((prev) => prev.filter((m) => m.id !== id));
    if (expandedId === id) setExpandedId(null);
    setDirty(true);
  }

  function addPresetOrCustom(preset?: (typeof QUICK_ADD_PRESETS)[number]) {
    const existingIds = new Set(methods.map((m) => m.id));
    const name = preset ? preset.name : "New Digital Bank";
    const id = preset && !existingIds.has(preset.id) ? preset.id : slugifyId(name, existingIds);
    const created: PaymentMethodConfig = {
      id,
      name,
      kind: preset?.kind ?? "bank",
      enabledOnline: true,
      enabledPos: true,
      accountName: settings.cafeName || null,
      accountNumber: null,
      qrDataUrl: null,
      paymentUrl: null,
      instructions: preset?.instructions ?? "Transfer via InstaPay or scan QR code.",
      accentColor: preset?.accentColor ?? "#0057FF",
    };
    setMethods((prev) => [...prev, created]);
    setExpandedId(id);
    setDirty(true);
  }

  async function handleQrFileChange(file: File | null) {
    const targetId = uploadTargetIdRef.current;
    if (!file || !targetId) return;
    setUploadingForId(targetId);
    try {
      const prepared = await prepareReceiptImage(file);
      const uploaded = await callUploadAsset({
        data: { variant: "payment-qr", dataUrl: prepared },
      });
      updateMethod(targetId, { qrDataUrl: uploaded.url });
      toast.success("QR code uploaded! Click Save Payment Methods to publish.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload QR code.");
    } finally {
      setUploadingForId(null);
      uploadTargetIdRef.current = null;
    }
  }

  async function handleSave() {
    for (const m of methods) {
      if (!m.name.trim()) {
        toast.error("Every payment method must have a name.");
        setExpandedId(m.id);
        return;
      }
      if (m.paymentUrl && m.paymentUrl.trim() && !sanitizeHttpUrl(m.paymentUrl)) {
        toast.error(`${m.name}: Payment link must start with https:// or http://.`);
        setExpandedId(m.id);
        return;
      }
    }
    const onlineEnabled = methods.some((m) => m.enabledOnline);
    const posEnabled = methods.some((m) => m.enabledPos);
    if (!onlineEnabled) {
      toast.error("Enable at least one payment method for Online Checkout.");
      return;
    }
    if (!posEnabled) {
      toast.error("Enable at least one payment method for POS / Till.");
      return;
    }

    const cleaned: PaymentMethodConfig[] = methods.map((m) => ({
      ...m,
      name: m.name.trim(),
      accountName: m.accountName?.trim() || null,
      accountNumber: m.accountNumber?.trim() || null,
      paymentUrl: m.paymentUrl?.trim() ? sanitizeHttpUrl(m.paymentUrl) : null,
      instructions: m.instructions?.trim() || null,
      accentColor: m.accentColor?.trim() || null,
    }));

    await onSaveSettings({ paymentMethods: cleaned });
    setDirty(false);
    toast.success("Payment methods saved and live!");
  }

  const existingIds = new Set(methods.map((m) => m.id));
  const availableQuickAdds = QUICK_ADD_PRESETS.filter((p) => !existingIds.has(p.id));

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          void handleQrFileChange(f);
          e.target.value = "";
        }}
      />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Wallet className="mt-0.5 size-5 shrink-0 text-[#0057FF]" />
          <div>
            <h2 className="text-lg font-bold text-[#0B1B3B]">
              Payment Methods &amp; Digital Banks
            </h2>
            <p className="text-xs text-[#64748B]">
              Accept GCash, Maya, MariBank, GoTyme, or any custom digital bank with its own account
              number and QR code.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => addPresetOrCustom()}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#0057FF] px-4 text-xs font-bold text-white whitespace-nowrap hover:opacity-95"
        >
          <Plus className="size-3.5" />
          Add Payment Method
        </button>
      </div>

      {/* Quick-Add Popular PH Banks */}
      {availableQuickAdds.length > 0 ? (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-[#64748B]">Quick add:</span>
          {availableQuickAdds.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => addPresetOrCustom(preset)}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-[11px] font-semibold text-[#0B1B3B] transition-colors hover:border-[#0057FF] hover:text-[#0057FF]"
            >
              <Plus className="size-3" />
              {preset.name}
            </button>
          ))}
        </div>
      ) : null}

      {/* Configured Methods List */}
      <div className="mt-4 space-y-2.5">
        {methods.map((method, index) => {
          const isOpen = expandedId === method.id;
          const isDigital = method.kind === "ewallet" || method.kind === "bank";
          const needsDetails = isDigital && !method.accountNumber && !method.qrDataUrl;
          const accent = method.accentColor || "#0057FF";

          return (
            <div
              key={method.id}
              className={`overflow-hidden rounded-xl border transition-colors ${
                isOpen ? "border-[#0057FF]/50 bg-[#F8FAFC]/60" : "border-[#E2E8F0] bg-white"
              }`}
            >
              {/* Summary Row */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3">
                <button
                  type="button"
                  onClick={() => setExpandedId(isOpen ? null : method.id)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-xl text-white shadow-2xs"
                    style={{
                      backgroundColor: accent,
                      color: method.kind === "cash" ? "#0B1B3B" : "#FFFFFF",
                    }}
                  >
                    <PaymentKindIcon kind={method.kind} className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-bold text-[#0B1B3B]">
                        {method.name}
                      </span>
                      <span className="rounded-md bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                        {KIND_OPTIONS.find((k) => k.value === method.kind)?.label ?? method.kind}
                      </span>
                      {method.qrDataUrl ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                          <QrCode className="size-2.5" />
                          QR ready
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[#64748B]">
                      {method.accountNumber ? (
                        <span className="font-mono font-medium text-[#0B1B3B]">
                          {method.accountNumber}
                          {method.accountName ? ` · ${method.accountName}` : ""}
                        </span>
                      ) : needsDetails ? (
                        <span className="text-amber-700">
                          Tap Edit to add account number or QR code
                        </span>
                      ) : (
                        method.instructions || "Counter payment"
                      )}
                    </p>
                  </div>
                </button>

                {/* Channel Toggles + Controls */}
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0B1B3B]">
                    <input
                      type="checkbox"
                      checked={method.enabledOnline}
                      onChange={(e) => updateMethod(method.id, { enabledOnline: e.target.checked })}
                      className="size-3.5 rounded accent-[#0057FF]"
                    />
                    Online
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0B1B3B]">
                    <input
                      type="checkbox"
                      checked={method.enabledPos}
                      onChange={(e) => updateMethod(method.id, { enabledPos: e.target.checked })}
                      className="size-3.5 rounded accent-[#0057FF]"
                    />
                    POS
                  </label>

                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={index === 0}
                      onClick={() => moveMethod(index, -1)}
                      aria-label={`Move ${method.name} up`}
                      className="flex size-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0B1B3B] disabled:opacity-30"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={index === methods.length - 1}
                      onClick={() => moveMethod(index, 1)}
                      aria-label={`Move ${method.name} down`}
                      className="flex size-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0B1B3B] disabled:opacity-30"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : method.id)}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#0B1B3B] hover:border-[#0057FF] hover:text-[#0057FF]"
                    >
                      {isOpen ? (
                        <>
                          Done
                          <ChevronUp className="size-3.5" />
                        </>
                      ) : (
                        <>
                          Edit
                          <ChevronDown className="size-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Expanded Editor */}
              {isOpen ? (
                <div className="space-y-4 border-t border-[#E2E8F0] bg-white p-4">
                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#64748B]">Display Name</label>
                      <input
                        type="text"
                        maxLength={50}
                        value={method.name}
                        onChange={(e) => updateMethod(method.id, { name: e.target.value })}
                        placeholder="e.g. MariBank, GoTyme, Maya"
                        className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#64748B]">Payment Type</label>
                      <select
                        value={method.kind}
                        onChange={(e) =>
                          updateMethod(method.id, {
                            kind: e.target.value as PaymentMethodKind,
                          })
                        }
                        className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-medium text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                      >
                        {KIND_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isDigital ? (
                    <>
                      <div className="grid gap-3.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#64748B]">
                            Account Holder Name
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={method.accountName ?? ""}
                            onChange={(e) =>
                              updateMethod(method.id, { accountName: e.target.value })
                            }
                            placeholder={settings.cafeName || "Account name"}
                            className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#64748B]">
                            Account / Mobile Number
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={method.accountNumber ?? ""}
                            onChange={(e) =>
                              updateMethod(method.id, { accountNumber: e.target.value })
                            }
                            placeholder="0917 123 4567 or bank account #"
                            className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 font-mono text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* QR Code Uploader */}
                      <div className="space-y-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-[#0B1B3B]">
                              {method.name} QR Code
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              Shown to customers on checkout &amp; order payment screen.
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {method.qrDataUrl ? (
                              <button
                                type="button"
                                onClick={() => updateMethod(method.id, { qrDataUrl: null })}
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                              >
                                <X className="size-3.5" />
                                Remove QR
                              </button>
                            ) : null}
                            <button
                              type="button"
                              disabled={uploadingForId === method.id}
                              onClick={() => {
                                uploadTargetIdRef.current = method.id;
                                fileInputRef.current?.click();
                              }}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0057FF] px-3 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
                            >
                              <ImagePlus className="size-3.5" />
                              {uploadingForId === method.id
                                ? "Uploading…"
                                : method.qrDataUrl
                                  ? "Replace QR"
                                  : "Upload QR"}
                            </button>
                          </div>
                        </div>
                        {method.qrDataUrl ? (
                          <div className="flex items-center gap-3 pt-1">
                            <img
                              src={method.qrDataUrl}
                              alt={`${method.name} QR code`}
                              className="size-24 rounded-lg border border-[#E2E8F0] bg-white object-contain p-1"
                            />
                            <p className="text-xs text-[#64748B]">
                              Customers can scan or download this QR directly from their order
                              tracker.
                            </p>
                          </div>
                        ) : null}
                      </div>

                      <div className="grid gap-3.5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#64748B]">
                            Direct Payment Link (optional)
                          </label>
                          <input
                            type="url"
                            maxLength={500}
                            value={method.paymentUrl ?? ""}
                            onChange={(e) =>
                              updateMethod(method.id, { paymentUrl: e.target.value })
                            }
                            placeholder="https://..."
                            className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-[#64748B]">
                            Customer Note (optional)
                          </label>
                          <input
                            type="text"
                            maxLength={180}
                            value={method.instructions ?? ""}
                            onChange={(e) =>
                              updateMethod(method.id, { instructions: e.target.value })
                            }
                            placeholder="e.g. InstaPay / QRPh accepted"
                            className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                          />
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-[#64748B]">
                        Customer Note (optional)
                      </label>
                      <input
                        type="text"
                        maxLength={180}
                        value={method.instructions ?? ""}
                        onChange={(e) => updateMethod(method.id, { instructions: e.target.value })}
                        placeholder="e.g. Pay at counter upon pickup"
                        className="h-10 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Color Swatch Picker + Delete */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-1 text-xs font-semibold text-[#64748B]">
                        Badge color:
                      </span>
                      {ACCENT_PRESETS.map((swatch) => {
                        const selected = accent.toLowerCase() === swatch.hex.toLowerCase();
                        return (
                          <button
                            key={swatch.hex}
                            type="button"
                            title={swatch.label}
                            onClick={() => updateMethod(method.id, { accentColor: swatch.hex })}
                            className={`flex size-6 items-center justify-center rounded-full border-2 transition-transform ${
                              selected ? "scale-110 border-[#0B1B3B]" : "border-white shadow-xs"
                            }`}
                            style={{ backgroundColor: swatch.hex }}
                          >
                            {selected ? <Check className="size-3 text-white" /> : null}
                          </button>
                        );
                      })}
                    </div>

                    {method.id !== "cash" ? (
                      <button
                        type="button"
                        onClick={() => removeMethod(method.id)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="size-3.5" />
                        Remove
                      </button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {/* Save Action Footer */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
        <p className="text-xs text-[#64748B]">
          {dirty
            ? "You have unsaved changes to your payment methods."
            : "Active methods sync live to Online Checkout, POS Till, and Dashboard reports."}
        </p>
        <button
          type="button"
          disabled={busy || uploadingForId !== null || !dirty}
          onClick={() => void handleSave()}
          className="h-11 rounded-xl bg-[#0057FF] px-6 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-45"
        >
          Save Payment Methods
        </button>
      </div>
    </section>
  );
}
