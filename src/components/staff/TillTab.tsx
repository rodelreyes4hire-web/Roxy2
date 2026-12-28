import {
  Banknote,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  CreditCard,
  Gift,
  KeyRound,
  Landmark,
  Minus,
  PauseCircle,
  Percent,
  Play,
  Plus,
  QrCode,
  Search,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  TicketPercent,
  Trash2,
  UserCheck,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { CustomerReceiptCard } from "@/components/CustomerReceiptCard";
import {
  DrinkCustomizerSheet,
  type DrinkCustomizationSelection,
} from "@/components/home/DrinkCustomizerSheet";
import {
  MenuQuantityStepper,
  MenuViewModeSwitcher,
  readMenuViewMode,
  saveMenuViewMode,
  type MenuViewMode,
} from "@/components/MenuViewControls";
import type { ManagerPinRequest } from "@/components/staff/ManagerPinModal";
import { QrScannerDialog } from "@/components/staff/QrScannerDialog";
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
import {
  buildCartEntryKey,
  cartEntryToAddons,
  formatCartEntrySubtitle,
  getMenuItemDisplayInfo,
  type CartEntry,
} from "@/lib/menu-metadata";
import {
  loadParkedOrders,
  removeParkedOrder,
  saveParkedOrder,
  type ParkedOrder,
} from "@/lib/pos-offline";
import {
  basePaymentForKind,
  computeCounterTicketPricing,
  DEFAULT_LOYALTY_SETTINGS,
  DEFAULT_PRESET_PROMOS,
  evaluateCouponPromotion,
  getPromotionStatus,
  isUnlinkedMemberKey,
  itemMatchesCategory,
  money,
  normalizePhoneDigits,
  normalizePromoCode,
  phoneGroups,
  resolveItemCategories,
  resolveMenuCategories,
  sortMenuItemsForCategory,
  resolveMenuImage,
  resolveOrderLineUnitPrice,
  resolvePaymentMethods,
  rewardsAvailable,
  salePaymentLabel,
  servingsLeft,
  type CafeSnapshot,
  type LoyaltyCustomer,
  type MenuItem,
  type ParsedLoyaltyQr,
  type Payment,
  type PaymentMethodConfig,
  type PosStaffRole,
  type Promotion,
  type Sale,
  type ShopItem,
} from "@/lib/shop";

export interface CounterChargeLine {
  itemId: string;
  qty: number;
  size?: string | undefined;
  addons?: string[] | undefined;
}

export interface CounterChargeOptions {
  paymentMethodId?: string | undefined;
  paymentMethod?: string | undefined;
  customer?: string | undefined;
  phone?: string | undefined;
  redeemFree?: boolean | undefined;
  verificationCode?: string | undefined;
  promoId?: string | undefined;
  promoCode?: string | undefined;
  manualDiscount?: number | undefined;
  manualDiscountReason?: string | undefined;
  cashReceived?: number | undefined;
  changeDue?: number | undefined;
  at?: string | undefined;
}

interface TillTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  role?: PosStaffRole;
  cashierName?: string;
  isOffline?: boolean;
  prefilledQr?: ParsedLoyaltyQr | null;
  onPrefillHandled?: () => void;
  onRequestOverride?: (
    request: ManagerPinRequest,
  ) => Promise<{ ok: true; approvingManager: string; reason: string } | { ok: false }>;
  onLogOwnerAction?: (input: {
    action: "manual_discount" | "open_cash_drawer";
    reason: string;
    amount?: number | undefined;
    details?: string | undefined;
  }) => void;
  onCharge: (
    lines: CounterChargeLine[],
    payment: Payment,
    loyaltyOpts?: CounterChargeOptions,
  ) => Promise<Sale | null>;
}

const QUICK_CASH_BILLS = [100, 200, 500, 1000] as const;

function todayDateInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function combineDateTimeIso(dateStr: string, timeStr: string): string | undefined {
  if (!dateStr) return undefined;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return undefined;
  const [hh, mm] = (timeStr || "12:00").split(":").map(Number);
  const dt = new Date(
    y,
    m - 1,
    d,
    Number.isFinite(hh) ? hh : 12,
    Number.isFinite(mm) ? mm : 0,
    0,
    0,
  );
  return Number.isNaN(dt.getTime()) ? undefined : dt.toISOString();
}

function toShopItem(item: MenuItem, soldOut: boolean): ShopItem {
  return {
    id: item.id,
    name: item.name,
    category: item.category,
    price: item.price,
    image: item.image ?? null,
    soldOut,
    drinkOptions: item.drinkOptions,
  };
}

function itemHasCustomOptions(item: MenuItem): boolean {
  const info = getMenuItemDisplayInfo(item);
  const hasCustomGroups = info.options.customGroups?.some((g) => g.options.length > 0) ?? false;
  if (hasCustomGroups) return true;
  if (!info.isDrink) return false;
  return (
    info.options.temperatureEnabled || info.options.cupSizeEnabled || info.options.sweetnessEnabled
  );
}

function formatCustomerKeyLabel(key: string): string {
  if (isUnlinkedMemberKey(key)) return "No mobile linked";
  return phoneGroups(key);
}

