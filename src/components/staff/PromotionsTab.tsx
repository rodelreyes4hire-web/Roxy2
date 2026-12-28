import {
  Calendar,
  Check,
  Copy,
  Edit3,
  Plus,
  Search,
  Sparkles,
  Tag,
  TicketPercent,
  Trash2,
  Zap,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { Switch } from "@/components/ui/switch";
import {
  formatPromotionSummary,
  getPromotionStatus,
  isExcludedStatus,
  money,
  normalizePromoCode,
  resolveMenuCategories,
  sortMenuItemsByOrder,
  type CafeSnapshot,
  type Promotion,
  type PromotionScope,
  type PromotionStatus,
  type PromotionType,
} from "@/lib/shop";

interface PromotionsTabProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onSavePromotions: (promotions: Promotion[]) => Promise<unknown> | void;
}

type StatusFilter = "all" | "active" | "scheduled" | "paused" | "ended";
type SortOption = "priority" | "most_used" | "newest" | "expiring";

interface PromoFormState {
  id: string | null;
  name: string;
  code: string;
  type: PromotionType;
  value: string;
  buyQty: string;
  getQty: string;
  maxDiscount: string;
  appliesTo: PromotionScope;
  categoryNames: string[];
  itemIds: string[];
  minPurchase: string;
  usageLimit: string;
  perCustomerLimit: string;
  startDate: string;
  endDate: string;
  priority: string;
  active: boolean;
  stackWithLoyalty: boolean;
  showInPosQuickPick: boolean;
  notes: string;
  usedCount: number;
  usedByCustomer?: Record<string, number> | undefined;
  createdAt?: string | undefined;
}

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDaysYmd(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toLocalYmd(d);
}

function endOfMonthYmd(): string {
  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return toLocalYmd(last);
}

function createEmptyForm(): PromoFormState {
  return {
    id: null,
    name: "",
    code: "",
    type: "percent",
    value: "",
    buyQty: "2",
    getQty: "1",
    maxDiscount: "",
    appliesTo: "order",
    categoryNames: [],
    itemIds: [],
    minPurchase: "",
    usageLimit: "",
    perCustomerLimit: "",
    startDate: "",
    endDate: "",
    priority: "0",
    active: true,
    stackWithLoyalty: true,
    showInPosQuickPick: false,
    notes: "",
    usedCount: 0,
  };
}

function promoToForm(promo: Promotion): PromoFormState {
  return {
    id: promo.id,
    name: promo.name,
    code: promo.code,
    type: promo.type,
    value: String(promo.value),
    buyQty: String(promo.buyQty ?? 2),
    getQty: String(promo.getQty ?? 1),
    maxDiscount: promo.maxDiscount != null ? String(promo.maxDiscount) : "",
    appliesTo: promo.appliesTo,
    categoryNames: promo.categoryNames ? [...promo.categoryNames] : [],
    itemIds: promo.itemIds ? [...promo.itemIds] : [],
    minPurchase: promo.minPurchase != null ? String(promo.minPurchase) : "",
    usageLimit: promo.usageLimit != null ? String(promo.usageLimit) : "",
    perCustomerLimit: promo.perCustomerLimit != null ? String(promo.perCustomerLimit) : "",
    startDate: promo.startDate ?? "",
    endDate: promo.endDate ?? "",
    priority: String(promo.priority ?? 0),
    active: promo.active,
    stackWithLoyalty: promo.stackWithLoyalty !== false,
    showInPosQuickPick: Boolean(promo.showInPosQuickPick),
    notes: promo.notes ?? "",
    usedCount: promo.usedCount ?? 0,
    usedByCustomer: promo.usedByCustomer,
    createdAt: promo.createdAt,
  };
}

function generatePromoCode(nameHint: string, existingCodes: Set<string>): string {
  const words = nameHint
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const prefix = (words[0]?.slice(0, 6) || "PROMO").replace(/[^A-Z0-9]/g, "") || "PROMO";
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (let attempt = 0; attempt < 20; attempt++) {
    let suffix = "";
    for (let i = 0; i < 4; i++) {
      suffix += chars[Math.floor(Math.random() * chars.length)];
    }
    const candidate = normalizePromoCode(`${prefix}${suffix}`);
    if (candidate.length >= 4 && !existingCodes.has(candidate)) {
      return candidate;
    }
  }
  return `PROMO${String(Date.now()).slice(-4)}`;
}

