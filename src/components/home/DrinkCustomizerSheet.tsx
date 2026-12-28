import { Coffee, Flame, Minus, Plus, Snowflake } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { menuImages } from "@/lib/menu-images";
import {
  CUP_SIZE_OPTIONS,
  SERVING_TYPES,
  SWEETNESS_OPTIONS,
  cupSizeUpcharge,
  customSelectionsToAddons,
  customSelectionsUpcharge,
  getMenuItemDisplayInfo,
  type CupSizeOption,
  type DrinkSizeOption,
  type DrinkTemperature,
  type SweetnessOption,
} from "@/lib/menu-metadata";
import {
  formatBottleDisplayLabel,
  formatBottleOrderSize,
  money,
  resolveMenuImage,
  type ShopItem,
} from "@/lib/shop";

export interface DrinkCustomizationSelection {
  item: ShopItem;
  temperature?: DrinkTemperature | undefined;
  size?: DrinkSizeOption | undefined;
  sweetness?: SweetnessOption | undefined;
  customSelections?: string[] | undefined;
  notes?: string | undefined;
  qty: number;
}

interface DrinkCustomizerSheetProps {
  item: ShopItem | null;
  currency: string;
  ctaLabel?: string | undefined;
  onClose: () => void;
  onAddToCart: (selection: DrinkCustomizationSelection) => void;
}

function BottleIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d="M10 2h4" />
      <path d="M10 2v3l-2.2 2.2A3 3 0 0 0 7 9.3V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2V9.3a3 3 0 0 0-.8-2.1L14 5V2" />
      <path d="M7 12h10" />
      <path d="M7 16h10" />
    </svg>
  );
}