export function TillTab({
  cafe,
  busy,
  role = "owner",
  cashierName = "Barista 1",
  isOffline = false,
  prefilledQr,
  onPrefillHandled,
  onRequestOverride,
  onLogOwnerAction,
  onCharge,
}: TillTabProps) {
  const isCashier = role === "cashier";

  const posMethods = useMemo<PaymentMethodConfig[]>(() => {
    const enabled = resolvePaymentMethods(cafe.settings).filter((m) => m.enabledPos);
    if (enabled.length > 0) return enabled;
    return resolvePaymentMethods(cafe.settings);
  }, [cafe.settings]);

  const [entries, setEntries] = useState<CartEntry[]>([]);
  const [customizingItem, setCustomizingItem] = useState<ShopItem | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState<string>(
    () => posMethods[0]?.id ?? "cash",
  );
  const [cashTendered, setCashTendered] = useState("");
  const [category, setCategory] = useState<string>("All");
  const [viewMode, setViewMode] = useState<MenuViewMode>(() =>
    readMenuViewMode("roxpresso_pos_menu_view", "grid"),
  );
  const [search, setSearch] = useState("");

  function handleViewModeChange(next: MenuViewMode) {
    setViewMode(next);
    saveMenuViewMode("roxpresso_pos_menu_view", next);
  }

  const [receipt, setReceipt] = useState<{
    sale: Sale;
    tendered?: number | undefined;
    change?: number | undefined;
  } | null>(null);

  // Unified customer lookup (name, phone number, or QR code)
  const [customerQuery, setCustomerQuery] = useState("");
  const [selectedCustomerKey, setSelectedCustomerKey] = useState<string | null>(null);
  const [newMemberName, setNewMemberName] = useState("");
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);

  // Reward redemption & discounts
  const [redeemFree, setRedeemFree] = useState(false);
  const [verifyCode, setVerifyCode] = useState("");
  const [selectedPromoId, setSelectedPromoId] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [manualDiscount, setManualDiscount] = useState(0);
  const [manualDiscountReason, setManualDiscountReason] = useState("");
  const [manualDiscountDialogOpen, setManualDiscountDialogOpen] = useState(false);
  const [manualDiscountDraft, setManualDiscountDraft] = useState("");
  const [manualDiscountReasonDraft, setManualDiscountReasonDraft] = useState("");

  // Parked orders
  const [parkedOrders, setParkedOrders] = useState<ParkedOrder[]>([]);
  const [parkedOpen, setParkedOpen] = useState(false);

  // QR scanner & backdate
  const [qrOpen, setQrOpen] = useState(false);
  const [showBackdate, setShowBackdate] = useState(false);
  const [useCustomDate, setUseCustomDate] = useState(false);
  const [customDate, setCustomDate] = useState(todayDateInput);
  const [customTime, setCustomTime] = useState("12:00");

  useEffect(() => {
    setParkedOrders(loadParkedOrders());
  }, []);

  // Automatically disable reward redemption if connection drops while cart is open
  useEffect(() => {
    if (isOffline && redeemFree) {
      setRedeemFree(false);
      setVerifyCode("");
    }
  }, [isOffline, redeemFree]);

  // If offline and currently on live card terminal, automatically switch to Cash
  useEffect(() => {
    if (!isOffline) return;
    const current = posMethods.find((m) => m.id === selectedMethodId);
    if (current?.kind === "card") {
      const cashMethod = posMethods.find((m) => m.kind === "cash") ?? posMethods[0];
      if (cashMethod) setSelectedMethodId(cashMethod.id);
    }
  }, [isOffline, posMethods, selectedMethodId]);

  useEffect(() => {
    if (!prefilledQr) return;
    const digits = normalizePhoneDigits(prefilledQr.phone);
    setSelectedCustomerKey(digits);
    setCustomerQuery(phoneGroups(digits));
    setCustomerDropdownOpen(false);
    if (prefilledQr.type === "claim") {
      if (isOffline) {
        setRedeemFree(false);
        toast.info("Reward redemption is paused while offline.");
      } else {
        setRedeemFree(true);
        setVerifyCode(prefilledQr.code);
        toast.success(`Claim QR loaded for ${phoneGroups(digits)}!`);
      }
    } else {
      setRedeemFree(false);
      setVerifyCode("");
      toast.success(`Stamp QR loaded: ${phoneGroups(digits)}`);
    }
    onPrefillHandled?.();
  }, [prefilledQr, onPrefillHandled, isOffline]);

  const query = search.trim().toLowerCase();
  const visibleItems = sortMenuItemsForCategory(
    cafe.items.filter(
      (i) =>
        itemMatchesCategory(i, category, cafe.settings.homeContent) &&
        (!query ||
          i.name.toLowerCase().includes(query) ||
          resolveItemCategories(i, cafe.settings.homeContent).some((c) =>
            c.toLowerCase().includes(query),
          )),
    ),
    category,
    cafe.settings.homeContent,
  );

  // Sum quantities per menu item across all customized lines for badge display
  const qtyByItemId = new Map<string, number>();
  for (const entry of entries) {
    qtyByItemId.set(entry.itemId, (qtyByItemId.get(entry.itemId) ?? 0) + entry.qty);
  }

  const ticketLines = entries
    .map((entry) => {
      const item = cafe.items.find((i) => i.id === entry.itemId);
      if (!item) return null;
      const unitPrice = resolveOrderLineUnitPrice(item, entry.size, cartEntryToAddons(entry));
      return {
        entry,
        item,
        unitPrice,
        lineTotal: unitPrice * entry.qty,
        subtitle: formatCartEntrySubtitle(entry),
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  useEffect(() => {
    if (!posMethods.some((m) => m.id === selectedMethodId)) {
      setSelectedMethodId(posMethods[0]?.id ?? "cash");
    }
  }, [posMethods, selectedMethodId]);

  const selectedMethod = posMethods.find((m) => m.id === selectedMethodId) ?? posMethods[0];
  const payment: Payment = selectedMethod ? basePaymentForKind(selectedMethod.kind) : "Cash";
  const selectedMethodLabel = selectedMethod?.name ?? payment;

  const loyalty = cafe.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS;
  const customers = cafe.customers ?? [];

  // Customer search across name & phone
  const cleanCustomerQuery = customerQuery.trim();
  const queryDigits = normalizePhoneDigits(cleanCustomerQuery);
  const matchingCustomers = useMemo<LoyaltyCustomer[]>(() => {
    if (!loyalty.enabled) return [];
    const q = cleanCustomerQuery.toLowerCase();
    if (!q) return customers.slice(0, 6);
    return customers
      .filter((c) => {
        const nameMatch = c.name.toLowerCase().includes(q);
        const phoneMatch =
          !isUnlinkedMemberKey(c.phone) && queryDigits.length >= 3 && c.phone.includes(queryDigits);
        return nameMatch || phoneMatch;
      })
      .slice(0, 8);
  }, [loyalty.enabled, cleanCustomerQuery, queryDigits, customers]);

  const matchedMember = useMemo<LoyaltyCustomer | null>(() => {
    if (!loyalty.enabled) return null;
    if (selectedCustomerKey) {
      const exact = customers.find((c) => c.phone === selectedCustomerKey);
      if (exact) return exact;
    }
    if (queryDigits.length >= 7) {
      return customers.find((c) => c.phone === queryDigits) ?? null;
    }
    return null;
  }, [loyalty.enabled, selectedCustomerKey, queryDigits, customers]);

  const effectiveCustomerKey =
    matchedMember?.phone ?? (queryDigits.length >= 7 ? queryDigits : undefined);

  const storePromotions = useMemo(() => cafe.settings.promotions ?? [], [cafe.settings.promotions]);

  const posQuickPickPromos = useMemo<Promotion[]>(
    () =>
      storePromotions
        .filter((p) => p.showInPosQuickPick && getPromotionStatus(p) === "active")
        .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)),
    [storePromotions],
  );

  const appliedCouponPromo = useMemo<Promotion | null>(
    () =>
      appliedPromoCode
        ? (storePromotions.find(
            (p) => normalizePromoCode(p.code) === normalizePromoCode(appliedPromoCode),
          ) ?? null)
        : null,
    [appliedPromoCode, storePromotions],
  );

  const appliedCouponEval = useMemo(() => {
    if (!appliedCouponPromo) return null;
    return evaluateCouponPromotion({
      promo: appliedCouponPromo,
      lines: ticketLines.map((row) => ({
        itemId: row.entry.itemId,
        qty: row.entry.qty,
        price: row.unitPrice,
      })),
      items: cafe.items,
      homeContent: cafe.settings.homeContent,
      customerKey: effectiveCustomerKey ?? null,
      currency: cafe.settings.currency,
    });
  }, [
    appliedCouponPromo,
    ticketLines,
    cafe.items,
    cafe.settings.homeContent,
    effectiveCustomerKey,
    cafe.settings.currency,
  ]);

  const couponBlocksLoyalty = Boolean(
    appliedCouponEval?.ok && appliedCouponPromo?.stackWithLoyalty === false,
  );

  useEffect(() => {
    if (couponBlocksLoyalty && redeemFree) {
      setRedeemFree(false);
    }
  }, [couponBlocksLoyalty, redeemFree]);

  const selectedPromo = useMemo(
    () =>
      !appliedPromoCode && selectedPromoId
        ? (DEFAULT_PRESET_PROMOS.find((p) => p.id === selectedPromoId) ?? null)
        : null,
    [appliedPromoCode, selectedPromoId],
  );

  // Authoritative ticket calculation (capped reward credit, promos, manual discount, no double-dipping)
  const pricing = useMemo(
    () =>
      computeCounterTicketPricing({
        lines: ticketLines.map((row) => ({ qty: row.entry.qty, price: row.unitPrice })),
        loyalty,
        customer: matchedMember,
        redeemReward: !isOffline && !couponBlocksLoyalty && redeemFree,
        promo: appliedCouponEval?.ok ? null : selectedPromo,
        promoDiscountOverride: appliedCouponEval?.ok ? appliedCouponEval.discount : undefined,
        manualDiscount,
      }),
    [
      ticketLines,
      loyalty,
      matchedMember,
      isOffline,
      couponBlocksLoyalty,
      redeemFree,
      appliedCouponEval,
      selectedPromo,
      manualDiscount,
    ],
  );

  const totalCount = ticketLines.reduce((sum, row) => sum + row.entry.qty, 0);
  const freeAvailable = matchedMember ? rewardsAvailable(matchedMember, loyalty) : 0;
  const applyingFree =
    !isOffline && !couponBlocksLoyalty && redeemFree && pricing.rewardDiscount > 0;
  const needsVerification =
    applyingFree && loyalty.requireVerification !== false && Boolean(matchedMember?.hasPin);
  const totalAmount = pricing.netTotal;

  function handleApplyCouponCode(rawOverride?: string) {
    const clean = normalizePromoCode(rawOverride ?? couponInput);
    if (!clean) {
      setCouponError("Enter a coupon code.");
      return;
    }
    const found = storePromotions.find((p) => normalizePromoCode(p.code) === clean);
    if (!found) {
      setCouponError(`Coupon code "${clean}" was not found.`);
      return;
    }
    const result = evaluateCouponPromotion({
      promo: found,
      lines: ticketLines.map((row) => ({
        itemId: row.entry.itemId,
        qty: row.entry.qty,
        price: row.unitPrice,
      })),
      items: cafe.items,
      homeContent: cafe.settings.homeContent,
      customerKey: effectiveCustomerKey ?? null,
      currency: cafe.settings.currency,
    });
    if (!result.ok) {
      setCouponError(result.reason);
      return;
    }
    setAppliedPromoCode(found.code);
    setCouponInput(found.code);
    setCouponError(null);
    setSelectedPromoId(null);
    if (found.stackWithLoyalty === false && redeemFree) {
      setRedeemFree(false);
      toast.info(`"${found.code}" cannot stack with loyalty rewards — reward toggled off.`);
    } else {
      toast.success(`Applied ${found.code} (-${money(result.discount, cafe.settings.currency)})`);
    }
  }

  function handleClearCoupon() {
    setAppliedPromoCode(null);
    setCouponInput("");
    setCouponError(null);
  }

  const parsedTendered = cashTendered.trim() ? Number(cashTendered) : Number.NaN;
  const hasValidTendered = Number.isFinite(parsedTendered) && parsedTendered > 0;
  const changeDue = hasValidTendered ? parsedTendered - totalAmount : null;

  function selectMember(member: LoyaltyCustomer) {
    setSelectedCustomerKey(member.phone);
    setCustomerQuery(member.name);
    setNewMemberName("");
    setRedeemFree(false);
    setVerifyCode("");
    setCustomerDropdownOpen(false);
  }

  function clearSelectedCustomer() {
    setSelectedCustomerKey(null);
    setCustomerQuery("");
    setNewMemberName("");
    setRedeemFree(false);
    setVerifyCode("");
  }

  function addEntry(selection: {
    itemId: string;
    qty: number;
    temperature?: CartEntry["temperature"];
    size?: CartEntry["size"];
    sweetness?: CartEntry["sweetness"];
    customSelections?: CartEntry["customSelections"];
    notes?: CartEntry["notes"];
  }) {
    const key = buildCartEntryKey(selection);
    setEntries((cur) => {
      const existing = cur.find((e) => e.key === key);
      if (existing) {
        return cur.map((e) =>
          e.key === key ? { ...e, qty: Math.min(99, e.qty + selection.qty) } : e,
        );
      }
      return [
        ...cur,
        {
          key,
          itemId: selection.itemId,
          qty: Math.min(99, selection.qty),
          temperature: selection.temperature,
          size: selection.size,
          sweetness: selection.sweetness,
          ...(selection.customSelections && selection.customSelections.length > 0
            ? { customSelections: selection.customSelections }
            : {}),
          ...(selection.notes ? { notes: selection.notes } : {}),
        },
      ];
    });
  }

  function handleItemTap(item: MenuItem, out: boolean) {
    if (itemHasCustomOptions(item)) {
      setCustomizingItem(toShopItem(item, out));
      return;
    }
    addEntry({ itemId: item.id, qty: 1 });
  }

  function handleCustomizerAdd(selection: DrinkCustomizationSelection) {
    addEntry({
      itemId: selection.item.id,
      qty: selection.qty,
      temperature: selection.temperature,
      size: selection.size,
      sweetness: selection.sweetness,
      customSelections: selection.customSelections,
      notes: selection.notes,
    });
  }

  function adjustEntry(key: string, delta: number) {
    setEntries((cur) =>
      cur
        .map((e) => (e.key === key ? { ...e, qty: Math.min(99, e.qty + delta) } : e))
        .filter((e) => e.qty > 0),
    );
  }

  function adjustItemQty(item: MenuItem, out: boolean, delta: 1 | -1) {
    const matching = entries.filter((e) => e.itemId === item.id);
    const latest = matching[matching.length - 1];
    if (delta === -1) {
      if (latest) adjustEntry(latest.key, -1);
      return;
    }
    if (latest) {
      adjustEntry(latest.key, 1);
      return;
    }
    handleItemTap(item, out);
  }

  function handleParkCurrentOrder() {
    if (entries.length === 0) return;
    const label =
      matchedMember?.name ||
      newMemberName.trim() ||
      (cleanCustomerQuery && queryDigits.length < 7 ? cleanCustomerQuery : "") ||
      `Ticket · ${totalCount} ${totalCount === 1 ? "item" : "items"}`;
    const parked: ParkedOrder = {
      id: `park-${Date.now()}`,
      label,
      parkedAt: new Date().toISOString(),
      cashierName,
      lines: entries.map((e) => ({
        key: e.key,
        itemId: e.itemId,
        qty: e.qty,
        temperature: e.temperature,
        size: e.size,
        sweetness: e.sweetness,
        notes: e.notes,
      })),
      customerName: matchedMember?.name || newMemberName.trim() || undefined,
      customerKey: effectiveCustomerKey,
      promoId: selectedPromoId,
      promoCode: appliedPromoCode,
    };
    const next = saveParkedOrder(parked);
    setParkedOrders(next);
    setEntries([]);
    setCashTendered("");
    clearSelectedCustomer();
    setSelectedPromoId(null);
    handleClearCoupon();
    setManualDiscount(0);
    setManualDiscountReason("");
    toast.success(`Order parked (${label}).`);
  }

  function handleResumeParkedOrder(parked: ParkedOrder) {
    setEntries(
      parked.lines.map((l) => ({
        key: l.key,
        itemId: l.itemId,
        qty: l.qty,
        temperature: l.temperature,
        size: l.size,
        sweetness: l.sweetness,
        notes: l.notes,
      })),
    );
    if (parked.customerKey) {
      setSelectedCustomerKey(parked.customerKey);
      const found = customers.find((c) => c.phone === parked.customerKey);
      setCustomerQuery(
        found?.name ?? parked.customerName ?? formatCustomerKeyLabel(parked.customerKey),
      );
    } else if (parked.customerName) {
      setCustomerQuery(parked.customerName);
      setNewMemberName(parked.customerName);
    }
    setSelectedPromoId(parked.promoId ?? null);
    setAppliedPromoCode(parked.promoCode ?? null);
    setCouponInput(parked.promoCode ?? "");
    setCouponError(null);
    setManualDiscount(0);
    setManualDiscountReason("");
    setRedeemFree(false);
    setVerifyCode("");
    setParkedOrders(removeParkedOrder(parked.id));
    setParkedOpen(false);
    toast.success(`Resumed parked order (${parked.label}).`);
  }

  function handleDiscardParkedOrder(id: string) {
    setParkedOrders(removeParkedOrder(id));
  }

  function openManualDiscountPrompt() {
    setManualDiscountDraft(manualDiscount > 0 ? String(manualDiscount) : "");
    setManualDiscountReasonDraft(manualDiscountReason || "");
    setManualDiscountDialogOpen(true);
  }

  async function handleConfirmManualDiscount() {
    const parsed = Number(manualDiscountDraft);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast.error("Enter a valid discount amount.");
      return;
    }
    const cappedAmount = Math.min(
      pricing.subtotal - pricing.promoDiscount,
      Math.round(parsed * 100) / 100,
    );
    if (cappedAmount <= 0) {
      toast.error("Discount cannot exceed the remaining ticket balance.");
      return;
    }

    if (isCashier) {
      if (isOffline) {
        toast.error("Manager PIN verification requires an internet connection.");
        return;
      }
      if (!onRequestOverride) return;
      setManualDiscountDialogOpen(false);
      const approved = await onRequestOverride({
        action: "manual_discount",
        title: `Authorize Manual Discount (-${money(cappedAmount, cafe.settings.currency)})`,
        description:
          "Manual discounts require a one-time Manager PIN override. Your active cashier session stays unchanged.",
        amount: cappedAmount,
        details: `Manual discount -${money(cappedAmount, cafe.settings.currency)}`,
        defaultReason: manualDiscountReasonDraft.trim() || "Promo / loyalty adjustment",
      });
      if (!approved.ok) return;
      setManualDiscount(cappedAmount);
      setManualDiscountReason(`${approved.reason} (Approved by ${approved.approvingManager})`);
      toast.success(
        `Manual discount (-${money(cappedAmount, cafe.settings.currency)}) authorized by ${approved.approvingManager}.`,
      );
      return;
    }

    const cleanReason = manualDiscountReasonDraft.trim() || "Owner manual discount";
    setManualDiscount(cappedAmount);
    setManualDiscountReason(cleanReason);
    setManualDiscountDialogOpen(false);
    onLogOwnerAction?.({
      action: "manual_discount",
      reason: cleanReason,
      amount: cappedAmount,
      details: `Manual discount -${money(cappedAmount, cafe.settings.currency)}`,
    });
    toast.success(`Applied -${money(cappedAmount, cafe.settings.currency)} manual discount.`);
  }

  async function handleOpenCashDrawerNoSale() {
    if (isCashier) {
      if (isOffline) {
        toast.error("Manager PIN verification requires an internet connection.");
        return;
      }
      if (!onRequestOverride) return;
      const approved = await onRequestOverride({
        action: "open_cash_drawer",
        title: "Open Cash Drawer (No Sale)",
        description:
          "Opening the cash drawer outside a transaction requires a one-time Manager PIN and audit reason.",
        defaultReason: "Cash drop / change needed",
      });
      if (!approved.ok) return;
      toast.success(`Cash drawer opened (No Sale) · Approved by ${approved.approvingManager}.`);
      return;
    }

    onLogOwnerAction?.({
      action: "open_cash_drawer",
      reason: "Owner no-sale cash drawer access",
    });
    toast.success("Cash drawer opened (No Sale) and logged.");
  }

  async function handleCharge() {
    if (ticketLines.length === 0) return;
    if (isOffline && selectedMethod?.kind === "card") {
      toast.error("Card terminal is unavailable offline. Use Cash or static QR payment.");
      return;
    }
    const customAt = useCustomDate ? combineDateTimeIso(customDate, customTime) : undefined;
    const hasLoyalty = loyalty.enabled && Boolean(effectiveCustomerKey);
    const paidCash = payment === "Cash" && hasValidTendered ? parsedTendered : undefined;
    const computedChange =
      paidCash !== undefined && paidCash >= totalAmount ? paidCash - totalAmount : undefined;

    if (appliedPromoCode && appliedCouponEval && !appliedCouponEval.ok) {
      toast.error(appliedCouponEval.reason);
      return;
    }

    const opts: CounterChargeOptions = {
      paymentMethodId: selectedMethod?.id,
      paymentMethod: selectedMethod?.name,
      phone: hasLoyalty ? effectiveCustomerKey : undefined,
      customer:
        matchedMember?.name ||
        newMemberName.trim() ||
        (cleanCustomerQuery && queryDigits.length < 7 ? cleanCustomerQuery : undefined),
      redeemFree: !isOffline && hasLoyalty ? applyingFree : undefined,
      verificationCode: !isOffline && hasLoyalty && needsVerification ? verifyCode : undefined,
      promoId: appliedCouponEval?.ok ? undefined : selectedPromo?.id,
      promoCode: appliedCouponEval?.ok && appliedCouponPromo ? appliedCouponPromo.code : undefined,
      manualDiscount: pricing.manualDiscount > 0 ? pricing.manualDiscount : undefined,
      manualDiscountReason:
        pricing.manualDiscount > 0 ? manualDiscountReason || undefined : undefined,
      cashReceived: paidCash,
      changeDue: computedChange,
      at: customAt,
    };

    const payload: CounterChargeLine[] = ticketLines.map(({ entry }) => ({
      itemId: entry.itemId,
      qty: entry.qty,
      size: entry.size,
      addons: cartEntryToAddons(entry),
    }));

    const sale = await onCharge(payload, payment, opts);
    if (sale) {
      const finalChange =
        paidCash !== undefined && paidCash >= sale.total ? paidCash - sale.total : undefined;
      setEntries([]);
      setCashTendered("");
      clearSelectedCustomer();
      setSelectedPromoId(null);
      handleClearCoupon();
      setManualDiscount(0);
      setManualDiscountReason("");
      setReceipt({ sale, tendered: paidCash, change: finalChange });
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_410px]">
      {/* Left: POS Product Catalog */}
      <div className="space-y-4">
        <div className="space-y-2.5 rounded-2xl border border-border bg-card p-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {["All", ...resolveMenuCategories(cafe.settings.homeContent, cafe.items)].map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`h-9 rounded-full px-3.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                      category === cat
                        ? "bg-primary text-primary-foreground shadow-2xs"
                        : "bg-secondary/70 text-foreground hover:bg-secondary"
                    }`}
                  >
                    {cat}
                  </button>
                ),
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setParkedOpen(true)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors ${
                  parkedOrders.length > 0
                    ? "border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100"
                    : "border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground"
                }`}
              >
                <Clock className="size-3.5" />
                <span>Parked ({parkedOrders.length})</span>
              </button>
              <MenuViewModeSwitcher value={viewMode} onChange={handleViewModeChange} />
            </div>
          </div>

          <div className="relative w-full">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search drinks or pastries…"
              aria-label="Filter menu items"
              className="h-9 rounded-full pl-9 text-sm"
            />
          </div>
        </div>

        {visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card py-14 text-center text-sm text-muted-foreground">
            No items match your filter.
          </div>
        ) : viewMode === "grid" ? (
          <ul
            className={
              cafe.settings.menuSize === "compact"
                ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4"
                : cafe.settings.menuSize === "large"
                  ? "grid grid-cols-1 gap-4 sm:grid-cols-2"
                  : "grid grid-cols-2 gap-3 sm:grid-cols-3"
            }
          >
            {visibleItems.map((item) => {
              const qty = qtyByItemId.get(item.id) ?? 0;
              const left = servingsLeft(item, cafe.ingredients);
              const src = resolveMenuImage(item.image, menuImages);
              const out = left <= 0;
              const info = getMenuItemDisplayInfo(item);
              const customizable = itemHasCustomOptions(item);
              return (
                <li
                  key={item.id}
                  className={`flex flex-col overflow-hidden rounded-2xl border bg-card transition-all hover:border-primary/40 hover:shadow-sm ${
                    qty > 0 ? "border-primary ring-1 ring-primary" : "border-border"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleItemTap(item, out)}
                    className="block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-secondary/70">
                      {src ? (
                        <img src={src} alt={item.name} className="size-full object-cover" />
                      ) : (
                        <div className="flex size-full items-center justify-center">
                          <Coffee className="size-9 text-muted-foreground/60" />
                        </div>
                      )}
                      {customizable ? (
                        <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-[10px] font-semibold text-foreground shadow-2xs backdrop-blur">
                          <SlidersHorizontal className="size-2.5 text-primary" />
                          Options
                        </span>
                      ) : null}
                      {Number.isFinite(left) ? (
                        <span
                          className={`absolute right-2 top-2 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums shadow-2xs ${
                            out
                              ? "bg-destructive text-white"
                              : "bg-background/90 text-foreground backdrop-blur"
                          }`}
                        >
                          {out ? "Out" : `${left} left`}
                        </span>
                      ) : null}
                    </div>
                  </button>

                  <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                    <button
                      type="button"
                      onClick={() => handleItemTap(item, out)}
                      className="min-w-0 text-left"
                    >
                      <p className="line-clamp-2 text-sm font-bold leading-snug text-foreground">
                        {item.name}
                      </p>
                      {info.isDrink ? (
                        <p className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                          {info.orderingCue}
                        </p>
                      ) : null}
                    </button>

                    <div className="flex items-center justify-between gap-1.5 pt-1">
                      <span className="font-display text-sm font-extrabold tabular-nums text-[#0052FF]">
                        {money(item.price, cafe.settings.currency)}
                      </span>

                      <MenuQuantityStepper
                        qty={qty}
                        itemName={item.name}
                        size="sm"
                        addAriaLabel={`Add ${item.name} to ticket`}
                        onAdd={() => handleItemTap(item, out)}
                        onIncrement={() => adjustItemQty(item, out, 1)}
                        onDecrement={() => adjustItemQty(item, out, -1)}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : viewMode === "list" ? (
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visibleItems.map((item) => {
              const qty = qtyByItemId.get(item.id) ?? 0;
              const left = servingsLeft(item, cafe.ingredients);
              const src = resolveMenuImage(item.image, menuImages);
              const out = left <= 0;
              const info = getMenuItemDisplayInfo(item);
              const customizable = itemHasCustomOptions(item);

              return (
                <li
                  key={item.id}
                  className={`flex items-stretch gap-3 rounded-2xl border bg-card p-2.5 transition-all hover:border-primary/40 hover:shadow-xs ${
                    qty > 0 ? "border-primary ring-1 ring-primary" : "border-border"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleItemTap(item, out)}
                    className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-secondary/70"
                  >
                    {src ? (
                      <img src={src} alt={item.name} className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center">
                        <Coffee className="size-6 text-muted-foreground/60" />
                      </div>
                    )}
                    {customizable ? (
                      <span className="absolute bottom-1 left-1 inline-flex items-center rounded-full bg-background/90 px-1.5 py-0.5 text-[9px] font-bold text-primary shadow-2xs">
                        Opt
                      </span>
                    ) : null}
                  </button>

                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleItemTap(item, out)}
                      className="min-w-0 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold text-foreground">{item.name}</p>
                        {Number.isFinite(left) ? (
                          <span
                            className={`shrink-0 text-[11px] font-medium tabular-nums ${
                              out ? "font-semibold text-low" : "text-muted-foreground"
                            }`}
                          >
                            {out ? "Out" : `${left} left`}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {info.orderingCue}
                      </p>
                    </button>

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-extrabold tabular-nums text-[#0052FF]">
                        {money(item.price, cafe.settings.currency)}
                      </span>

                      <MenuQuantityStepper
                        qty={qty}
                        itemName={item.name}
                        size="sm"
                        addAriaLabel={`Add ${item.name} to ticket`}
                        onAdd={() => handleItemTap(item, out)}
                        onIncrement={() => adjustItemQty(item, out, 1)}
                        onDecrement={() => adjustItemQty(item, out, -1)}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <ul className="space-y-1.5">
            {visibleItems.map((item) => {
              const qty = qtyByItemId.get(item.id) ?? 0;
              const left = servingsLeft(item, cafe.ingredients);
              const src = resolveMenuImage(item.image, menuImages);
              const out = left <= 0;
              const info = getMenuItemDisplayInfo(item);

              return (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-2.5 rounded-xl border bg-card px-2.5 py-2 transition-colors hover:border-primary/40 ${
                    qty > 0 ? "border-primary bg-primary/[0.03]" : "border-border"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleItemTap(item, out)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary/70">
                      {src ? (
                        <img src={src} alt={item.name} className="size-full object-cover" />
                      ) : (
                        <Coffee className="size-4 text-muted-foreground/60" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-foreground">{item.name}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {info.orderingCue}
                        {Number.isFinite(left) ? ` · ${out ? "Out" : `${left} left`}` : ""}
                      </p>
                    </div>
                  </button>

                  <div className="flex shrink-0 items-center gap-2.5">
                    <span className="font-display text-sm font-extrabold tabular-nums text-[#0052FF]">
                      {money(item.price, cafe.settings.currency)}
                    </span>

                    <MenuQuantityStepper
                      qty={qty}
                      itemName={item.name}
                      size="sm"
                      addAriaLabel={`Add ${item.name} to ticket`}
                      onAdd={() => handleItemTap(item, out)}
                      onIncrement={() => adjustItemQty(item, out, 1)}
                      onDecrement={() => adjustItemQty(item, out, -1)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Right: Sticky POS Order Ticket Panel */}
      <aside className="flex flex-col gap-3.5 rounded-2xl border border-border bg-card p-5 shadow-2xs lg:sticky lg:top-20 lg:self-start">
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="font-display text-lg font-bold text-foreground">Current ticket</h2>
            <p className="text-xs text-muted-foreground tabular-nums">
              {totalCount} {totalCount === 1 ? "item" : "items"} · Tap drinks to pick size &amp;
              temp
            </p>
          </div>
          <div className="flex items-center gap-1">
            {totalCount > 0 ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleParkCurrentOrder}
                  className="h-8 rounded-lg px-2.5 text-xs font-semibold"
                  title="Park order for later"
                >
                  <PauseCircle className="size-3.5 text-amber-600" />
                  Park
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setEntries([]);
                    setCashTendered("");
                    setSelectedPromoId(null);
                    handleClearCoupon();
                    setManualDiscount(0);
                    setManualDiscountReason("");
                    setRedeemFree(false);
                  }}
                  className="h-8 rounded-lg px-2 text-xs text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </>
            ) : null}
          </div>
        </div>

        {/* Unified Customer & Automated Rewards Search (Name, Phone, or QR) */}
        {loyalty.enabled ? (
          <div className="space-y-2 rounded-xl border border-border bg-secondary/25 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <Gift className="size-3.5 text-primary" />
                Customer &amp; Rewards
              </p>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-secondary"
              >
                <QrCode className="size-3.5 text-primary" />
                Scan QR
              </button>
            </div>

            {matchedMember ? (
              <div className="space-y-2 rounded-xl border border-primary/25 bg-card p-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-xs font-bold text-foreground">
                      <UserCheck className="size-3.5 shrink-0 text-primary" />
                      <span className="truncate">{matchedMember.name}</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                      {formatCustomerKeyLabel(matchedMember.phone)} ·{" "}
                      <span className="font-semibold text-primary">
                        {loyalty.mode === "stamps"
                          ? `${matchedMember.stamps}/${loyalty.stampsNeeded} stamps`
                          : `${matchedMember.points}/${loyalty.pointsToRedeem} pts`}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearSelectedCustomer}
                    aria-label="Remove customer from ticket"
                    className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>

                {/* Automated Redeem Reward Banner / Toggle */}
                {freeAvailable > 0 ? (
                  isOffline ? (
                    <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-900">
                      <WifiOff className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
                      <span>
                        Reward redemption is paused offline to prevent double-spending points —
                        re-enables automatically when online.
                      </span>
                    </div>
                  ) : (
                    <div
                      className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                        applyingFree
                          ? "border-emerald-500/50 bg-emerald-500/12"
                          : "border-primary/30 bg-primary/[0.06]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="flex items-center gap-1 text-xs font-bold text-foreground">
                          <Sparkles className="size-3.5 shrink-0 text-amber-500" />
                          <span className="truncate">
                            {applyingFree ? "Reward Applied" : "Reward Eligible!"}
                          </span>
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {loyalty.rewardLabel} · up to{" "}
                          {money(pricing.rewardCap, cafe.settings.currency)} credit
                          {freeAvailable > 1 ? ` (${freeAvailable} available)` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={ticketLines.length === 0 || couponBlocksLoyalty}
                        title={
                          couponBlocksLoyalty
                            ? "Active coupon cannot be combined with loyalty rewards"
                            : undefined
                        }
                        onClick={() => {
                          setRedeemFree((v) => !v);
                          setVerifyCode("");
                        }}
                        className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors disabled:opacity-40 ${
                          applyingFree
                            ? "bg-emerald-600 text-white hover:bg-emerald-700"
                            : "bg-[#0057FF] text-white hover:opacity-95"
                        }`}
                      >
                        {applyingFree
                          ? "Applied ✓"
                          : couponBlocksLoyalty
                            ? "Blocked by Promo"
                            : "Redeem Reward"}
                      </button>
                    </div>
                  )
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    {loyalty.mode === "stamps"
                      ? `${Math.max(0, loyalty.stampsNeeded - matchedMember.stamps)} more stamp(s) needed to unlock ${loyalty.rewardLabel}.`
                      : `${Math.max(0, loyalty.pointsToRedeem - matchedMember.points)} more point(s) needed to unlock ${loyalty.rewardLabel}.`}
                  </p>
                )}

                {needsVerification ? (
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="Customer 4-digit PIN or claim code"
                    value={verifyCode}
                    onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
                    className="h-9 bg-background text-center font-mono text-sm tracking-[0.25em]"
                    aria-label="Customer PIN or claim code"
                  />
                ) : null}
              </div>
            ) : (
              <div className="relative space-y-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={customerQuery}
                    onFocus={() => setCustomerDropdownOpen(true)}
                    onBlur={() => setTimeout(() => setCustomerDropdownOpen(false), 160)}
                    onChange={(e) => {
                      setCustomerQuery(e.target.value);
                      setSelectedCustomerKey(null);
                      setCustomerDropdownOpen(true);
                      setRedeemFree(false);
                      setVerifyCode("");
                    }}
                    placeholder="Search customer by name or mobile…"
                    aria-label="Search customer by name or phone number"
                    className="h-9 bg-card pl-8 pr-7 text-xs"
                  />
                  {customerQuery ? (
                    <button
                      type="button"
                      onClick={clearSelectedCustomer}
                      aria-label="Clear customer search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="size-3.5" />
                    </button>
                  ) : null}
                </div>

                {customerDropdownOpen && matchingCustomers.length > 0 ? (
                  <div className="absolute inset-x-0 top-10 z-30 max-h-52 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-lg">
                    {matchingCustomers.map((member) => {
                      const ready = rewardsAvailable(member, loyalty);
                      return (
                        <button
                          key={member.phone}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            selectMember(member);
                          }}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-secondary"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{member.name}</p>
                            <p className="truncate text-[11px] text-muted-foreground tabular-nums">
                              {formatCustomerKeyLabel(member.phone)} ·{" "}
                              {loyalty.mode === "stamps"
                                ? `${member.stamps}/${loyalty.stampsNeeded} stamps`
                                : `${member.points}/${loyalty.pointsToRedeem} pts`}
                            </p>
                          </div>
                          {ready > 0 ? (
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              Reward Ready
                            </span>
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                ) : null}

                {queryDigits.length >= 7 && !matchedMember ? (
                  <Input
                    placeholder="New member name (optional)"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    className="h-8 bg-card text-xs"
                  />
                ) : null}
              </div>
            )}
          </div>
        ) : null}

        {/* Cart Line Items */}
        {ticketLines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-secondary/20 py-7 text-center">
            <Coffee className="mx-auto size-6 text-muted-foreground/50" />
            <p className="mt-2 text-sm font-medium text-muted-foreground">Ticket is empty</p>
            <p className="mt-0.5 text-xs text-muted-foreground/80">
              Tap items on the left to build a counter order.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <ul className="max-h-[240px] divide-y divide-border overflow-y-auto pr-1">
              {ticketLines.map(({ entry, item, lineTotal, subtitle }) => (
                <li key={entry.key} className="flex items-center justify-between gap-2.5 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                    {subtitle ? (
                      <p className="truncate text-[11px] font-medium text-muted-foreground">
                        {subtitle}
                      </p>
                    ) : null}
                    <p className="font-mono mt-0.5 text-xs font-semibold text-foreground/80 tabular-nums">
                      {money(lineTotal, cafe.settings.currency)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      size="icon"
                      variant="secondary"
                      className="size-7 rounded-lg"
                      onClick={() => adjustEntry(entry.key, -1)}
                      aria-label={`One less ${item.name}`}
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <span className="w-6 text-center font-mono text-sm font-bold tabular-nums">
                      {entry.qty}
                    </span>
                    <Button
                      size="icon"
                      variant="secondary"
                      className="size-7 rounded-lg"
                      onClick={() => adjustEntry(entry.key, 1)}
                      aria-label={`One more ${item.name}`}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            {/* Explicit Negative Line Items for Promos, Manual Discount & Capped Reward */}
            {pricing.promoDiscount > 0 ||
            pricing.manualDiscount > 0 ||
            pricing.rewardDiscount > 0 ? (
              <div className="space-y-1 rounded-xl border border-border bg-secondary/30 px-3 py-2 text-xs">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {money(pricing.subtotal, cafe.settings.currency)}
                  </span>
                </div>
                {pricing.promoDiscount > 0 && appliedCouponEval?.ok && appliedCouponPromo ? (
                  <div className="flex items-center justify-between font-semibold text-blue-700">
                    <span className="flex items-center gap-1 truncate">
                      <span className="truncate">
                        Coupon ({appliedCouponPromo.code}): {appliedCouponPromo.name}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearCoupon}
                        aria-label="Remove coupon"
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                    <span className="font-mono tabular-nums">
                      -{money(pricing.promoDiscount, cafe.settings.currency)}
                    </span>
                  </div>
                ) : pricing.promoDiscount > 0 && selectedPromo ? (
                  <div className="flex items-center justify-between font-semibold text-blue-700">
                    <span className="truncate">Promo: {selectedPromo.label}</span>
                    <span className="font-mono tabular-nums">
                      -{money(pricing.promoDiscount, cafe.settings.currency)}
                    </span>
                  </div>
                ) : null}
                {pricing.manualDiscount > 0 ? (
                  <div className="flex items-center justify-between font-semibold text-amber-800">
                    <span className="flex items-center gap-1 truncate">
                      <span>Manual Discount</span>
                      <button
                        type="button"
                        onClick={() => {
                          setManualDiscount(0);
                          setManualDiscountReason("");
                        }}
                        aria-label="Remove manual discount"
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                    <span className="font-mono tabular-nums">
                      -{money(pricing.manualDiscount, cafe.settings.currency)}
                    </span>
                  </div>
                ) : null}
                {pricing.rewardDiscount > 0 ? (
                  <div className="flex items-center justify-between font-bold text-emerald-700">
                    <span className="truncate">Reward ({loyalty.rewardLabel})</span>
                    <span className="font-mono tabular-nums">
                      -{money(pricing.rewardDiscount, cafe.settings.currency)}
                    </span>
                  </div>
                ) : null}
                {matchedMember && loyalty.enabled && !isOffline ? (
                  <p className="border-t border-border/70 pt-1 text-[10px] text-muted-foreground">
                    Net cash paid earns{" "}
                    <span className="font-bold text-foreground">
                      {loyalty.mode === "stamps"
                        ? `+${pricing.earnedStamps} stamp${pricing.earnedStamps === 1 ? "" : "s"}`
                        : `+${pricing.earnedPoints} pt${pricing.earnedPoints === 1 ? "" : "s"}`}
                    </span>{" "}
                    (no double-dipping on redeemed credit).
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        )}

        {/* Coupon Code Entry + Preset Promos + Restricted Controls (Manual Discount / No Sale) */}
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <TicketPercent className="size-3" />
              Coupon Code &amp; Promos
            </p>
            {appliedPromoCode ? (
              <button
                type="button"
                onClick={handleClearCoupon}
                className="text-[11px] font-medium text-muted-foreground underline hover:text-foreground"
              >
                Clear coupon
              </button>
            ) : null}
          </div>

          {/* Coupon Code Input */}
          <div className="space-y-1.5">
            <div className="flex gap-1.5">
              <Input
                value={couponInput}
                onChange={(e) => {
                  setCouponInput(e.target.value.toUpperCase());
                  if (couponError) setCouponError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleApplyCouponCode();
                  }
                }}
                placeholder="Enter coupon code (e.g., SUMMER2026)"
                disabled={ticketLines.length === 0}
                className="h-8 font-mono text-xs uppercase tracking-wider"
                aria-label="Coupon code"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={ticketLines.length === 0 || !couponInput.trim()}
                onClick={() => handleApplyCouponCode()}
                className="h-8 shrink-0 px-3 text-xs font-semibold"
              >
                Apply
              </Button>
            </div>
            {couponError ? (
              <p className="text-[11px] font-medium text-destructive">{couponError}</p>
            ) : appliedPromoCode && appliedCouponEval && !appliedCouponEval.ok ? (
              <p className="text-[11px] font-medium text-amber-600">{appliedCouponEval.reason}</p>
            ) : appliedCouponEval?.ok && appliedCouponPromo ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-800 dark:text-emerald-300">
                <span className="truncate font-semibold">
                  {appliedCouponPromo.code} applied (-
                  {money(appliedCouponEval.discount, cafe.settings.currency)})
                  {appliedCouponPromo.notes ? ` · ${appliedCouponPromo.notes}` : ""}
                </span>
                <button
                  type="button"
                  onClick={handleClearCoupon}
                  aria-label="Remove applied coupon"
                  className="shrink-0 hover:text-destructive"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {posQuickPickPromos.map((cp) => {
              const isApplied =
                Boolean(appliedPromoCode) &&
                normalizePromoCode(appliedPromoCode ?? "") === normalizePromoCode(cp.code);
              return (
                <button
                  key={cp.id}
                  type="button"
                  disabled={ticketLines.length === 0}
                  onClick={() => {
                    if (isApplied) {
                      handleClearCoupon();
                    } else {
                      handleApplyCouponCode(cp.code);
                    }
                  }}
                  className={`h-7 rounded-lg border px-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                    isApplied
                      ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-800 hover:bg-amber-500/20"
                  }`}
                >
                  <span className="font-mono">{cp.code}</span> · {cp.name}
                </button>
              );
            })}
            {DEFAULT_PRESET_PROMOS.map((promo) => {
              const active = !appliedPromoCode && selectedPromoId === promo.id;
              return (
                <button
                  key={promo.id}
                  type="button"
                  disabled={ticketLines.length === 0}
                  onClick={() => {
                    handleClearCoupon();
                    setSelectedPromoId((cur) => (cur === promo.id ? null : promo.id));
                  }}
                  className={`h-7 rounded-lg border px-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                    active
                      ? "border-[#0057FF] bg-[#EFF6FF] text-[#0057FF]"
                      : "border-border bg-background text-foreground hover:bg-secondary"
                  }`}
                >
                  {promo.label}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              disabled={ticketLines.length === 0}
              onClick={openManualDiscountPrompt}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold text-foreground transition-colors hover:bg-secondary disabled:opacity-40"
            >
              {isCashier ? (
                <KeyRound className="size-3 text-amber-600" />
              ) : (
                <Percent className="size-3 text-primary" />
              )}
              <span>Manual Discount</span>
            </button>
            <button
              type="button"
              onClick={() => void handleOpenCashDrawerNoSale()}
              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold text-foreground transition-colors hover:bg-secondary"
            >
              {isCashier ? (
                <KeyRound className="size-3 text-amber-600" />
              ) : (
                <Banknote className="size-3 text-emerald-600" />
              )}
              <span>Cash Drawer (No Sale)</span>
            </button>
          </div>
        </div>

        {/* Payment Method & Cash Calculator */}
        <div className="space-y-3 border-t border-border pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Payment method
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {posMethods.map((method) => {
              const Icon =
                method.kind === "cash"
                  ? Banknote
                  : method.kind === "bank"
                    ? Landmark
                    : method.kind === "card"
                      ? CreditCard
                      : Smartphone;
              const active = selectedMethod?.id === method.id;
              const disabledOffline = isOffline && method.kind === "card";
              return (
                <button
                  key={method.id}
                  type="button"
                  disabled={disabledOffline}
                  title={
                    disabledOffline ? "Card terminal requires an internet connection" : undefined
                  }
                  onClick={() => setSelectedMethodId(method.id)}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                    active
                      ? "border-[#FFD400] bg-[#FFD400] text-[#0B1B3B] shadow-2xs"
                      : "border-border bg-background text-foreground hover:bg-secondary"
                  }`}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: active ? "#0B1B3B" : method.accentColor || "#0052FF",
                    }}
                  />
                  <Icon className="size-3.5 shrink-0" />
                  <span className="truncate">{method.name}</span>
                </button>
              );
            })}
          </div>

          {selectedMethod &&
          (selectedMethod.kind === "ewallet" || selectedMethod.kind === "bank") &&
          (selectedMethod.accountNumber ||
            selectedMethod.accountName ||
            selectedMethod.qrDataUrl) ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-[#FFF7CC] px-3.5 py-2.5 text-slate-900">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                  {selectedMethod.name} counter account
                </p>
                {selectedMethod.accountNumber ? (
                  <p className="font-mono text-base font-bold tabular-nums">
                    {/^09\d{9}$/.test(selectedMethod.accountNumber.replace(/\D/g, ""))
                      ? phoneGroups(selectedMethod.accountNumber)
                      : selectedMethod.accountNumber}
                  </p>
                ) : null}
                {selectedMethod.accountName ? (
                  <p className="truncate text-xs text-slate-700">{selectedMethod.accountName}</p>
                ) : null}
              </div>
              {selectedMethod.qrDataUrl ? (
                <img
                  src={selectedMethod.qrDataUrl}
                  alt={`${selectedMethod.name} QR`}
                  className="size-12 shrink-0 rounded-lg border border-amber-300/80 bg-white object-contain p-0.5"
                />
              ) : null}
            </div>
          ) : null}

          {selectedMethod?.kind === "cash" && ticketLines.length > 0 ? (
            <div className="space-y-2 rounded-xl border border-border bg-secondary/35 p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="till-cash-tendered"
                  className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground"
                >
                  Cash received
                </label>
                <button
                  type="button"
                  onClick={() => setCashTendered(String(totalAmount))}
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  Exact ({money(totalAmount, cafe.settings.currency)})
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {QUICK_CASH_BILLS.map((bill) => (
                  <button
                    key={bill}
                    type="button"
                    onClick={() => setCashTendered(String(bill))}
                    className={`h-8 rounded-lg border text-xs font-bold tabular-nums transition-colors ${
                      cashTendered === String(bill)
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card text-foreground hover:bg-secondary"
                    }`}
                  >
                    {cafe.settings.currency}
                    {bill}
                  </button>
                ))}
              </div>
              <Input
                id="till-cash-tendered"
                type="number"
                inputMode="decimal"
                min={0}
                placeholder={`Enter cash (${cafe.settings.currency})`}
                value={cashTendered}
                onChange={(e) => setCashTendered(e.target.value)}
                className="h-9 bg-card font-mono text-sm tabular-nums"
              />
              {changeDue !== null ? (
                <div
                  className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums ${
                    changeDue >= 0
                      ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                      : "bg-destructive/15 text-destructive"
                  }`}
                >
                  <span>{changeDue >= 0 ? "Change due" : "Short by"}</span>
                  <span className="font-mono text-sm">
                    {money(Math.abs(changeDue), cafe.settings.currency)}
                  </span>
                </div>
              ) : null}
            </div>
          ) : null}

          {/* Collapsible Backdate Option (Owner only) */}
          {!isCashier ? (
            <div className="border-t border-border pt-2.5">
              <button
                type="button"
                onClick={() => {
                  setShowBackdate((open) => {
                    const next = !open;
                    if (!next) setUseCustomDate(false);
                    return next;
                  });
                }}
                className="flex w-full items-center justify-between text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                <span className="flex items-center gap-1.5">
                  <Calendar className="size-3.5" />
                  {useCustomDate ? `Backdated: ${customDate} ${customTime}` : "Backdate order"}
                </span>
                {showBackdate ? (
                  <ChevronUp className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
              </button>
              {showBackdate ? (
                <div className="mt-2.5 space-y-2 rounded-xl border border-border bg-secondary/30 p-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-muted-foreground">
                      Record for a past date/time
                    </span>
                    <button
                      type="button"
                      onClick={() => setUseCustomDate((v) => !v)}
                      className="text-[11px] font-semibold text-primary hover:underline"
                    >
                      {useCustomDate ? "Use current time" : "Enable"}
                    </button>
                  </div>
                  {useCustomDate ? (
                    <div className="grid grid-cols-[1fr_auto] gap-2">
                      <Input
                        type="date"
                        max={todayDateInput()}
                        value={customDate}
                        onChange={(e) => setCustomDate(e.target.value)}
                        className="h-9 bg-card text-sm"
                        aria-label="Order date"
                      />
                      <Input
                        type="time"
                        value={customTime}
                        onChange={(e) => setCustomTime(e.target.value)}
                        className="h-9 w-[112px] bg-card text-sm"
                        aria-label="Order time"
                      />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <Button
            className="h-12 w-full justify-between rounded-xl px-4 text-base font-bold shadow-sm"
            disabled={
              busy || ticketLines.length === 0 || (needsVerification && verifyCode.length !== 4)
            }
            onClick={() => void handleCharge()}
          >
            <span>
              {isOffline
                ? `Queue Offline (${selectedMethodLabel})`
                : applyingFree
                  ? "Charge (Reward Applied)"
                  : useCustomDate
                    ? `Record ${selectedMethodLabel}`
                    : `Charge ${selectedMethodLabel}`}
            </span>
            <span className="font-display text-lg font-extrabold tabular-nums">
              {money(totalAmount, cafe.settings.currency)}
            </span>
          </Button>
        </div>
      </aside>

      {/* Same Drink Options Drawer as Customer Menu */}
      <DrinkCustomizerSheet
        item={customizingItem}
        currency={cafe.settings.currency}
        ctaLabel="Add to Ticket"
        onClose={() => setCustomizingItem(null)}
        onAddToCart={handleCustomizerAdd}
      />

      {/* Manual Discount Dialog */}
      <Dialog open={manualDiscountDialogOpen} onOpenChange={setManualDiscountDialogOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Manual Discount</DialogTitle>
            <DialogDescription>
              {isCashier
                ? "Enter the discount amount. A Manager PIN will be requested to approve it."
                : "Enter a custom peso discount for this ticket. Logged automatically to the audit trail."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="manual-discount-amount" className="text-xs font-semibold">
                Discount amount ({cafe.settings.currency})
              </Label>
              <Input
                id="manual-discount-amount"
                type="number"
                inputMode="decimal"
                min={1}
                max={Math.max(1, pricing.subtotal - pricing.promoDiscount)}
                value={manualDiscountDraft}
                onChange={(e) => setManualDiscountDraft(e.target.value)}
                placeholder="e.g. 25"
                className="h-10 font-mono text-sm"
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="manual-discount-reason" className="text-xs font-semibold">
                Reason
              </Label>
              <Input
                id="manual-discount-reason"
                value={manualDiscountReasonDraft}
                onChange={(e) => setManualDiscountReasonDraft(e.target.value)}
                placeholder="e.g. Goodwill comp or drink remake"
                maxLength={140}
                className="h-10 text-sm"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setManualDiscountDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void handleConfirmManualDiscount()}>
              {isCashier ? "Continue to Manager PIN" : "Apply Discount"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Parked Orders Drawer Dialog */}
      <Dialog open={parkedOpen} onOpenChange={setParkedOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              Parked Orders ({parkedOrders.length})
            </DialogTitle>
            <DialogDescription>
              Resume a held counter ticket or discard it. Parked orders stay saved locally even
              offline.
            </DialogDescription>
          </DialogHeader>
          {parkedOrders.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
              No parked orders right now.
            </p>
          ) : (
            <ul className="max-h-[340px] divide-y divide-border overflow-y-auto rounded-xl border border-border">
              {parkedOrders.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{p.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {p.lines.reduce((s, l) => s + l.qty, 0)} items ·{" "}
                      {new Date(p.parkedAt).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                      {p.cashierName ? ` · ${p.cashierName}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => handleResumeParkedOrder(p)}
                      className="h-8 rounded-lg px-2.5 text-xs font-bold"
                    >
                      <Play className="size-3" />
                      Resume
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleDiscardParkedOrder(p.id)}
                      aria-label={`Discard parked order ${p.label}`}
                      className="size-8 rounded-lg text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>

      {/* Official Customer Digital Receipt Modal */}
      <Dialog open={receipt !== null} onOpenChange={(open) => !open && setReceipt(null)}>
        <DialogContent className="max-w-md border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:p-5">
          <DialogHeader className="pb-1">
            <div className="flex items-center gap-2 text-[#0057FF]">
              <CheckCircle2 className="size-5" />
              <DialogTitle className="text-base font-bold text-[#0B1B3B]">
                {receipt?.sale.syncedOffline
                  ? "Saved Offline · Printable Receipt Ready"
                  : "Sale Recorded · Customer Receipt Ready"}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-[#64748B]">
              {receipt?.sale.syncedOffline
                ? `Queued locally (${receipt.sale.clientOrderId}) — will auto-sync in chronological order once online.`
                : "Download, share, SMS, or print the digital receipt for your customer."}
            </DialogDescription>
          </DialogHeader>
          {receipt
            ? (() => {
                const s = receipt.sale;
                const totalDiscount =
                  (s.rewardDiscount ?? 0) + (s.promoDiscount ?? 0) + (s.manualDiscount ?? 0);
                const discountParts = [
                  s.rewardDiscount ? `Reward (${s.rewardLabel ?? loyalty.rewardLabel})` : null,
                  s.promoDiscount ? (s.promoLabel ?? "Promo") : null,
                  s.manualDiscount ? "Manual discount" : null,
                ].filter(Boolean);
                return (
                  <CustomerReceiptCard
                    compact
                    receipt={{
                      cafeName: cafe.settings.cafeName,
                      orderNumber: s.number,
                      dateLabel: new Date(s.at).toLocaleString([], {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      }),
                      paymentLabel: s.syncedOffline
                        ? `${salePaymentLabel(s)} · Offline Queued`
                        : `${salePaymentLabel(s)} Paid`,
                      channelLabel: "Counter POS",
                      customerName: s.customer ?? undefined,
                      customerPhone: s.phone ?? undefined,
                      currency: cafe.settings.currency,
                      lines: s.lines.map((l) => ({
                        name: l.name,
                        qty: l.qty,
                        unitPrice: l.price,
                        specs:
                          [l.size, ...(l.addons ?? [])].filter(Boolean).join(" · ") || undefined,
                      })),
                      subtotal: s.subtotal,
                      discountLabel:
                        discountParts.length > 0 ? discountParts.join(" + ") : undefined,
                      discountAmount: totalDiscount > 0 ? totalDiscount : undefined,
                      total: s.total,
                      cashReceived: receipt.tendered,
                      changeDue: receipt.change,
                      footerMessage:
                        cafe.settings.homeContent?.footerTagline ||
                        `Thank you for brewing your day with ${cafe.settings.cafeName}!`,
                    }}
                  />
                );
              })()
            : null}
          <DialogFooter className="pt-1">
            <button
              type="button"
              onClick={() => setReceipt(null)}
              className="h-11 w-full rounded-xl bg-[#0B1B3B] text-sm font-bold text-white hover:opacity-95"
            >
              Start Next Order
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <QrScannerDialog
        open={qrOpen}
        onOpenChange={setQrOpen}
        onDetected={(parsed) => {
          const digits = normalizePhoneDigits(parsed.phone);
          setSelectedCustomerKey(digits);
          const found = customers.find((c) => c.phone === digits);
          setCustomerQuery(found?.name ?? phoneGroups(digits));
          if (parsed.type === "claim") {
            if (isOffline) {
              setRedeemFree(false);
              toast.info("Reward redemption is paused while offline.");
            } else {
              setRedeemFree(true);
              setVerifyCode(parsed.code);
              toast.success(`Claim QR scanned for ${found?.name ?? phoneGroups(digits)}!`);
            }
          } else {
            setRedeemFree(false);
            setVerifyCode("");
            toast.success(`Stamp QR scanned: ${found?.name ?? phoneGroups(digits)}`);
          }
        }}
      />
    </div>
  );
}