function statusMeta(status: PromotionStatus): {
  label: string;
  dotClass: string;
  badgeClass: string;
} {
  switch (status) {
    case "active":
      return {
        label: "Active",
        dotClass: "bg-emerald-500",
        badgeClass:
          "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      };
    case "scheduled":
      return {
        label: "Scheduled",
        dotClass: "bg-blue-500",
        badgeClass: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
      };
    case "paused":
      return {
        label: "Paused",
        dotClass: "bg-amber-500",
        badgeClass: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      };
    case "limit_reached":
      return {
        label: "Limit reached",
        dotClass: "bg-rose-500",
        badgeClass: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
      };
    case "expired":
      return {
        label: "Expired",
        dotClass: "bg-muted-foreground",
        badgeClass: "border-border bg-muted text-muted-foreground",
      };
  }
}

export function PromotionsTab({ cafe, busy, onSavePromotions }: PromotionsTabProps) {
  const currency = cafe.settings.currency;
  const promotions = useMemo(() => cafe.settings.promotions ?? [], [cafe.settings.promotions]);
  const categories = useMemo(
    () => resolveMenuCategories(cafe.settings.homeContent, cafe.items),
    [cafe.settings.homeContent, cafe.items],
  );
  const orderedItems = useMemo(
    () => sortMenuItemsByOrder(cafe.items, cafe.settings.homeContent),
    [cafe.items, cafe.settings.homeContent],
  );

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("priority");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<PromoFormState>(createEmptyForm);
  const [formError, setFormError] = useState<string | null>(null);
  const [itemPickerSearch, setItemPickerSearch] = useState("");
  const [simSubtotal, setSimSubtotal] = useState("250");
  const [simQty, setSimQty] = useState("3");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<Promotion | null>(null);

  const stats = useMemo(() => {
    let activeCount = 0;
    let scheduledCount = 0;
    let totalRedemptions = 0;
    for (const promo of promotions) {
      const status = getPromotionStatus(promo);
      if (status === "active") activeCount += 1;
      if (status === "scheduled") scheduledCount += 1;
      totalRedemptions += promo.usedCount ?? 0;
    }
    let totalDiscountGiven = 0;
    const discountByCode = new Map<string, number>();
    for (const sale of cafe.sales) {
      if (isExcludedStatus(sale.status)) continue;
      if (sale.promoCode && sale.promoDiscount && sale.promoDiscount > 0) {
        totalDiscountGiven += sale.promoDiscount;
        const codeKey = normalizePromoCode(sale.promoCode);
        discountByCode.set(codeKey, (discountByCode.get(codeKey) ?? 0) + sale.promoDiscount);
      }
    }
    return { activeCount, scheduledCount, totalRedemptions, totalDiscountGiven, discountByCode };
  }, [promotions, cafe.sales]);

  const filteredPromotions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = promotions
      .map((promo) => ({ promo, status: getPromotionStatus(promo) }))
      .filter(({ promo, status }) => {
        if (statusFilter === "active" && status !== "active") return false;
        if (statusFilter === "scheduled" && status !== "scheduled") return false;
        if (statusFilter === "paused" && status !== "paused") return false;
        if (statusFilter === "ended" && status !== "expired" && status !== "limit_reached") {
          return false;
        }
        if (!q) return true;
        return (
          promo.name.toLowerCase().includes(q) ||
          promo.code.toLowerCase().includes(q) ||
          (promo.notes ?? "").toLowerCase().includes(q)
        );
      });

    list.sort((a, b) => {
      if (sortBy === "most_used") {
        return (b.promo.usedCount ?? 0) - (a.promo.usedCount ?? 0);
      }
      if (sortBy === "newest") {
        return Date.parse(b.promo.createdAt) - Date.parse(a.promo.createdAt);
      }
      if (sortBy === "expiring") {
        const aEnd = a.promo.endDate ? Date.parse(a.promo.endDate) : Number.POSITIVE_INFINITY;
        const bEnd = b.promo.endDate ? Date.parse(b.promo.endDate) : Number.POSITIVE_INFINITY;
        return aEnd - bEnd;
      }
      // Default: priority descending, active first, then newest
      const activeRank = (s: PromotionStatus) =>
        s === "active" ? 0 : s === "scheduled" ? 1 : s === "paused" ? 2 : 3;
      const rankDiff = activeRank(a.status) - activeRank(b.status);
      if (rankDiff !== 0) return rankDiff;
      if ((b.promo.priority ?? 0) !== (a.promo.priority ?? 0)) {
        return (b.promo.priority ?? 0) - (a.promo.priority ?? 0);
      }
      return Date.parse(b.promo.updatedAt) - Date.parse(a.promo.updatedAt);
    });

    return list;
  }, [promotions, search, statusFilter, sortBy]);

  const openCreateDialog = () => {
    setForm(createEmptyForm());
    setFormError(null);
    setItemPickerSearch("");
    setSimSubtotal("250");
    setSimQty("3");
    setDialogOpen(true);
  };

  const openEditDialog = (promo: Promotion) => {
    setForm(promoToForm(promo));
    setFormError(null);
    setItemPickerSearch("");
    setSimSubtotal(promo.minPurchase && promo.minPurchase > 0 ? String(promo.minPurchase) : "250");
    setSimQty(String((promo.buyQty ?? 2) + (promo.getQty ?? 1)));
    setDialogOpen(true);
  };

  const openDuplicateDialog = (promo: Promotion) => {
    const existingCodes = new Set(promotions.map((p) => normalizePromoCode(p.code)));
    const nextCode = generatePromoCode(`${promo.code}2`, existingCodes);
    setForm({
      ...promoToForm(promo),
      id: null,
      name: `${promo.name} (Copy)`,
      code: nextCode,
      usedCount: 0,
      usedByCustomer: undefined,
      createdAt: undefined,
    });
    setFormError(null);
    setItemPickerSearch("");
    setDialogOpen(true);
  };

  const handleCopyCode = async (promo: Promotion) => {
    try {
      await navigator.clipboard.writeText(promo.code);
      setCopiedId(promo.id);
      toast.success(`Copied ${promo.code}`);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === promo.id ? null : cur));
      }, 1800);
    } catch {
      toast.message(`Coupon code: ${promo.code}`);
    }
  };

  const handleToggleActive = async (promo: Promotion, nextActive: boolean) => {
    const currentStatus = getPromotionStatus(promo);
    if (nextActive && currentStatus === "expired") {
      openEditDialog({ ...promo, active: true });
      toast.info("Move the end date forward and save to reactivate this expired promotion.");
      return;
    }
    const nowIso = new Date().toISOString();
    const updated = promotions.map((p) =>
      p.id === promo.id ? { ...p, active: nextActive, updatedAt: nowIso } : p,
    );
    try {
      await onSavePromotions(updated);
      toast.success(
        nextActive ? `Activated "${promo.code}".` : `Paused "${promo.code}" at checkout.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update promotion.");
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    const updated = promotions.filter((p) => p.id !== target.id);
    try {
      await onSavePromotions(updated);
      toast.success(`Deleted "${target.name}".`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete promotion.");
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanName = form.name.trim();
    if (!cleanName) {
      setFormError("Enter a promotion name.");
      return;
    }

    const cleanCode = normalizePromoCode(form.code);
    if (cleanCode.length < 2) {
      setFormError("Enter a coupon code (at least 2 letters or numbers).");
      return;
    }

    const duplicate = promotions.find(
      (p) => p.id !== form.id && normalizePromoCode(p.code) === cleanCode,
    );
    if (duplicate) {
      setFormError(`Coupon code "${cleanCode}" is already used by "${duplicate.name}".`);
      return;
    }

    const numericValue = Number(form.value);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      setFormError(
        form.type === "fixed"
          ? "Enter a valid peso discount amount greater than 0."
          : "Enter a valid percentage greater than 0.",
      );
      return;
    }
    if ((form.type === "percent" || form.type === "bogo") && numericValue > 100) {
      setFormError("Percentage off cannot exceed 100%.");
      return;
    }

    let buyQty: number | undefined;
    let getQty: number | undefined;
    if (form.type === "bogo") {
      buyQty = Math.floor(Number(form.buyQty));
      getQty = Math.floor(Number(form.getQty));
      if (!Number.isFinite(buyQty) || buyQty < 1 || buyQty > 20) {
        setFormError("Buy quantity must be between 1 and 20.");
        return;
      }
      if (!Number.isFinite(getQty) || getQty < 1 || getQty > 20) {
        setFormError("Get quantity must be between 1 and 20.");
        return;
      }
    }

    const maxDiscountRaw = form.maxDiscount.trim();
    const maxDiscount = maxDiscountRaw ? Number(maxDiscountRaw) : null;
    if (maxDiscount !== null && (!Number.isFinite(maxDiscount) || maxDiscount <= 0)) {
      setFormError("Max discount cap must be greater than 0, or leave blank for no cap.");
      return;
    }

    if (form.appliesTo === "categories" && form.categoryNames.length === 0) {
      setFormError("Select at least one category, or apply to the whole order.");
      return;
    }
    if (form.appliesTo === "items" && form.itemIds.length === 0) {
      setFormError("Select at least one menu item, or apply to the whole order.");
      return;
    }

    const minPurchaseRaw = form.minPurchase.trim();
    const minPurchase = minPurchaseRaw ? Number(minPurchaseRaw) : null;
    if (minPurchase !== null && (!Number.isFinite(minPurchase) || minPurchase < 0)) {
      setFormError("Min purchase must be 0 or greater.");
      return;
    }

    const usageLimitRaw = form.usageLimit.trim();
    const usageLimit = usageLimitRaw ? Math.floor(Number(usageLimitRaw)) : null;
    if (usageLimit !== null && (!Number.isFinite(usageLimit) || usageLimit < 1)) {
      setFormError("Usage limit must be at least 1, or leave blank for unlimited.");
      return;
    }

    const perCustRaw = form.perCustomerLimit.trim();
    const perCustomerLimit = perCustRaw ? Math.floor(Number(perCustRaw)) : null;
    if (perCustomerLimit !== null && (!Number.isFinite(perCustomerLimit) || perCustomerLimit < 1)) {
      setFormError("Per-customer limit must be at least 1, or leave blank for unlimited.");
      return;
    }

    const startDate = form.startDate.trim() || null;
    const endDate = form.endDate.trim() || null;
    if (startDate && endDate && endDate < startDate) {
      setFormError("End date cannot be earlier than start date.");
      return;
    }

    const priorityNum = form.priority.trim() === "" ? 0 : Math.trunc(Number(form.priority));
    if (!Number.isFinite(priorityNum) || priorityNum < -999 || priorityNum > 999) {
      setFormError("Priority must be an integer between -999 and 999.");
      return;
    }

    const nowIso = new Date().toISOString();
    const promoRecord: Promotion = {
      id: form.id ?? `promo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      code: cleanCode,
      type: form.type,
      value: Math.round(numericValue * 100) / 100,
      ...(form.type === "bogo" ? { buyQty, getQty } : {}),
      maxDiscount: form.type !== "fixed" ? maxDiscount : null,
      appliesTo: form.appliesTo,
      ...(form.appliesTo === "categories" ? { categoryNames: form.categoryNames } : {}),
      ...(form.appliesTo === "items" ? { itemIds: form.itemIds } : {}),
      minPurchase,
      usageLimit,
      perCustomerLimit,
      startDate,
      endDate,
      priority: priorityNum,
      active: form.active,
      stackWithLoyalty: form.stackWithLoyalty,
      showInPosQuickPick: form.showInPosQuickPick,
      notes: form.notes.trim() || undefined,
      usedCount: form.id ? form.usedCount : 0,
      ...(form.id && form.usedByCustomer ? { usedByCustomer: form.usedByCustomer } : {}),
      createdAt: form.createdAt ?? nowIso,
      updatedAt: nowIso,
    };

    const nextList = form.id
      ? promotions.map((p) => (p.id === form.id ? promoRecord : p))
      : [promoRecord, ...promotions];

    setSaving(true);
    try {
      await onSavePromotions(nextList);
      toast.success(
        form.id
          ? `Updated promotion "${promoRecord.code}".`
          : `Created promotion "${promoRecord.code}".`,
      );
      setDialogOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save promotion.");
    } finally {
      setSaving(false);
    }
  };

  // Live discount simulator for the modal
  const simulation = useMemo(() => {
    const subtotal = Math.max(0, Number(simSubtotal) || 0);
    const val = Math.max(0, Number(form.value) || 0);
    const minP = form.minPurchase.trim() ? Math.max(0, Number(form.minPurchase) || 0) : 0;
    const cap = form.maxDiscount.trim() ? Math.max(0, Number(form.maxDiscount) || 0) : 0;
    const qty = Math.max(1, Math.floor(Number(simQty) || 1));

    if (subtotal <= 0 || val <= 0) {
      return {
        eligible: false,
        note: "Enter a discount value to preview savings.",
        discount: 0,
        net: subtotal,
      };
    }
    if (minP > 0 && subtotal < minP) {
      return {
        eligible: false,
        note: `Needs ${money(minP - subtotal, currency)} more to reach ${money(minP, currency)} minimum.`,
        discount: 0,
        net: subtotal,
      };
    }

    let discount = 0;
    if (form.type === "percent") {
      discount = Math.round(subtotal * (Math.min(100, val) / 100) * 100) / 100;
    } else if (form.type === "fixed") {
      discount = Math.min(subtotal, val);
    } else {
      const bQty = Math.max(1, Math.floor(Number(form.buyQty) || 2));
      const gQty = Math.max(1, Math.floor(Number(form.getQty) || 1));
      const bundle = bQty + gQty;
      if (qty < bundle) {
        return {
          eligible: false,
          note: `Add ${bundle - qty} more item${bundle - qty === 1 ? "" : "s"} for Buy ${bQty} Get ${gQty}.`,
          discount: 0,
          net: subtotal,
        };
      }
      const avgUnit = subtotal / qty;
      const bundles = Math.floor(qty / bundle);
      discount = Math.round(bundles * gQty * avgUnit * (Math.min(100, val) / 100) * 100) / 100;
    }

    if (form.type !== "fixed" && cap > 0) {
      discount = Math.min(discount, cap);
    }
    discount = Math.min(subtotal, Math.round(discount * 100) / 100);
    return {
      eligible: true,
      note:
        form.type !== "fixed" && cap > 0 && discount >= cap
          ? `Capped at max discount ${money(cap, currency)}.`
          : "Eligible at checkout.",
      discount,
      net: Math.max(0, Math.round((subtotal - discount) * 100) / 100),
    };
  }, [
    simSubtotal,
    simQty,
    form.value,
    form.minPurchase,
    form.maxDiscount,
    form.type,
    form.buyQty,
    form.getQty,
    currency,
  ]);

  const filteredPickerItems = useMemo(() => {
    const q = itemPickerSearch.trim().toLowerCase();
    if (!q) return orderedItems;
    return orderedItems.filter(
      (i) => i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q),
    );
  }, [orderedItems, itemPickerSearch]);

  const toggleCategory = (cat: string) => {
    setForm((prev) => ({
      ...prev,
      categoryNames: prev.categoryNames.includes(cat)
        ? prev.categoryNames.filter((c) => c !== cat)
        : [...prev.categoryNames, cat],
    }));
  };

  const toggleItem = (itemId: string) => {
    setForm((prev) => ({
      ...prev,
      itemIds: prev.itemIds.includes(itemId)
        ? prev.itemIds.filter((id) => id !== itemId)
        : [...prev.itemIds, itemId],
    }));
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">Promotions</h1>
          <p className="text-xs text-muted-foreground">
            Create coupon codes and discount rules your cashiers apply at POS checkout.
          </p>
        </div>
        <Button type="button" size="sm" onClick={openCreateDialog} disabled={busy}>
          <Plus className="mr-1.5 size-4" />
          New Promotion
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Active Promos</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-foreground">
            {stats.activeCount}
            <span className="ml-1 text-xs font-normal text-muted-foreground">
              / {promotions.length}
            </span>
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Scheduled</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-foreground">
            {stats.scheduledCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Total Redemptions</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-foreground">
            {stats.totalRedemptions}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card px-3.5 py-2.5">
          <p className="text-[11px] font-medium text-muted-foreground">Discounts Given</p>
          <p className="mt-0.5 font-mono text-lg font-bold tabular-nums text-foreground">
            {money(stats.totalDiscountGiven, currency)}
          </p>
        </div>
      </div>

      {/* Search + Status Filters + Sort */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-2.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search promotion name, coupon code, or note..."
            className="h-8 pl-8 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              { id: "all", label: "All" },
              { id: "active", label: "Active" },
              { id: "scheduled", label: "Scheduled" },
              { id: "paused", label: "Paused" },
              { id: "ended", label: "Ended" },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setStatusFilter(chip.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                statusFilter === chip.id
                  ? "bg-foreground text-background"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
        <select
          aria-label="Sort promotions"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="h-8 rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-ring"
        >
          <option value="priority">Sort: Priority</option>
          <option value="most_used">Sort: Most used</option>
          <option value="newest">Sort: Newest</option>
          <option value="expiring">Sort: Expiring soon</option>
        </select>
      </div>

      {/* Empty State or List */}
      {promotions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <TicketPercent className="mx-auto size-9 text-muted-foreground" />
          <h2 className="mt-3 text-base font-bold text-foreground">No promotions yet</h2>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Create percentage off, fixed peso off, or Buy X Get Y coupon codes with usage limits,
            date schedules, and category or item targeting.
          </p>
          <Button type="button" size="sm" className="mt-4" onClick={openCreateDialog}>
            <Plus className="mr-1.5 size-4" />
            Create your first promotion
          </Button>
        </div>
      ) : filteredPromotions.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <p className="text-sm font-medium text-foreground">No promotions match your filters</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Try clearing your search or switching the status filter.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => {
              setSearch("");
              setStatusFilter("all");
            }}
          >
            Reset filters
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          {filteredPromotions.map(({ promo, status }) => {
            const meta = statusMeta(status);
            const usagePct =
              promo.usageLimit && promo.usageLimit > 0
                ? Math.min(100, Math.round(((promo.usedCount ?? 0) / promo.usageLimit) * 100))
                : null;
            const totalPromoDiscount =
              stats.discountByCode.get(normalizePromoCode(promo.code)) ?? 0;

            return (
              <div
                key={promo.id}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  {/* Left: identity & rules */}
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                      >
                        <span className={`size-1.5 rounded-full ${meta.dotClass}`} />
                        {meta.label}
                      </span>
                      <h3 className="text-sm font-bold text-foreground">{promo.name}</h3>
                      {promo.priority !== 0 && (
                        <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                          Priority {promo.priority}
                        </span>
                      )}
                      {promo.showInPosQuickPick && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                          <Zap className="size-2.5" />
                          POS Quick-Pick
                        </span>
                      )}
                    </div>

                    {/* Code + summary row */}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyCode(promo)}
                        title="Click to copy coupon code"
                        className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-foreground/25 bg-muted/60 px-2.5 py-1 font-mono text-xs font-bold tracking-wider text-foreground transition-colors hover:bg-muted"
                      >
                        <Tag className="size-3 text-muted-foreground" />
                        {promo.code}
                        {copiedId === promo.id ? (
                          <Check className="size-3 text-emerald-600" />
                        ) : (
                          <Copy className="size-3 text-muted-foreground" />
                        )}
                      </button>
                      <span className="text-xs font-medium text-foreground">
                        {formatPromotionSummary(promo, currency)}
                      </span>
                    </div>

                    {/* Metadata row */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="size-3" />
                        {promo.startDate || promo.endDate
                          ? `${promo.startDate ?? "Now"} → ${promo.endDate ?? "No expiry"}`
                          : "No expiry date"}
                      </span>
                      {promo.perCustomerLimit && (
                        <span>Max {promo.perCustomerLimit} / customer</span>
                      )}
                      <span>
                        {promo.stackWithLoyalty === false
                          ? "Cannot stack with Loyalty"
                          : "Stacks with Loyalty"}
                      </span>
                      {totalPromoDiscount > 0 && (
                        <span className="font-mono font-medium text-foreground">
                          {money(totalPromoDiscount, currency)} given
                        </span>
                      )}
                    </div>

                    {promo.notes && (
                      <p className="rounded-md bg-muted/50 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                        Cashier note: {promo.notes}
                      </p>
                    )}

                    {/* Usage bar */}
                    <div className="flex max-w-sm items-center gap-2.5 pt-0.5">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full transition-all ${
                            status === "limit_reached" ? "bg-rose-500" : "bg-foreground/75"
                          }`}
                          style={{
                            width:
                              usagePct !== null
                                ? `${usagePct}%`
                                : promo.usedCount > 0
                                  ? "24%"
                                  : "0%",
                          }}
                        />
                      </div>
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                        {promo.usageLimit
                          ? `${promo.usedCount ?? 0} / ${promo.usageLimit} uses`
                          : `${promo.usedCount ?? 0} uses · Unlimited`}
                      </span>
                    </div>
                  </div>

                  {/* Right: Active toggle + action buttons */}
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs">
                      <span className="text-[11px] font-medium text-muted-foreground">
                        {status === "expired" ? "Ended" : promo.active ? "Active" : "Off"}
                      </span>
                      <Switch
                        checked={status !== "expired" && promo.active}
                        disabled={busy}
                        onCheckedChange={(checked) => handleToggleActive(promo, checked)}
                        aria-label={`Toggle ${promo.name}`}
                      />
                    </label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5 text-xs"
                      onClick={() => openEditDialog(promo)}
                      disabled={busy}
                    >
                      <Edit3 className="mr-1 size-3.5" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      title="Duplicate promotion"
                      onClick={() => openDuplicateDialog(promo)}
                      disabled={busy}
                    >
                      <Copy className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-8 text-destructive hover:text-destructive"
                      title="Delete promotion"
                      onClick={() => setDeleteTarget(promo)}
                      disabled={busy}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Promotion Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto p-0">
          <form onSubmit={handleSaveForm}>
            <DialogHeader className="border-b border-border px-5 py-4">
              <DialogTitle className="text-base font-bold">
                {form.id ? "Edit Promotion" : "New Promotion"}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Configure coupon rules, schedule, limits, and checkout behavior.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 px-5 py-4">
              {formError && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  {formError}
                </div>
              )}

              {/* Name */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground" htmlFor="promo-name">
                  Name *
                </label>
                <Input
                  id="promo-name"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="e.g., Summer Sale 10% Off"
                  maxLength={80}
                  required
                />
              </div>

              {/* Coupon Code */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground" htmlFor="promo-code">
                  Coupon Code *
                </label>
                <div className="flex gap-2">
                  <Input
                    id="promo-code"
                    value={form.code}
                    onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                    placeholder="e.g., SUMMER2026"
                    maxLength={32}
                    className="font-mono uppercase tracking-wider"
                    required
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0"
                    onClick={() => {
                      const existing = new Set(
                        promotions
                          .filter((p) => p.id !== form.id)
                          .map((p) => normalizePromoCode(p.code)),
                      );
                      setForm((f) => ({
                        ...f,
                        code: generatePromoCode(f.name, existing),
                      }));
                    }}
                  >
                    <Sparkles className="mr-1.5 size-3.5" />
                    Generate
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  The cashier enters this code at checkout to apply the promotion.
                </p>
              </div>

              {/* Type + Value */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground" htmlFor="promo-type">
                    Type *
                  </label>
                  <select
                    id="promo-type"
                    value={form.type}
                    onChange={(e) => {
                      const nextType = e.target.value as PromotionType;
                      setForm((f) => ({
                        ...f,
                        type: nextType,
                        value:
                          nextType === "bogo" && !f.value
                            ? "100"
                            : nextType !== "bogo" && f.type === "bogo" && f.value === "100"
                              ? "10"
                              : f.value,
                      }));
                    }}
                    className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="percent">Percentage Off</option>
                    <option value="fixed">Fixed Amount Off ({currency})</option>
                    <option value="bogo">Buy X Get Y</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground" htmlFor="promo-value">
                    {form.type === "fixed"
                      ? `Value * (${currency})`
                      : form.type === "bogo"
                        ? "Reward Discount * (%)"
                        : "Value * (%)"}
                  </label>
                  <Input
                    id="promo-value"
                    type="number"
                    min="0.01"
                    max={form.type === "fixed" ? "1000000" : "100"}
                    step="0.01"
                    value={form.value}
                    onChange={(e) => setForm((f) => ({ ...f, value: e.target.value }))}
                    placeholder={
                      form.type === "fixed"
                        ? "e.g., 50"
                        : form.type === "bogo"
                          ? "100 = Free"
                          : "e.g., 10"
                    }
                    required
                  />
                </div>
              </div>

              {/* BOGO Quantities + Max Cap */}
              {form.type === "bogo" && (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/35 p-3">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground" htmlFor="promo-buy">
                      Buy Qty *
                    </label>
                    <Input
                      id="promo-buy"
                      type="number"
                      min="1"
                      max="20"
                      value={form.buyQty}
                      onChange={(e) => setForm((f) => ({ ...f, buyQty: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-foreground" htmlFor="promo-get">
                      Get Qty *
                    </label>
                    <Input
                      id="promo-get"
                      type="number"
                      min="1"
                      max="20"
                      value={form.getQty}
                      onChange={(e) => setForm((f) => ({ ...f, getQty: e.target.value }))}
                    />
                  </div>
                  <p className="col-span-2 text-[11px] text-muted-foreground">
                    Discounts the lowest-priced qualifying item(s) in each bundle (100% = Free).
                  </p>
                </div>
              )}

              {form.type !== "fixed" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground" htmlFor="promo-cap">
                    Max Discount Cap ({currency})
                  </label>
                  <Input
                    id="promo-cap"
                    type="number"
                    min="1"
                    step="1"
                    value={form.maxDiscount}
                    onChange={(e) => setForm((f) => ({ ...f, maxDiscount: e.target.value }))}
                    placeholder="No cap (optional, e.g., 150)"
                  />
                </div>
              )}

              {/* Applies To */}
              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground" htmlFor="promo-scope">
                  Applies to
                </label>
                <select
                  id="promo-scope"
                  value={form.appliesTo}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, appliesTo: e.target.value as PromotionScope }))
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="order">The whole order</option>
                  <option value="categories">Specific categories</option>
                  <option value="items">Specific menu items</option>
                </select>

                {form.appliesTo === "categories" && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                      Select qualifying categories ({form.categoryNames.length} selected)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {categories.map((cat) => {
                        const selected = form.categoryNames.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleCategory(cat)}
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                              selected
                                ? "border-foreground bg-foreground text-background"
                                : "border-border bg-background text-foreground hover:bg-muted"
                            }`}
                          >
                            {cat}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {form.appliesTo === "items" && (
                  <div className="space-y-2 rounded-lg border border-border bg-muted/30 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-medium text-muted-foreground">
                        Select qualifying menu items ({form.itemIds.length} selected)
                      </p>
                      {form.itemIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, itemIds: [] }))}
                          className="text-[11px] font-medium text-muted-foreground underline hover:text-foreground"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <Input
                      value={itemPickerSearch}
                      onChange={(e) => setItemPickerSearch(e.target.value)}
                      placeholder="Filter menu items..."
                      className="h-8 text-xs"
                    />
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {filteredPickerItems.map((item) => {
                        const checked = form.itemIds.includes(item.id);
                        return (
                          <label
                            key={item.id}
                            className={`flex cursor-pointer items-center justify-between rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                              checked
                                ? "border-foreground/40 bg-foreground/5 font-medium"
                                : "border-transparent bg-background hover:bg-muted/60"
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleItem(item.id)}
                                className="accent-foreground"
                              />
                              <span className="truncate">{item.name}</span>
                            </span>
                            <span className="ml-2 shrink-0 font-mono text-[11px] text-muted-foreground">
                              {money(item.price, currency)}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Min Purchase + Usage Limit */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground" htmlFor="promo-min">
                    Min Purchase ({currency})
                  </label>
                  <Input
                    id="promo-min"
                    type="number"
                    min="0"
                    step="1"
                    value={form.minPurchase}
                    onChange={(e) => setForm((f) => ({ ...f, minPurchase: e.target.value }))}
                    placeholder="No minimum"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground" htmlFor="promo-limit">
                    Usage Limit
                  </label>
                  <Input
                    id="promo-limit"
                    type="number"
                    min="1"
                    step="1"
                    value={form.usageLimit}
                    onChange={(e) => setForm((f) => ({ ...f, usageLimit: e.target.value }))}
                    placeholder="Unlimited"
                  />
                </div>
              </div>

              {/* Start Date + End Date */}
              <div className="space-y-2">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground" htmlFor="promo-start">
                      Start Date
                    </label>
                    <Input
                      id="promo-start"
                      type="date"
                      value={form.startDate}
                      onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-foreground" htmlFor="promo-end">
                      End Date
                    </label>
                    <Input
                      id="promo-end"
                      type="date"
                      value={form.endDate}
                      onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted-foreground">Quick schedule:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        startDate: f.startDate || toLocalYmd(new Date()),
                        endDate: addDaysYmd(7),
                      }))
                    }
                    className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    +7 days
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        startDate: f.startDate || toLocalYmd(new Date()),
                        endDate: addDaysYmd(30),
                      }))
                    }
                    className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    +30 days
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        startDate: f.startDate || toLocalYmd(new Date()),
                        endDate: endOfMonthYmd(),
                      }))
                    }
                    className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    End of month
                  </button>
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, startDate: "", endDate: "" }))}
                    className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    No expiry
                  </button>
                </div>
              </div>

              {/* Priority + Per-Customer Limit */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-foreground" htmlFor="promo-priority">
                    Priority
                  </label>
                  <Input
                    id="promo-priority"
                    type="number"
                    min="-999"
                    max="999"
                    value={form.priority}
                    onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    className="text-xs font-semibold text-foreground"
                    htmlFor="promo-per-customer"
                  >
                    Per-Customer Limit
                  </label>
                  <Input
                    id="promo-per-customer"
                    type="number"
                    min="1"
                    step="1"
                    value={form.perCustomerLimit}
                    onChange={(e) => setForm((f) => ({ ...f, perCustomerLimit: e.target.value }))}
                    placeholder="Unlimited"
                  />
                </div>
              </div>

              {/* Active Card (matches reference UX) */}
              <div className="flex items-start justify-between gap-4 rounded-xl border border-border bg-background p-3.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-foreground">Active</p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    When off, the code is refused at checkout. A promotion turns off on its own
                    after its end date; move the end date and switch it back on to reuse it.
                  </p>
                </div>
                <Switch
                  checked={form.active}
                  onCheckedChange={(checked) => setForm((f) => ({ ...f, active: checked }))}
                  aria-label="Promotion active"
                />
              </div>

              {/* Advanced POS Controls */}
              <div className="space-y-2.5 rounded-xl border border-border bg-muted/25 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Checkout & Cashier Options
                </p>
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-foreground">
                      Allow stacking with Loyalty Rewards
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Turn off to prevent combining this coupon with a free stamp/points reward.
                    </p>
                  </div>
                  <Switch
                    checked={form.stackWithLoyalty}
                    onCheckedChange={(checked) =>
                      setForm((f) => ({ ...f, stackWithLoyalty: checked }))
                    }
                    aria-label="Allow stacking with loyalty rewards"
                  />
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-2.5">
                  <div>
                    <p className="text-xs font-medium text-foreground">
                      Show as quick-pick button in POS
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Displays a one-tap shortcut in the Till alongside typing the code manually.
                    </p>
                  </div>
                  <Switch
                    checked={form.showInPosQuickPick}
                    onCheckedChange={(checked) =>
                      setForm((f) => ({ ...f, showInPosQuickPick: checked }))
                    }
                    aria-label="Show as quick-pick in POS"
                  />
                </div>
                <div className="border-t border-border/60 pt-2.5">
                  <label
                    className="mb-1 block text-xs font-medium text-foreground"
                    htmlFor="promo-notes"
                  >
                    Cashier Note (optional)
                  </label>
                  <Input
                    id="promo-notes"
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    placeholder="e.g., Ask customer to show Instagram story"
                    maxLength={240}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              {/* Live Checkout Simulator */}
              <div className="rounded-xl border border-border bg-card p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Live Checkout Preview
                  </p>
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      Order ({currency})
                      <Input
                        type="number"
                        min="0"
                        value={simSubtotal}
                        onChange={(e) => setSimSubtotal(e.target.value)}
                        className="h-7 w-20 px-2 font-mono text-xs"
                      />
                    </label>
                    {form.type === "bogo" && (
                      <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                        Qty
                        <Input
                          type="number"
                          min="1"
                          value={simQty}
                          onChange={(e) => setSimQty(e.target.value)}
                          className="h-7 w-14 px-2 font-mono text-xs"
                        />
                      </label>
                    )}
                  </div>
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-center">
                  <div>
                    <p className="text-[10px] text-muted-foreground">Subtotal</p>
                    <p className="font-mono text-xs font-semibold tabular-nums text-foreground">
                      {money(Math.max(0, Number(simSubtotal) || 0), currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Discount</p>
                    <p
                      className={`font-mono text-xs font-bold tabular-nums ${
                        simulation.discount > 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-muted-foreground"
                      }`}
                    >
                      -{money(simulation.discount, currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground">Customer Pays</p>
                    <p className="font-mono text-xs font-bold tabular-nums text-foreground">
                      {money(simulation.net, currency)}
                    </p>
                  </div>
                </div>
                <p
                  className={`mt-1.5 text-[11px] ${
                    simulation.eligible
                      ? "text-muted-foreground"
                      : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {simulation.note}
                </p>
              </div>
            </div>

            <DialogFooter className="border-t border-border bg-muted/20 px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDialogOpen(false)}
                disabled={saving}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving || busy}>
                {saving ? "Saving..." : form.id ? "Save Changes" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete promotion?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget
                ? `Removing "${deleteTarget.name}" (${deleteTarget.code}) will immediately stop cashiers from applying this coupon code at checkout. Past sales history will be preserved.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirmed}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
