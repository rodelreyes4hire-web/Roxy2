import { Link } from "@tanstack/react-router";
import { Check, Coffee, Gift, Pencil, Plus, RotateCcw, Sparkles, Star, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";

import { LoyaltyCard } from "@/components/LoyaltyCard";
import { PhilippinePhoneInput } from "@/components/PhilippinePhoneInput";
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
import { menuImages } from "@/lib/menu-images";
import type { SavedCustomerDetails } from "@/lib/order-storage";
import {
  DEFAULT_LOYALTY_SETTINGS,
  money,
  normalizePhoneDigits,
  phoneGroups,
  resolveMenuImage,
  rewardsAvailable,
  validatePhilippineMobile,
  type LoyaltyCustomer,
  type LoyaltySettings,
  type PreviousOrder,
  type ShopItem,
} from "@/lib/shop";

interface CustomerUtilityBarProps {
  savedDetails: SavedCustomerDetails | null;
  loyaltySettings?: LoyaltySettings | undefined;
  loyaltyCustomer: LoyaltyCustomer | null | undefined;
  loyaltyLoading?: boolean;
  stampModalOpen: boolean;
  onStampModalOpenChange: (open: boolean) => void;
  onLookupLoyalty: (normalizedPhone: string) => Promise<LoyaltyCustomer | null>;
  onSetPin: (
    phone: string,
    pin: string,
  ) => Promise<{ ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string }>;
  onGenerateClaimCode: (
    phone: string,
    pin: string,
  ) => Promise<
    | { ok: true; code: string; expiresAt: string; customer: LoyaltyCustomer }
    | { ok: false; reason: string }
  >;
  onSaveDetails: (details: { name: string; phone: string }) => void;
  onClearDetails: () => void;
  previousOrders: PreviousOrder[];
  loadingOrders?: boolean;
  currency: string;
  shopOpen: boolean;
  items?: ShopItem[] | undefined;
  onOrderAgain: (order: PreviousOrder) => void;
  onClearHistory: () => void;
  variant?: "default" | "bento-stamp" | undefined;
  hideOrderAgain?: boolean | undefined;
  renderDialogs?: boolean | undefined;
  editModalOpen?: boolean | undefined;
  onEditModalOpenChange?: ((open: boolean) => void) | undefined;
  showReviewsLink?: boolean | undefined;
}

export interface OrderAgainRowProps {
  previousOrders: PreviousOrder[];
  loadingOrders?: boolean | undefined;
  currency: string;
  shopOpen: boolean;
  items?: ShopItem[] | undefined;
  onOrderAgain: (order: PreviousOrder) => void;
  onClearHistory: () => void;
  className?: string | undefined;
}

function resolveOrderThumbnail(
  order: PreviousOrder,
  items: ShopItem[] | undefined,
): string | undefined {
  if (!items || items.length === 0) return undefined;
  for (const line of order.lines ?? []) {
    const match =
      (line.itemId ? items.find((i) => i.id === line.itemId) : undefined) ??
      items.find((i) => i.name.toLowerCase() === line.name.toLowerCase());
    if (match?.image) {
      const resolved = resolveMenuImage(match.image, menuImages);
      if (resolved) return resolved;
    }
  }
  return undefined;
}

export function OrderAgainRow({
  previousOrders,
  loadingOrders = false,
  currency,
  shopOpen,
  items,
  onOrderAgain,
  onClearHistory,
  className = "",
}: OrderAgainRowProps) {
  if (!loadingOrders && previousOrders.length === 0) return null;

  return (
    <section aria-label="Order again" className={`space-y-3 ${className}`}>
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-[#0052FF]/10 text-[#0052FF]">
            <RotateCcw className="size-3.5" aria-hidden />
          </span>
          <h2 className="font-display text-sm font-extrabold tracking-tight text-foreground sm:text-base">
            Order again
          </h2>
        </div>
        {previousOrders.length > 0 ? (
          <button
            type="button"
            onClick={onClearHistory}
            className="text-xs font-semibold text-[#0052FF] transition-colors hover:text-destructive"
          >
            Clear
          </button>
        ) : null}
      </div>

      {loadingOrders && previousOrders.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="hidden h-24 animate-pulse rounded-2xl border border-border bg-card sm:block" />
          <div className="hidden h-24 animate-pulse rounded-2xl border border-border bg-card lg:block" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {previousOrders.slice(0, 4).map((order) => {
            const orderLines = order.lines ?? [];
            const hasAvailableItems = orderLines.some((line) => line.available);
            const summary = orderLines
              .map((line) => {
                const mods = [line.size, ...(line.addons ?? [])].filter(Boolean).join(", ");
                return `${line.qty}× ${line.name}${mods ? ` (${mods})` : ""}`;
              })
              .join(" · ");
            const thumb = resolveOrderThumbnail(order, items);

            return (
              <article
                key={order.id}
                className="flex items-center gap-3 rounded-2xl border border-border/90 bg-card p-3 shadow-2xs transition-colors hover:border-[#0052FF]/35"
              >
                <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-[#EFF6FF]">
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={orderLines[0]?.name ?? `Order #${order.number}`}
                      referrerPolicy="no-referrer"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-[#0052FF]">
                      <Coffee className="size-6" aria-hidden />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="font-display truncate text-xs font-extrabold text-foreground sm:text-sm">
                    {summary}
                  </p>
                  <p className="text-[11px] font-medium text-muted-foreground">
                    Order #{order.number} ·{" "}
                    <span className="font-display font-extrabold tabular-nums text-[#0052FF]">
                      {money(hasAvailableItems ? order.currentTotal : order.total, currency)}
                    </span>
                  </p>
                  <button
                    type="button"
                    disabled={!shopOpen || !hasAvailableItems}
                    onClick={() => onOrderAgain(order)}
                    className="inline-flex h-7 items-center gap-1 rounded-full bg-[#FFD400] px-3 text-[11px] font-extrabold text-[#0B1B3B] shadow-2xs transition-transform hover:brightness-95 active:scale-95 disabled:opacity-50"
                  >
                    <Plus className="size-3" aria-hidden />
                    <span>{!hasAvailableItems ? "Unavailable" : "Order again"}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function firstNameOf(fullName?: string | null): string | null {
  const cleaned = fullName?.trim();
  if (!cleaned) return null;
  return cleaned.split(/\s+/)[0] ?? cleaned;
}

export function CustomerUtilityBar({
  savedDetails,
  loyaltySettings,
  loyaltyCustomer,
  loyaltyLoading = false,
  stampModalOpen,
  onStampModalOpenChange,
  onLookupLoyalty,
  onSetPin,
  onGenerateClaimCode,
  onSaveDetails,
  onClearDetails,
  previousOrders,
  loadingOrders = false,
  currency,
  shopOpen,
  items,
  onOrderAgain,
  onClearHistory,
  variant = "default",
  hideOrderAgain = false,
  renderDialogs = true,
  editModalOpen: controlledEditOpen,
  onEditModalOpenChange,
  showReviewsLink = true,
}: CustomerUtilityBarProps) {
  const loyaltyEnabled = Boolean(loyaltySettings?.enabled);
  const cfg = loyaltySettings ?? DEFAULT_LOYALTY_SETTINGS;
  const firstName = firstNameOf(savedDetails?.name);

  // Stamp card modal lookup state
  const [lookupPhone, setLookupPhone] = useState(savedDetails?.phone ?? "");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupBusy, setLookupBusy] = useState(false);
  const [modalCustomer, setModalCustomer] = useState<LoyaltyCustomer | null | undefined>(
    loyaltyCustomer,
  );

  // Edit details modal state (controlled or uncontrolled)
  const [internalEditOpen, setInternalEditOpen] = useState(false);
  const editModalOpen = controlledEditOpen ?? internalEditOpen;
  const setEditModalOpen = (next: boolean) => {
    setInternalEditOpen(next);
    onEditModalOpenChange?.(next);
  };
  const [editName, setEditName] = useState(savedDetails?.name ?? "");
  const [editPhone, setEditPhone] = useState(savedDetails?.phone ?? "");
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    setModalCustomer(loyaltyCustomer);
  }, [loyaltyCustomer]);

  useEffect(() => {
    if (savedDetails?.phone) {
      setLookupPhone((prev) => prev || savedDetails.phone);
    }
  }, [savedDetails?.phone]);

  useEffect(() => {
    if (editModalOpen) {
      setEditName(savedDetails?.name ?? "");
      setEditPhone(savedDetails?.phone ?? "");
      setEditError(null);
    }
  }, [editModalOpen, savedDetails?.name, savedDetails?.phone]);

  function openEditModal() {
    setEditName(savedDetails?.name ?? "");
    setEditPhone(savedDetails?.phone ?? "");
    setEditError(null);
    setEditModalOpen(true);
  }

  function handleSaveDetailsSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = editName.trim();
    if (trimmedName.length < 2) {
      setEditError("Enter your name (at least 2 characters).");
      return;
    }
    const phoneCheck = validatePhilippineMobile(editPhone);
    if (!phoneCheck.ok) {
      setEditError(phoneCheck.message);
      return;
    }
    setEditError(null);
    onSaveDetails({ name: trimmedName, phone: phoneCheck.normalized });
    setLookupPhone(phoneCheck.normalized);
    setEditModalOpen(false);
  }

  async function handleStampLookupSubmit(e: React.FormEvent) {
    e.preventDefault();
    const check = validatePhilippineMobile(lookupPhone);
    if (!check.ok) {
      setLookupError(check.message);
      return;
    }
    setLookupError(null);
    setLookupPhone(check.normalized);
    setLookupBusy(true);
    try {
      const result = await onLookupLoyalty(check.normalized);
      setModalCustomer(result);
    } finally {
      setLookupBusy(false);
    }
  }

  // Compute progress metrics for the slim bar
  const isStamps = cfg.mode === "stamps";
  const target = isStamps ? Math.max(1, cfg.stampsNeeded) : Math.max(1, cfg.pointsToRedeem);
  const activeCustomer = loyaltyCustomer ?? null;
  const freeRewards = activeCustomer ? rewardsAvailable(activeCustomer, cfg) : 0;
  const hasReward = freeRewards > 0;

  const currentProgress = activeCustomer
    ? isStamps
      ? hasReward
        ? target
        : activeCustomer.stamps % target
      : Math.min(target, activeCustomer.points)
    : 0;

  const remaining = Math.max(0, target - currentProgress);
  const progressPct = Math.min(100, Math.round((currentProgress / target) * 100));

  const headline = loyaltyEnabled
    ? firstName
      ? `Hi ${firstName} · ${currentProgress}/${target} ${isStamps ? "stamps" : "pts"}`
      : `${isStamps ? "Stamp Card" : "Rewards Points"} · ${currentProgress}/${target} ${isStamps ? "stamps" : "pts"}`
    : firstName
      ? `Hi ${firstName}`
      : "Save your pickup details";

  const subline = loyaltyEnabled
    ? loyaltyLoading
      ? "Checking your balance…"
      : hasReward
        ? `${freeRewards}× ${cfg.rewardLabel} ready to claim!`
        : activeCustomer
          ? isStamps
            ? `${remaining} ${remaining === 1 ? "stamp" : "stamps"} to free drink`
            : `${remaining} pts to ${cfg.rewardLabel}`
          : isStamps
            ? `${target} stamps for a ${cfg.rewardLabel}`
            : `Earn points toward a ${cfg.rewardLabel}`
    : savedDetails?.phone
      ? `${phoneGroups(savedDetails.phone)} · Faster checkout enabled`
      : "Pre-fill your name and mobile for one-tap checkout";

  const stampSlotCount = isStamps ? Math.max(4, Math.min(8, target)) : 8;
  const filledSlotCount = isStamps
    ? Math.min(stampSlotCount, currentProgress)
    : Math.round((progressPct / 100) * stampSlotCount);

  return (
    <div
      className={
        variant === "bento-stamp" ? "flex flex-1 flex-col" : "relative z-10 mt-4 space-y-3"
      }
    >
      {variant === "bento-stamp" ? (
        <section
          id="loyalty-section-desktop"
          aria-label="Customer rewards and saved details"
          className="flex flex-1 flex-col justify-between rounded-3xl border border-[#0052FF] bg-[#0052FF] p-5 text-white shadow-md shadow-[#0052FF]/20"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#FFD400] text-[#0B1B3B] shadow-xs">
                {hasReward ? (
                  <Sparkles className="size-4" aria-hidden />
                ) : (
                  <Gift className="size-4" aria-hidden />
                )}
              </span>
              <div className="min-w-0">
                <p className="font-display truncate text-sm font-extrabold tracking-tight text-white">
                  {headline}
                </p>
                <p className="truncate text-xs font-medium text-white/80">{subline}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={openEditModal}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25"
            >
              <Pencil className="size-3 text-[#FFD400]" aria-hidden />
              <span>Edit</span>
            </button>
          </div>

          {/* Stamp 2x4 Grid OR Points Progress Panel */}
          {loyaltyEnabled ? (
            isStamps ? (
              <div
                className="my-4 grid grid-cols-4 gap-2.5"
                role="progressbar"
                aria-valuenow={currentProgress}
                aria-valuemin={0}
                aria-valuemax={target}
                aria-label="Reward progress"
              >
                {Array.from({ length: stampSlotCount }).map((_, idx) => {
                  const filled = idx < filledSlotCount;
                  const isLastRewardSlot = idx === stampSlotCount - 1;
                  return (
                    <div
                      key={idx}
                      className={`flex aspect-square items-center justify-center rounded-full transition-colors ${
                        filled
                          ? "bg-[#FFD400] text-[#0B1B3B] shadow-xs"
                          : isLastRewardSlot
                            ? "border-2 border-dashed border-[#FFD400] bg-[#FFD400]/20 text-[#FFD400]"
                            : "border-2 border-dashed border-white/35 bg-white/10 text-white/75"
                      }`}
                    >
                      {filled ? (
                        isLastRewardSlot ? (
                          <Gift className="size-4" aria-hidden />
                        ) : (
                          <Check className="size-4 stroke-[2.75]" aria-hidden />
                        )
                      ) : isLastRewardSlot ? (
                        <Gift className="size-4" aria-hidden />
                      ) : (
                        <Coffee className="size-3.5 opacity-75" aria-hidden />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="my-4 space-y-3 rounded-2xl border border-white/20 bg-white/10 p-3.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1">
                    <span className="font-display text-3xl font-extrabold leading-none tabular-nums text-white">
                      {currentProgress}
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-white/75">
                      / {target} pts
                    </span>
                  </div>
                  <span className="rounded-full bg-[#FFD400] px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums text-[#0B1B3B]">
                    {hasReward ? "Ready!" : `${progressPct}%`}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="h-3 flex-1 overflow-hidden rounded-full bg-white/20 ring-1 ring-white/20"
                    role="progressbar"
                    aria-valuenow={currentProgress}
                    aria-valuemin={0}
                    aria-valuemax={target}
                    aria-label="Points reward progress"
                  >
                    <div
                      className="h-full rounded-full bg-[#FFD400] transition-all duration-300"
                      style={{ width: `${Math.max(progressPct, currentProgress > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                  <span
                    className={`flex size-7 shrink-0 items-center justify-center rounded-full border-2 ${
                      hasReward
                        ? "border-[#FFD400] bg-[#FFD400] text-[#0B1B3B] shadow-xs"
                        : "border-dashed border-[#FFD400] bg-[#FFD400]/20 text-[#FFD400]"
                    }`}
                    aria-hidden
                  >
                    <Gift className="size-3.5" />
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] font-semibold text-white/80">
                  <span>
                    1 pt per {currency}
                    {cfg.pointsPerPeso}
                  </span>
                  <span className="tabular-nums text-[#FFD400]">
                    {hasReward ? `${freeRewards}× ready` : `${remaining} pts left`}
                  </span>
                </div>
              </div>
            )
          ) : (
            <div className="my-4 rounded-2xl bg-white/10 px-4 py-5 text-center text-xs text-white/85">
              Save your name &amp; mobile for faster one-tap pickup checkout.
            </div>
          )}

          <div className="flex items-center gap-2">
            {loyaltyEnabled ? (
              <Button
                type="button"
                size="sm"
                onClick={() => onStampModalOpenChange(true)}
                className="h-10 flex-1 rounded-full bg-[#FFD400] text-xs font-extrabold text-[#0B1B3B] shadow-xs hover:bg-[#FFD400]/90"
              >
                <Gift className="size-3.5 text-[#0B1B3B]" aria-hidden />
                <span>
                  {hasReward
                    ? "Claim Free Reward"
                    : isStamps
                      ? "Open Stamp Card & QR"
                      : "Open Points Card & QR"}
                </span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={openEditModal}
                className="h-10 flex-1 rounded-full bg-[#FFD400] text-xs font-extrabold text-[#0B1B3B] shadow-xs hover:bg-[#FFD400]/90"
              >
                <Pencil className="size-3.5 text-[#0B1B3B]" aria-hidden />
                <span>Edit Pickup Details</span>
              </Button>
            )}
          </div>
          {showReviewsLink ? (
            <Link
              to="/reviews"
              className="mt-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-white/95 underline-offset-4 transition-colors hover:text-[#FFD400] hover:underline"
            >
              <Star className="size-3.5 text-[#FFD400]" aria-hidden />
              <span>Reviews &amp; Social Rewards</span>
            </Link>
          ) : null}
        </section>
      ) : (
        /* Royal-Blue Dominant Mobile Rewards Card (Stamps or Points) */
        <section
          id="loyalty-section"
          aria-label="Customer rewards and saved details"
          className="rounded-2xl border border-[#0052FF] bg-[#0052FF] px-4 py-3.5 text-white shadow-md shadow-[#0052FF]/20 sm:px-5 sm:py-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#FFD400] text-[#0B1B3B]">
                  {hasReward ? (
                    <Sparkles className="size-3.5" aria-hidden />
                  ) : (
                    <Gift className="size-3.5" aria-hidden />
                  )}
                </span>
                <p className="font-display truncate text-sm font-extrabold tracking-tight text-white sm:text-base">
                  {headline}
                </p>
              </div>
              <p className="mt-0.5 text-xs font-medium text-white/80">{subline}</p>
            </div>

            <button
              type="button"
              onClick={openEditModal}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-white/25 bg-white/15 px-3 text-xs font-semibold text-white transition-colors hover:bg-white/25"
            >
              <Pencil className="size-3 text-[#FFD400]" aria-hidden />
              <span>Edit</span>
            </button>
          </div>

          {loyaltyEnabled ? (
            <div className="mt-3 space-y-2.5">
              {isStamps ? (
                <button
                  type="button"
                  onClick={() => onStampModalOpenChange(true)}
                  aria-label="Stamp card"
                  className="block w-full text-left"
                >
                  <div
                    className="grid grid-cols-8 gap-1.5"
                    role="progressbar"
                    aria-valuenow={currentProgress}
                    aria-valuemin={0}
                    aria-valuemax={target}
                    aria-label="Reward progress"
                  >
                    {Array.from({ length: stampSlotCount }, (_, idx) => {
                      const isFilled = idx < filledSlotCount;
                      const isRewardSlot = idx === stampSlotCount - 1;
                      return (
                        <div
                          key={idx}
                          className={`flex aspect-square items-center justify-center rounded-full border-2 transition-all ${
                            isFilled
                              ? "border-[#FFD400] bg-[#FFD400] text-[#0B1B3B] shadow-xs"
                              : isRewardSlot
                                ? "border-dashed border-[#FFD400] bg-[#FFD400]/20 text-[#FFD400]"
                                : "border-dashed border-white/35 bg-white/10 text-white/80"
                          }`}
                        >
                          {isFilled ? (
                            <Check className="size-3.5 stroke-[3]" aria-hidden />
                          ) : isRewardSlot ? (
                            <Gift className="size-4" aria-hidden />
                          ) : (
                            <span className="font-display text-[11px] font-bold">{idx + 1}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onStampModalOpenChange(true)}
                  aria-label="Points card"
                  className="block w-full space-y-2 rounded-xl border border-white/20 bg-white/10 p-3 text-left transition-colors hover:bg-white/15"
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className="h-3.5 flex-1 overflow-hidden rounded-full bg-white/20 ring-1 ring-white/20"
                      role="progressbar"
                      aria-valuenow={currentProgress}
                      aria-valuemin={0}
                      aria-valuemax={target}
                      aria-label="Points reward progress"
                    >
                      <div
                        className="h-full rounded-full bg-[#FFD400] transition-all duration-300"
                        style={{
                          width: `${Math.max(progressPct, currentProgress > 0 ? 4 : 0)}%`,
                        }}
                      />
                    </div>
                    <span
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full border-2 ${
                        hasReward
                          ? "border-[#FFD400] bg-[#FFD400] text-[#0B1B3B] shadow-xs"
                          : "border-dashed border-[#FFD400] bg-[#FFD400]/20 text-[#FFD400]"
                      }`}
                      aria-hidden
                    >
                      <Gift className="size-4" />
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-semibold">
                    <span className="tabular-nums text-[#FFD400]">
                      {hasReward ? "Reward unlocked!" : `${progressPct}% of ${target} pts`}
                    </span>
                    <span className="text-white/80">
                      1 pt / {currency}
                      {cfg.pointsPerPeso} · Tap for QR
                    </span>
                  </div>
                </button>
              )}
            </div>
          ) : null}
          {showReviewsLink ? (
            <Link
              to="/reviews"
              className="mt-3 flex items-center justify-between border-t border-white/15 pt-2.5 text-xs font-semibold text-white/95 transition-colors hover:text-[#FFD400]"
            >
              <span className="inline-flex items-center gap-1.5">
                <Star className="size-3.5 text-[#FFD400]" aria-hidden />
                <span>Reviews &amp; Social Rewards</span>
              </span>
              <span className="text-[#FFD400]">Earn pts →</span>
            </Link>
          ) : null}
        </section>
      )}

      {/* Playful Order Again Strip with Product Thumbnails & Yellow Pill Buttons */}
      {!hideOrderAgain &&
      variant !== "bento-stamp" &&
      (loadingOrders || previousOrders.length > 0) ? (
        <section aria-label="Order again" className="space-y-2 pt-0.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex items-center gap-1.5">
              <h2 className="font-display text-sm font-extrabold tracking-tight text-foreground">
                Order again
              </h2>
              <RotateCcw className="size-3.5 text-[#0052FF]" aria-hidden />
            </div>
            {previousOrders.length > 0 ? (
              <button
                type="button"
                onClick={onClearHistory}
                className="text-xs font-semibold text-[#0052FF] transition-colors hover:text-destructive"
              >
                Clear
              </button>
            ) : null}
          </div>

          {loadingOrders && previousOrders.length === 0 ? (
            <div className="h-20 animate-pulse rounded-2xl border border-border bg-card" />
          ) : previousOrders.length === 1 ? (
            (() => {
              const order = previousOrders[0]!;
              const orderLines = order.lines ?? [];
              const hasAvailableItems = orderLines.some((line) => line.available);
              const summary = orderLines
                .map((line) => {
                  const mods = [line.size, ...(line.addons ?? [])].filter(Boolean).join(", ");
                  return `${line.qty}× ${line.name}${mods ? ` (${mods})` : ""}`;
                })
                .join(" · ");
              const thumb = resolveOrderThumbnail(order, items);

              return (
                <article className="flex items-center gap-3 rounded-2xl border border-border/90 bg-card p-3 shadow-2xs">
                  <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-[#EFF6FF]">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={orderLines[0]?.name ?? `Order #${order.number}`}
                        referrerPolicy="no-referrer"
                        className="size-full object-cover"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-[#0052FF]">
                        <Coffee className="size-6" aria-hidden />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-display truncate text-xs font-extrabold text-foreground">
                      {summary}
                    </p>
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Order #{order.number} ·{" "}
                      <span className="font-display font-extrabold tabular-nums text-[#0052FF]">
                        {money(hasAvailableItems ? order.currentTotal : order.total, currency)}
                      </span>
                    </p>
                    <button
                      type="button"
                      disabled={!shopOpen || !hasAvailableItems}
                      onClick={() => onOrderAgain(order)}
                      className="inline-flex h-7 items-center gap-1 rounded-full bg-[#FFD400] px-3 text-[11px] font-extrabold text-[#0B1B3B] shadow-2xs transition-transform active:scale-95 disabled:opacity-50"
                    >
                      <Plus className="size-3" aria-hidden />
                      <span>{!hasAvailableItems ? "Unavailable" : "Order again"}</span>
                    </button>
                  </div>
                </article>
              );
            })()
          ) : (
            <div className="flex gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {previousOrders.map((order) => {
                const orderLines = order.lines ?? [];
                const hasAvailableItems = orderLines.some((line) => line.available);
                const summary = orderLines
                  .map((line) => {
                    const mods = [line.size, ...(line.addons ?? [])].filter(Boolean).join(", ");
                    return `${line.qty}× ${line.name}${mods ? ` (${mods})` : ""}`;
                  })
                  .join(" · ");
                const thumb = resolveOrderThumbnail(order, items);

                return (
                  <article
                    key={order.id}
                    className="flex w-[245px] shrink-0 items-center gap-3 rounded-2xl border border-border/90 bg-card p-2.5 shadow-2xs"
                  >
                    <div className="size-14 shrink-0 overflow-hidden rounded-xl bg-[#EFF6FF]">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={orderLines[0]?.name ?? `Order #${order.number}`}
                          referrerPolicy="no-referrer"
                          className="size-full object-cover"
                        />
                      ) : (
                        <div className="flex size-full items-center justify-center text-[#0052FF]">
                          <Coffee className="size-6" aria-hidden />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-display truncate text-xs font-extrabold text-foreground">
                        {summary}
                      </p>
                      <p className="text-[11px] font-medium text-muted-foreground">
                        Order #{order.number} ·{" "}
                        <span className="font-display font-extrabold tabular-nums text-[#0052FF]">
                          {money(hasAvailableItems ? order.currentTotal : order.total, currency)}
                        </span>
                      </p>
                      <button
                        type="button"
                        disabled={!shopOpen || !hasAvailableItems}
                        onClick={() => onOrderAgain(order)}
                        className="inline-flex h-7 items-center gap-1 rounded-full bg-[#FFD400] px-3 text-[11px] font-extrabold text-[#0B1B3B] shadow-2xs transition-transform active:scale-95 disabled:opacity-50"
                      >
                        <Plus className="size-3" aria-hidden />
                        <span>{!hasAvailableItems ? "Unavailable" : "Order again"}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* Stamp Card Modal & Edit Details Modal */}
      {renderDialogs ? (
        <>
          <Dialog open={stampModalOpen} onOpenChange={onStampModalOpenChange}>
            <DialogContent className="max-w-md rounded-2xl">
              <DialogHeader>
                <DialogTitle className="font-display text-xl font-bold">
                  {isStamps ? "My Stamp Card" : "My Rewards Points"}
                </DialogTitle>
                <DialogDescription>
                  Enter your mobile number to view your {isStamps ? "stamps" : "points"}, show your
                  QR, or generate a claim code.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={(e) => void handleStampLookupSubmit(e)}
                className="flex items-start gap-2"
              >
                <div className="flex-1">
                  <PhilippinePhoneInput
                    placeholder="09171234567"
                    value={lookupPhone}
                    error={lookupError}
                    showInlineError={false}
                    onValueChange={(nextVal) => {
                      setLookupPhone(nextVal);
                      setLookupError(null);
                    }}
                    className="h-11 rounded-xl"
                  />
                </div>
                <Button
                  type="submit"
                  className="h-11 shrink-0 rounded-full px-5 font-semibold"
                  disabled={lookupBusy || normalizePhoneDigits(lookupPhone).length < 10}
                >
                  {lookupBusy ? "Checking…" : "Check"}
                </Button>
              </form>

              {lookupError ? (
                <p role="alert" className="text-xs font-medium text-destructive">
                  {lookupError}
                </p>
              ) : null}

              {modalCustomer ? (
                <LoyaltyCard
                  customer={modalCustomer}
                  settings={cfg}
                  enableClaimControls
                  onSetPin={async (pin) => {
                    const res = await onSetPin(modalCustomer.phone, pin);
                    if (res.ok) setModalCustomer(res.customer);
                    return res;
                  }}
                  onGenerateClaimCode={async (pin) => {
                    const res = await onGenerateClaimCode(modalCustomer.phone, pin);
                    if (res.ok) setModalCustomer(res.customer);
                    return res;
                  }}
                />
              ) : modalCustomer === null ? (
                <p className="rounded-xl bg-secondary/70 px-3.5 py-3 text-sm text-muted-foreground">
                  No {isStamps ? "stamps" : "points"} yet for that number. Place a pickup order with
                  this mobile number to start earning.
                </p>
              ) : (
                <div className="rounded-xl border border-dashed border-border bg-secondary/35 p-4 text-center text-xs text-muted-foreground">
                  {isStamps
                    ? `Collect ${cfg.stampsNeeded} stamps for a ${cfg.rewardLabel}. Enter your mobile number above to check your card.`
                    : `Earn 1 pt per ${currency}${cfg.pointsPerPeso} toward a ${cfg.rewardLabel}.`}
                </div>
              )}
            </DialogContent>
          </Dialog>

          {/* Edit Saved Customer Details Modal */}
          <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
            <DialogContent className="max-w-sm rounded-2xl">
              <DialogHeader>
                <DialogTitle className="font-display text-xl font-bold">Pickup details</DialogTitle>
                <DialogDescription>
                  Saved only on this device to pre-fill checkout and show your{" "}
                  {isStamps ? "stamp" : "points"} progress.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleSaveDetailsSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="utility-edit-name">Your name</Label>
                  <Input
                    id="utility-edit-name"
                    value={editName}
                    onChange={(e) => {
                      setEditName(e.target.value);
                      setEditError(null);
                    }}
                    placeholder="Juan Dela Cruz"
                    autoComplete="name"
                    className="h-11 rounded-xl text-base"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="utility-edit-phone">Mobile number</Label>
                  <PhilippinePhoneInput
                    id="utility-edit-phone"
                    value={editPhone}
                    onValueChange={(nextVal) => {
                      setEditPhone(nextVal);
                      setEditError(null);
                    }}
                    showHelperText
                    className="h-11 rounded-xl text-base"
                  />
                </div>

                {editError ? (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    {editError}
                  </p>
                ) : null}

                <DialogFooter className="flex-col gap-2 sm:flex-col">
                  <Button type="submit" className="h-11 w-full rounded-full font-semibold">
                    Save details
                  </Button>
                  {savedDetails ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-10 w-full rounded-full text-xs text-muted-foreground hover:text-destructive"
                      onClick={() => {
                        onClearDetails();
                        setEditModalOpen(false);
                      }}
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                      Clear saved details
                    </Button>
                  ) : null}
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </>
      ) : null}
    </div>
  );
}