export function DrinkCustomizerSheet({
  item,
  currency,
  ctaLabel = "Add to Cart",
  onClose,
  onAddToCart,
}: DrinkCustomizerSheetProps) {
  const info = item ? getMenuItemDisplayInfo(item) : null;
  const [temperature, setTemperature] = useState<DrinkTemperature | undefined>("Iced");
  const [size, setSize] = useState<CupSizeOption | undefined>("12oz Regular");
  const [bottleSizeId, setBottleSizeId] = useState<string | undefined>(undefined);
  const [sweetness, setSweetness] = useState<SweetnessOption | undefined>("100%");
  const [customSelected, setCustomSelected] = useState<Record<string, string[]>>({});
  const [notes, setNotes] = useState("");
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (!item) return;
    const nextInfo = getMenuItemDisplayInfo(item);
    setTemperature(nextInfo.defaultTemperature);
    setSize(nextInfo.defaultSize);
    setBottleSizeId(nextInfo.defaultBottleSize?.id);
    setSweetness(nextInfo.defaultSweetness);
    const initialCustom: Record<string, string[]> = {};
    for (const group of nextInfo.options.customGroups ?? []) {
      if (!group.multiSelect && group.options[0]) {
        initialCustom[group.id] = [group.options[0].id];
      } else {
        initialCustom[group.id] = [];
      }
    }
    setCustomSelected(initialCustom);
    setNotes("");
    setQty(1);
  }, [item]);

  const imgSrc = item ? resolveMenuImage(item.image, menuImages) : undefined;
  const customGroups = (info?.options.customGroups ?? []).filter((g) => g.options.length > 0);
  const customExtra = customSelectionsUpcharge(customGroups, customSelected);
  const isBottle = Boolean(
    info &&
    info.options.temperatureEnabled &&
    temperature === "Bottle" &&
    info.bottleAvailable &&
    info.bottleSizes.length > 0,
  );
  const selectedBottle = isBottle
    ? (info?.bottleSizes.find((b) => b.id === bottleSizeId) ?? info?.bottleSizes[0])
    : undefined;
  const effectiveSize: DrinkSizeOption | undefined = isBottle
    ? selectedBottle
      ? formatBottleOrderSize(selectedBottle)
      : undefined
    : info?.options.cupSizeEnabled
      ? size
      : undefined;
  const unitPrice = item
    ? (isBottle && selectedBottle
        ? selectedBottle.price
        : item.price + cupSizeUpcharge(effectiveSize)) + customExtra
    : 0;
  const lineTotal = unitPrice * qty;

  function toggleCustomOption(groupId: string, optionId: string, multiSelect: boolean) {
    setCustomSelected((prev) => {
      const current = prev[groupId] ?? [];
      if (!multiSelect) {
        return { ...prev, [groupId]: [optionId] };
      }
      const exists = current.includes(optionId);
      return {
        ...prev,
        [groupId]: exists ? current.filter((id) => id !== optionId) : [...current, optionId],
      };
    });
  }

  return (
    <Drawer
      open={item !== null}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DrawerContent className="max-h-[92dvh] rounded-t-3xl">
        {item && info ? (
          <div className="mx-auto w-full max-w-md overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <DrawerHeader className="px-0 pb-4 text-left">
              <div className="flex items-center gap-3.5">
                <div className="size-20 shrink-0 overflow-hidden rounded-2xl bg-secondary/70">
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center">
                      <Coffee className="size-7 text-muted-foreground/60" aria-hidden />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <DrawerTitle className="font-display text-xl font-bold tracking-tight text-foreground">
                    {item.name}
                  </DrawerTitle>
                  <DrawerDescription className="mt-0.5 line-clamp-2 text-xs leading-relaxed">
                    {info.description}
                  </DrawerDescription>
                  <p className="font-display mt-1 text-sm font-bold tabular-nums text-primary">
                    {money(unitPrice, currency)}{" "}
                    <span className="font-normal text-muted-foreground">
                      {isBottle ? "bottle" : "base"}
                    </span>
                  </p>
                </div>
              </div>
            </DrawerHeader>

            <div className="space-y-5 border-t border-border/80 pt-4">
              {/* Serving Type */}
              {info.options.temperatureEnabled ? (
                <fieldset className="space-y-2">
                  <legend className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Serving Type
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {SERVING_TYPES.map((serving) => {
                      const allowed =
                        serving === "Bottle"
                          ? info.bottleAvailable && info.bottleSizes.length > 0
                          : info.allowedTemperatures.includes(serving);
                      const active = temperature === serving && allowed;
                      return (
                        <div key={serving} className="space-y-1 text-center">
                          <button
                            type="button"
                            disabled={!allowed}
                            aria-pressed={active}
                            onClick={() => {
                              setTemperature(serving);
                              if (serving === "Bottle" && !bottleSizeId && info.defaultBottleSize) {
                                setBottleSizeId(info.defaultBottleSize.id);
                              }
                            }}
                            className={`flex h-11 w-full items-center justify-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-all ${
                              !allowed
                                ? "cursor-not-allowed border-border/70 bg-secondary/70 text-muted-foreground/60"
                                : active
                                  ? "border-primary bg-primary text-primary-foreground shadow-sm"
                                  : "border-border bg-card text-foreground hover:border-primary/40"
                            }`}
                          >
                            {serving === "Hot" ? (
                              <Flame className="size-4 shrink-0" aria-hidden />
                            ) : serving === "Iced" ? (
                              <Snowflake className="size-4 shrink-0" aria-hidden />
                            ) : (
                              <BottleIcon className="size-4 shrink-0" />
                            )}
                            <span className={!allowed ? "line-through" : undefined}>{serving}</span>
                          </button>
                          {!allowed ? (
                            <p className="text-[10px] font-medium text-muted-foreground">
                              Not available
                            </p>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}

              {/* Size: Bottle ml sizes OR Cup Size */}
              {isBottle ? (
                <fieldset className="space-y-2">
                  <legend className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Size{" "}
                    <span className="font-medium normal-case text-muted-foreground/80">
                      · Bottle
                    </span>
                  </legend>
                  <div
                    className={`grid gap-2.5 ${
                      info.bottleSizes.length === 1 ? "grid-cols-1" : "grid-cols-2"
                    }`}
                  >
                    {info.bottleSizes.map((opt) => {
                      const active = selectedBottle?.id === opt.id;
                      const displayLabel = formatBottleDisplayLabel(opt);
                      const showMlSub = !displayLabel.toLowerCase().includes(`${opt.ml}ml`);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setBottleSizeId(opt.id)}
                          className={`flex min-h-[60px] flex-col items-center justify-center rounded-2xl border px-3 py-2.5 text-center transition-all ${
                            active
                              ? "border-2 border-primary bg-primary/[0.08] text-foreground shadow-2xs"
                              : "border-border bg-card text-foreground hover:border-primary/40"
                          }`}
                        >
                          <span className="text-sm font-bold whitespace-nowrap">
                            {displayLabel}
                            {showMlSub ? (
                              <span className="ml-1 text-xs font-medium text-muted-foreground">
                                ({opt.ml}ml)
                              </span>
                            ) : null}
                          </span>
                          <span
                            className={`mt-0.5 text-xs font-bold tabular-nums ${
                              active ? "text-primary" : "text-muted-foreground"
                            }`}
                          >
                            {money(opt.price, currency)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : info.options.cupSizeEnabled ? (
                <fieldset className="space-y-2">
                  <legend className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Cup Size
                  </legend>
                  <div className="grid grid-cols-2 gap-2.5">
                    {CUP_SIZE_OPTIONS.map((opt) => {
                      const allowed = info.allowedSizes.includes(opt.label);
                      const active = size === opt.label && allowed;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          disabled={!allowed}
                          aria-pressed={active}
                          onClick={() => setSize(opt.label)}
                          className={`flex min-h-[54px] flex-col items-center justify-center rounded-2xl border px-3 py-2 text-center transition-all ${
                            !allowed
                              ? "cursor-not-allowed border-border/70 bg-secondary/70 text-muted-foreground/60"
                              : active
                                ? "border-2 border-primary bg-primary/[0.06] text-foreground shadow-2xs"
                                : "border-border bg-card text-foreground hover:border-primary/40"
                          }`}
                        >
                          <span
                            className={`text-sm font-bold whitespace-nowrap ${
                              !allowed ? "line-through" : ""
                            }`}
                          >
                            {opt.shortLabel}
                          </span>
                          <span
                            className={`text-[11px] font-medium tabular-nums ${
                              !allowed
                                ? "text-muted-foreground/75"
                                : active
                                  ? "text-primary"
                                  : "text-muted-foreground"
                            }`}
                          >
                            {!allowed
                              ? "Not available"
                              : opt.upcharge > 0
                                ? `(+${money(opt.upcharge, currency)})`
                                : "(Included)"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}

              {/* Sweetness */}
              {info.options.sweetnessEnabled && info.allowedSweetness.length > 0 ? (
                <fieldset className="space-y-2">
                  <legend className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Sweetness
                  </legend>
                  <div className="grid grid-cols-3 gap-2">
                    {SWEETNESS_OPTIONS.map((level) => {
                      const allowed = info.allowedSweetness.includes(level);
                      const active = sweetness === level && allowed;
                      return (
                        <button
                          key={level}
                          type="button"
                          disabled={!allowed}
                          aria-pressed={active}
                          onClick={() => setSweetness(level)}
                          className={`flex min-h-[44px] flex-col items-center justify-center rounded-full border px-3 py-1 text-sm font-semibold tabular-nums transition-all ${
                            !allowed
                              ? "cursor-not-allowed border-border/70 bg-secondary/70 text-muted-foreground/60"
                              : active
                                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                                : "border-border bg-card text-foreground hover:border-primary/40"
                          }`}
                        >
                          <span className={!allowed ? "line-through" : undefined}>{level}</span>
                          {!allowed ? (
                            <span className="text-[9px] font-medium leading-none">N/A</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </fieldset>
              ) : null}

              {/* Custom Option Groups (e.g. Ice Level, Espresso Shot, Add-ons) */}
              {customGroups.map((group) => {
                const picked = customSelected[group.id] ?? [];
                return (
                  <fieldset key={group.id} className="space-y-2">
                    <legend className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      <span>{group.name}</span>
                      <span className="font-medium normal-case text-muted-foreground/80">
                        · {group.multiSelect ? "Pick any" : "Pick one"}
                      </span>
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {group.options.map((opt) => {
                        const active = picked.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleCustomOption(group.id, opt.id, group.multiSelect)}
                            className={`flex min-h-[42px] flex-col items-center justify-center rounded-2xl border px-3.5 py-1.5 text-center transition-all ${
                              active
                                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                                : "border-border bg-card text-foreground hover:border-primary/40"
                            }`}
                          >
                            <span className="text-xs font-bold whitespace-nowrap">{opt.label}</span>
                            {opt.price > 0 ? (
                              <span
                                className={`text-[10px] font-semibold tabular-nums ${
                                  active ? "text-primary-foreground/90" : "text-muted-foreground"
                                }`}
                              >
                                +{money(opt.price, currency)}
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}

              {/* Special Instructions */}
              <div className="space-y-2">
                <label
                  htmlFor="drink-special-instructions"
                  className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  Special Instructions
                </label>
                <Input
                  id="drink-special-instructions"
                  value={notes}
                  maxLength={70}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. less ice, extra hot, no straw"
                  className="h-11 rounded-2xl border-border bg-card px-3.5 text-sm placeholder:text-muted-foreground/70"
                />
              </div>

              {/* Quantity & Live Add CTA */}
              <div className="flex items-center gap-3 border-t border-border/80 pt-4">
                <div className="inline-flex h-12 items-center rounded-full border border-border bg-card px-1.5">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={qty <= 1}
                    onClick={() => setQty((q) => Math.max(1, q - 1))}
                    className="flex size-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
                  >
                    <Minus className="size-4" />
                  </button>
                  <span
                    className="min-w-8 text-center font-display text-base font-bold tabular-nums"
                    aria-live="polite"
                  >
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={qty >= 20}
                    onClick={() => setQty((q) => Math.min(20, q + 1))}
                    className="flex size-9 items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>

                <Button
                  type="button"
                  className="h-12 flex-1 rounded-full bg-primary px-5 font-display text-sm font-bold text-primary-foreground shadow-md shadow-primary/25 hover:bg-primary/95 sm:text-base"
                  onClick={() => {
                    const cleanNotes = notes.trim();
                    const customSelections = customSelectionsToAddons(customGroups, customSelected);
                    onAddToCart({
                      item,
                      temperature: info.options.temperatureEnabled ? temperature : undefined,
                      size: effectiveSize,
                      sweetness: info.options.sweetnessEnabled ? sweetness : undefined,
                      ...(customSelections.length > 0 ? { customSelections } : {}),
                      ...(cleanNotes ? { notes: cleanNotes } : {}),
                      qty,
                    });
                    onClose();
                  }}
                >
                  <span>{ctaLabel} · </span>
                  <span className="tabular-nums">{money(lineTotal, currency)}</span>
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
