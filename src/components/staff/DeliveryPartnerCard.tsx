import { useServerFn } from "@tanstack/react-start";
import { Bike, CheckCircle2, LocateFixed, MapPin, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import {
  DELIVERY_FEE_MODES,
  LALAMOVE_VEHICLES,
  VEHICLE_LABELS,
  resolveDeliverySettings,
  type DeliveryFeeMode,
  type DeliverySettings,
  type LalamoveVehicleType,
} from "@/lib/delivery";
import { extractCoordsFromText, requestCurrentGeoPosition } from "@/lib/geolocation";
import type { CafeSettings } from "@/lib/shop";
import { geocodeDeliveryLocation } from "@/lib/shop.functions";

export interface LalamoveApiStatus {
  configured: boolean;
  env: "sandbox" | "production";
  market: string;
}

interface DeliveryPartnerCardProps {
  settings: CafeSettings;
  busy: boolean;
  lalamoveApiStatus?: LalamoveApiStatus | undefined;
  onSaveSettings: (patch: Partial<CafeSettings>) => Promise<unknown>;
}

const FEE_MODE_COPY: Record<DeliveryFeeMode, { label: string; description: string }> = {
  customer_pays_rider: {
    label: "Customer pays Lalamove rider",
    description:
      "Customer pays for drinks online and settles the Lalamove rider fare directly on drop-off.",
  },
  flat: {
    label: "Flat store delivery fee",
    description:
      "Adds a fixed delivery fee to the customer's cafe order total so you can book Lalamove upfront.",
  },
  lalamove_api: {
    label: "Live Lalamove API quote",
    description:
      "Fetches live Lalamove fare quotes at checkout (falls back to flat fee if API keys are not set).",
  },
};

export function DeliveryPartnerCard({
  settings,
  busy,
  lalamoveApiStatus,
  onSaveSettings,
}: DeliveryPartnerCardProps) {
  const resolved = resolveDeliverySettings(settings.delivery);
  const [draft, setDraft] = useState<DeliverySettings>(resolved);
  const [dirty, setDirty] = useState(false);
  const [locating, setLocating] = useState(false);
  const callGeocode = useServerFn(geocodeDeliveryLocation);

  useEffect(() => {
    setDraft(resolveDeliverySettings(settings.delivery));
    setDirty(false);
  }, [settings.delivery]);

  function patchDraft(patch: Partial<DeliverySettings>) {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }

  async function handleUseStoreGps() {
    setLocating(true);
    try {
      const trimmedAddress = draft.pickupAddress.trim();
      const parsedFromInput = extractCoordsFromText(trimmedAddress);
      if (parsedFromInput) {
        patchDraft({
          pickupLat: parsedFromInput.lat,
          pickupLng: parsedFromInput.lng,
        });
        toast.success("Pinned store coordinates from your map link!");
        return;
      }

      const geo = await requestCurrentGeoPosition();
      if (geo.ok) {
        const patch: Partial<DeliverySettings> = {
          pickupLat: geo.coords.lat,
          pickupLng: geo.coords.lng,
        };
        if (!trimmedAddress) {
          const rev = await callGeocode({
            data: { mode: "reverse", lat: geo.coords.lat, lng: geo.coords.lng },
          }).catch(() => null);
          if (rev?.ok) {
            patch.pickupAddress = rev.address;
          }
        }
        patchDraft(patch);
        toast.success("Store GPS coordinates pinned for Lalamove pickup!");
        return;
      }

      if (trimmedAddress.length >= 3) {
        const fwd = await callGeocode({
          data: { mode: "forward", address: trimmedAddress },
        }).catch(() => null);
        if (fwd?.ok) {
          patchDraft({
            pickupLat: fwd.lat,
            pickupLng: fwd.lng,
          });
          toast.success("Pinned store coordinates from your pickup address!");
          return;
        }
      }

      toast.error(geo.message);
    } finally {
      setLocating(false);
    }
  }

  async function handleSave() {
    const cleaned: DeliverySettings = {
      ...draft,
      flatFee: Math.max(0, Math.min(5_000, Math.round(Number(draft.flatFee) || 0))),
      freeDeliveryMinimum: Math.max(
        0,
        Math.min(50_000, Math.round(Number(draft.freeDeliveryMinimum) || 0)),
      ),
      minimumOrderAmount: Math.max(
        0,
        Math.min(50_000, Math.round(Number(draft.minimumOrderAmount) || 0)),
      ),
      pickupAddress: draft.pickupAddress.trim(),
      pickupContactName: draft.pickupContactName.trim(),
      pickupContactPhone: draft.pickupContactPhone.trim(),
      pickupNotes: draft.pickupNotes.trim(),
      serviceAreaNote: draft.serviceAreaNote.trim(),
    };
    await onSaveSettings({ delivery: cleaned });
    setDirty(false);
    toast.success("Lalamove delivery partner settings saved!");
  }

  const currency = settings.currency || "₱";
  const apiConnected = Boolean(lalamoveApiStatus?.configured);

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF4ED] text-[#F26722]">
            <Bike className="size-4.5" />
          </span>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#0B1B3B]">Delivery Partner · Lalamove</h2>
            <p className="text-sm text-[#64748B]">
              Let customers order delivery via Lalamove right from your storefront checkout and
              dispatch riders straight from Staff Orders.
            </p>
          </div>
        </div>
      </div>

      {/* Mode / Server Connection Summary */}
      <div
        className={`mt-4 flex flex-wrap items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs ${
          apiConnected
            ? "border-emerald-200 bg-emerald-50/70 text-emerald-950"
            : "border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]"
        }`}
      >
        {apiConnected ? (
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
        ) : (
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#0057FF]" />
        )}
        <div className="space-y-0.5 leading-relaxed">
          {apiConnected ? (
            <>
              <p className="font-bold text-emerald-900">
                Live Lalamove API connected ({lalamoveApiStatus?.env} · {lalamoveApiStatus?.market})
              </p>
              <p className="text-emerald-800/90">
                1-click rider booking, live fare quotes, and automated rider status refresh are
                enabled in Staff Orders.
              </p>
            </>
          ) : (
            <>
              <p className="font-bold text-[#0B1B3B]">
                Direct Booking Mode active — works right now with zero API keys
              </p>
              <p>
                Copy formatted pickup &amp; drop-off details to book in Lalamove Web and paste the
                tracking link onto any order. Add{" "}
                <code className="font-mono text-[11px] font-semibold text-[#0B1B3B]">
                  LALAMOVE_API_KEY
                </code>{" "}
                and{" "}
                <code className="font-mono text-[11px] font-semibold text-[#0B1B3B]">
                  LALAMOVE_API_SECRET
                </code>{" "}
                in your server environment to enable 1-click API booking.
              </p>
            </>
          )}
        </div>
      </div>

      <div className="mt-5 space-y-5">
        {/* Enable Toggle */}
        <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
          <div>
            <p className="text-sm font-bold text-[#0B1B3B]">
              Enable Lalamove Delivery on storefront
            </p>
            <p className="text-xs text-[#64748B]">
              Shows a &ldquo;Lalamove Delivery&rdquo; option alongside Counter Pickup at checkout.
            </p>
          </div>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => patchDraft({ enabled: e.target.checked })}
            className="size-5 shrink-0 rounded border-[#CBD5E1] accent-[#F26722]"
          />
        </label>

        {/* Fee Mode Selection */}
        <div className="space-y-2">
          <p className="text-xs font-bold text-[#0B1B3B]">Delivery Fee Setup</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {DELIVERY_FEE_MODES.map((mode) => {
              const selected = draft.feeMode === mode;
              const meta = FEE_MODE_COPY[mode];
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => patchDraft({ feeMode: mode })}
                  className={`flex flex-col rounded-xl border p-3 text-left transition-colors ${
                    selected
                      ? "border-[#F26722] bg-[#FFF4ED]/70 text-[#0B1B3B]"
                      : "border-[#E2E8F0] bg-white text-[#0B1B3B] hover:border-[#CBD5E1]"
                  }`}
                >
                  <span className="text-xs font-bold">{meta.label}</span>
                  <span className="mt-1 text-[11px] leading-snug text-[#64748B]">
                    {meta.description}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Numeric Rules & Vehicle */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">Flat Fee ({currency})</label>
            <input
              type="number"
              min={0}
              max={5000}
              step={1}
              value={draft.flatFee}
              onChange={(e) => patchDraft({ flatFee: Number(e.target.value) || 0 })}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-semibold tabular-nums text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">
              Free Delivery Min ({currency})
            </label>
            <input
              type="number"
              min={0}
              max={50000}
              step={10}
              value={draft.freeDeliveryMinimum}
              onChange={(e) => patchDraft({ freeDeliveryMinimum: Number(e.target.value) || 0 })}
              placeholder="0 = off"
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-semibold tabular-nums text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">
              Minimum Order ({currency})
            </label>
            <input
              type="number"
              min={0}
              max={50000}
              step={10}
              value={draft.minimumOrderAmount}
              onChange={(e) => patchDraft({ minimumOrderAmount: Number(e.target.value) || 0 })}
              placeholder="0 = no min"
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm font-semibold tabular-nums text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#64748B]">Default Vehicle</label>
            <select
              value={draft.vehicleType}
              onChange={(e) => patchDraft({ vehicleType: e.target.value as LalamoveVehicleType })}
              className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3 text-sm font-semibold text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
            >
              {LALAMOVE_VEHICLES.map((v) => (
                <option key={v} value={v}>
                  {VEHICLE_LABELS[v]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Store Pickup Details */}
        <div className="space-y-3 border-t border-[#E2E8F0] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <MapPin className="size-4 text-[#F26722]" />
              <p className="text-xs font-bold text-[#0B1B3B]">
                Cafe Pickup Details (for Lalamove Riders)
              </p>
            </div>
            <button
              type="button"
              disabled={busy || locating}
              onClick={() => void handleUseStoreGps()}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-bold text-[#0B1B3B] whitespace-nowrap transition-colors hover:border-[#0057FF] hover:text-[#0057FF] disabled:opacity-50"
            >
              <LocateFixed className="size-3.5 text-[#0057FF]" />
              {locating ? "Pinning GPS…" : "Use Store GPS"}
            </button>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-semibold text-[#64748B]">Store Pickup Address</label>
              <input
                type="text"
                maxLength={240}
                value={draft.pickupAddress}
                onChange={(e) => patchDraft({ pickupAddress: e.target.value })}
                placeholder="Complete cafe street address, barangay, city"
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#64748B]">Pickup Contact Name</label>
              <input
                type="text"
                maxLength={80}
                value={draft.pickupContactName}
                onChange={(e) => patchDraft({ pickupContactName: e.target.value })}
                placeholder={settings.cafeName || "Roxpresso Counter"}
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#64748B]">
                Pickup Contact Mobile (PH)
              </label>
              <input
                type="tel"
                maxLength={24}
                value={draft.pickupContactPhone}
                onChange={(e) => patchDraft({ pickupContactPhone: e.target.value })}
                placeholder="0917 123 4567"
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm tabular-nums text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#64748B]">
                Pickup Instructions for Rider
              </label>
              <input
                type="text"
                maxLength={240}
                value={draft.pickupNotes}
                onChange={(e) => patchDraft({ pickupNotes: e.target.value })}
                placeholder="Ask at the counter for Lalamove pickup."
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#64748B]">
                Service Area Note (shown to customers)
              </label>
              <input
                type="text"
                maxLength={160}
                value={draft.serviceAreaNote}
                onChange={(e) => patchDraft({ serviceAreaNote: e.target.value })}
                placeholder="On-demand delivery via Lalamove within nearby areas."
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 text-sm text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#64748B]">
                Store Latitude (optional, required for live API quotes)
              </label>
              <input
                type="number"
                step="0.000001"
                value={draft.pickupLat ?? ""}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  patchDraft({ pickupLat: val === "" ? null : Number(val) });
                }}
                placeholder="e.g. 14.554729"
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 font-mono text-xs tabular-nums text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-[#64748B]">
                Store Longitude (optional, required for live API quotes)
              </label>
              <input
                type="number"
                step="0.000001"
                value={draft.pickupLng ?? ""}
                onChange={(e) => {
                  const val = e.target.value.trim();
                  patchDraft({ pickupLng: val === "" ? null : Number(val) });
                }}
                placeholder="e.g. 121.024445"
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 font-mono text-xs tabular-nums text-[#0B1B3B] focus:border-[#0057FF] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Cash on Delivery toggle */}
        <label className="flex cursor-pointer items-center gap-3 pt-1">
          <input
            type="checkbox"
            checked={draft.allowCashOnDelivery}
            onChange={(e) => patchDraft({ allowCashOnDelivery: e.target.checked })}
            className="size-4.5 rounded border-[#CBD5E1] accent-[#0057FF]"
          />
          <div>
            <span className="text-sm font-semibold text-[#0B1B3B]">
              Allow Cash on Delivery for Lalamove orders
            </span>
            <p className="text-[11px] text-[#64748B]">
              Keep off to require GCash / Maya / Bank transfer before booking a rider.
            </p>
          </div>
        </label>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave()}
            className="h-11 rounded-xl bg-[#0057FF] px-6 text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-50"
          >
            {dirty ? "Save Delivery Settings *" : "Save Delivery Settings"}
          </button>
        </div>
      </div>
    </section>
  );
}
