// What the ordering website, staff console, and server agree on. Safe to import anywhere.
import { z } from "zod";

import {
  deliveryOrderRequestSchema,
  deliverySettingsSchema,
  type DeliverySettings,
  type OrderDeliveryInfo,
} from "./delivery";

export const DEFAULT_GCASH_NUMBER = "09089289389";

export const UNITS = ["g", "ml", "pc"] as const;
export type Unit = (typeof UNITS)[number];

export const CATEGORIES = ["Coffee", "Not coffee", "Pastry"] as const;
export type BuiltInCategory = (typeof CATEGORIES)[number];
export type Category = string;

/** Returns true if the category is one of the 3 built-in default menu categories. */
export function isBuiltInCategory(category: string): category is BuiltInCategory {
  return (CATEGORIES as readonly string[]).includes(category);
}

/** Maps a custom category to a safe built-in DB column value so CHECK constraints never fail. */
export function toDbCategory(category: string): BuiltInCategory {
  return isBuiltInCategory(category) ? category : "Coffee";
}

export const PAYMENTS = ["Cash", "GCash", "Card"] as const;
export type Payment = (typeof PAYMENTS)[number];

export const ORDER_STATUSES = [
  "new",
  "preparing",
  "ready",
  "done",
  "declined",
  "voided",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const EXCLUDED_STATUSES: ReadonlySet<string> = new Set(["declined", "voided", "cancelled"]);

export function isExcludedStatus(status: string): boolean {
  return EXCLUDED_STATUSES.has(status);
}

export const PH_MOBILE_REGEX = /^09\d{9}$/;

/**
 * Normalizes valid Philippine mobile formats (09XXXXXXXXX, 639XXXXXXXXX, +639XXXXXXXXX,
 * 00639XXXXXXXXX, 9XXXXXXXXX, with optional spaces/hyphens/symbols) to "09XXXXXXXXX".
 * Returns null if the number is incomplete, too long, or not a valid PH mobile number.
 */
export function normalizePhilippineMobile(raw: string): string | null {
  const digits = raw.replace(/\D/g, "");
  if (PH_MOBILE_REGEX.test(digits)) {
    return digits;
  }
  if (/^639\d{9}$/.test(digits)) {
    return `0${digits.slice(2)}`;
  }
  if (/^00639\d{9}$/.test(digits)) {
    return `0${digits.slice(4)}`;
  }
  if (/^9\d{9}$/.test(digits)) {
    return `0${digits}`;
  }
  return null;
}

/** Validates a Philippine mobile number and returns a clear, customer-friendly error message if invalid. */
export function validatePhilippineMobile(
  raw: string,
): { ok: true; normalized: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: "Enter your mobile number (e.g. 09171234567)." };
  }
  const normalized = normalizePhilippineMobile(trimmed);
  if (normalized) {
    return { ok: true, normalized };
  }
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) {
    return { ok: false, message: "Enter your mobile number (e.g. 09171234567)." };
  }
  if (digits.startsWith("09")) {
    if (digits.length < 11) {
      return {
        ok: false,
        message:
          "Mobile number is incomplete — enter 11 digits starting with 09 (e.g. 09171234567).",
      };
    }
    return {
      ok: false,
      message: "Mobile number must be exactly 11 digits (09XXXXXXXXX).",
    };
  }
  if (digits.startsWith("00639")) {
    if (digits.length < 14) {
      return {
        ok: false,
        message:
          "Mobile number is incomplete — finish entering your 11-digit Philippine mobile number.",
      };
    }
    return {
      ok: false,
      message: "Mobile number has too many digits — it must normalize to 11 digits (09XXXXXXXXX).",
    };
  }
  if (digits.startsWith("639")) {
    if (digits.length < 12) {
      return {
        ok: false,
        message:
          "Mobile number is incomplete — finish entering your 11-digit Philippine mobile number.",
      };
    }
    return {
      ok: false,
      message: "Mobile number has too many digits — it must normalize to 11 digits (09XXXXXXXXX).",
    };
  }
  if (digits.startsWith("9")) {
    if (digits.length < 10) {
      return {
        ok: false,
        message:
          "Mobile number is incomplete — enter 11 digits starting with 09 (e.g. 09171234567).",
      };
    }
    return {
      ok: false,
      message: "Mobile number has too many digits — it must normalize to 11 digits (09XXXXXXXXX).",
    };
  }
  return {
    ok: false,
    message:
      "Enter a valid Philippine mobile number (09XXXXXXXXX, +639XXXXXXXXX, 639XXXXXXXXX, or 9XXXXXXXXX).",
  };
}

/**
 * Cleans and auto-formats live typing or pasted input into Philippine mobile digits ("09XXXXXXXXX").
 * Strips spaces/symbols, converts +639 / 639 / 00639 / 9XXXXXXXXX prefixes automatically,
 * and caps valid 09 numbers at 11 digits.
 */
export function formatPhilippineMobileInput(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00639")) {
    return `09${digits.slice(5)}`.slice(0, 11);
  }
  if (digits.startsWith("639")) {
    return `09${digits.slice(3)}`.slice(0, 11);
  }
  if (digits.startsWith("09")) {
    return digits.slice(0, 11);
  }
  if (digits.startsWith("9")) {
    if (digits.length >= 10) {
      return `0${digits}`.slice(0, 11);
    }
    return digits;
  }
  if (
    digits === "0" ||
    digits === "6" ||
    digits === "63" ||
    digits === "00" ||
    digits === "006" ||
    digits === "0063"
  ) {
    return digits;
  }
  return digits.slice(0, 11);
}

export const UNLINKED_MEMBER_PREFIX = "member:";

export function isUnlinkedMemberKey(key: string | null | undefined): boolean {
  return Boolean(key && key.trim().toLowerCase().startsWith(UNLINKED_MEMBER_PREFIX));
}

export function makeUnlinkedMemberKey(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `${UNLINKED_MEMBER_PREFIX}${slug || "guest"}`;
}

export function normalizeLoyaltyKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.toLowerCase().startsWith(UNLINKED_MEMBER_PREFIX)) {
    return trimmed.toLowerCase().slice(0, 64);
  }
  return normalizePhoneDigits(trimmed);
}

export function isValidLoyaltyKey(raw: string): boolean {
  const key = normalizeLoyaltyKey(raw);
  if (isUnlinkedMemberKey(key)) {
    return key.length > UNLINKED_MEMBER_PREFIX.length;
  }
  return key.length >= 7;
}

export const LARGE_CUP_UPCHARGE = 20;

export function sizeUpchargeForOrderLine(size?: string | null): number {
  if (!size) return 0;
  return size.toLowerCase().includes("16oz") ? LARGE_CUP_UPCHARGE : 0;
}

export const orderInput = z
  .object({
    name: z.string().trim().min(2, "Tell us your name").max(60),
    phone: z
      .string()
      .transform((v) => v.trim())
      .superRefine((v, ctx) => {
        const check = validatePhilippineMobile(v);
        if (!check.ok) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: check.message });
        }
      })
      .transform((v) => normalizePhilippineMobile(v) ?? v.replace(/\D/g, "")),
    payment: z.enum(["GCash", "Cash"]),
    paymentMethodId: z.string().trim().min(1).max(60).optional(),
    paymentMethod: z.string().trim().min(1).max(60).optional(),
    fulfillment: z.enum(["pickup", "delivery"]).optional(),
    delivery: deliveryOrderRequestSchema.optional(),
    lines: z
      .array(
        z.object({
          itemId: z.string().min(1).max(80),
          qty: z.number().int().min(1).max(20),
          size: z.string().trim().min(1).max(60).optional(),
          addons: z.array(z.string().trim().min(1).max(80)).max(24).optional(),
        }),
      )
      .min(1)
      .max(30),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment === "delivery" && (!v.delivery || v.delivery.address.trim().length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Enter your complete delivery address for Lalamove.",
        path: ["delivery", "address"],
      });
    }
  });
export type OrderInput = z.input<typeof orderInput>;

export interface Ingredient {
  id: string;
  name: string;
  unit: Unit;
  packSize: number;
  packCost: number;
  stock: number;
  lowAt: number;
}

export interface RecipeLine {
  ingredientId: string;
  qty: number;
}

export interface IngredientYield {
  /** Grams of dry ingredient (e.g. 18g coffee beans) used per brew/extraction. */
  doseQty: number;
  /** Grams/ml of liquid extracted (e.g. 40g/ml espresso). */
  extractedMl: number;
}

export const ingredientYieldSchema = z.object({
  doseQty: z.number().positive().max(10_000),
  extractedMl: z.number().positive().max(50_000),
});

export function yieldRatio(entry?: IngredientYield | null): number {
  if (!entry || !(entry.doseQty > 0) || !(entry.extractedMl > 0)) return 0;
  return entry.extractedMl / entry.doseQty;
}

export function extractedVolumeMl(qty: number, entry?: IngredientYield | null): number {
  if (!(qty > 0)) return 0;
  const ratio = yieldRatio(entry);
  if (ratio <= 0) return 0;
  return Math.round(qty * ratio * 10) / 10;
}

export function recipeVolumeSummary(
  item: Pick<MenuItem, "recipe">,
  ingredients: Ingredient[],
  yields?: Record<string, IngredientYield> | null,
): {
  extractedMl: number;
  liquidMl: number;
  otherGrams: number;
  totalMl: number;
  shots: number;
  hasYieldData: boolean;
  excludedNames: string[];
} {
  let extractedMl = 0;
  let liquidMl = 0;
  let otherGrams = 0;
  let shots = 0;
  let hasYieldData = false;
  const excludedNames: string[] = [];

  for (const line of item.recipe) {
    if (!(line.qty > 0)) continue;
    const ing = ingredients.find((i) => i.id === line.ingredientId);
    if (!ing) continue;
    const y = yields?.[ing.id];
    if (y && y.doseQty > 0 && y.extractedMl > 0) {
      hasYieldData = true;
      extractedMl += line.qty * (y.extractedMl / y.doseQty);
      shots += line.qty / y.doseQty;
    } else if (ing.unit === "ml") {
      liquidMl += line.qty;
    } else if (ing.unit === "g") {
      otherGrams += line.qty;
    } else if (ing.unit === "pc") {
      excludedNames.push(ing.name);
    }
  }

  const roundedExtracted = Math.round(extractedMl * 10) / 10;
  const roundedLiquid = Math.round(liquidMl * 10) / 10;
  const roundedOther = Math.round(otherGrams * 10) / 10;
  return {
    extractedMl: roundedExtracted,
    liquidMl: roundedLiquid,
    otherGrams: roundedOther,
    totalMl: Math.round((roundedExtracted + roundedLiquid + roundedOther) * 10) / 10,
    shots: Math.round(shots * 100) / 100,
    hasYieldData,
    excludedNames,
  };
}

export function formatRecipeVolumeBreakdown(vol: {
  extractedMl: number;
  liquidMl: number;
  otherGrams: number;
}): string {
  const parts: string[] = [];
  if (vol.extractedMl > 0) parts.push(`${vol.extractedMl} ml extracted`);
  if (vol.liquidMl > 0) parts.push(`${vol.liquidMl} ml liquid`);
  if (vol.otherGrams > 0) parts.push(`${vol.otherGrams} g other`);
  return parts.join(" + ");
}

export type DrinkSweetnessLevel = "100%" | "75%" | "50%";

export interface BottleSizeOption {
  id: string;
  ml: number;
  label?: string | undefined;
  price: number;
}

export const bottleSizeOptionSchema = z.object({
  id: z.string().trim().min(1).max(40),
  ml: z.number().int().min(50).max(5000),
  label: z.string().trim().max(40).optional(),
  price: z.number().min(0).max(100_000),
});

export interface CustomOptionChoice {
  id: string;
  label: string;
  price: number;
}

export interface CustomOptionGroup {
  id: string;
  name: string;
  multiSelect: boolean;
  options: CustomOptionChoice[];
}

export const customOptionChoiceSchema = z.object({
  id: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(40),
  price: z.number().finite().min(0).max(100_000),
});

export const customOptionGroupSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  multiSelect: z.boolean().default(false),
  options: z.array(customOptionChoiceSchema).max(20),
});

export interface DrinkOptionsConfig {
  temperatureEnabled: boolean;
  hotAvailable: boolean;
  icedAvailable: boolean;
  bottleAvailable?: boolean | undefined;
  bottleSizes?: BottleSizeOption[] | undefined;
  cupSizeEnabled: boolean;
  regularSizeAvailable: boolean;
  largeSizeAvailable: boolean;
  sweetnessEnabled: boolean;
  sweetnessLevels: DrinkSweetnessLevel[];
  customGroups?: CustomOptionGroup[] | undefined;
}

export const drinkOptionsSchema = z.object({
  temperatureEnabled: z.boolean().default(true),
  hotAvailable: z.boolean().default(true),
  icedAvailable: z.boolean().default(true),
  bottleAvailable: z.boolean().optional(),
  bottleSizes: z.array(bottleSizeOptionSchema).max(12).optional(),
  cupSizeEnabled: z.boolean().default(true),
  regularSizeAvailable: z.boolean().default(true),
  largeSizeAvailable: z.boolean().default(true),
  sweetnessEnabled: z.boolean().default(true),
  sweetnessLevels: z
    .array(z.enum(["100%", "75%", "50%"]))
    .max(3)
    .default(["100%", "75%", "50%"]),
  customGroups: z.array(customOptionGroupSchema).max(12).optional(),
});

export function formatBottleDisplayLabel(opt: Pick<BottleSizeOption, "ml" | "label">): string {
  const custom = opt.label?.trim();
  if (custom) return custom;
  if (opt.ml === 1000) return "1 Liter";
  return `${opt.ml}ml`;
}

export function formatBottleOrderSize(opt: Pick<BottleSizeOption, "ml" | "label">): string {
  const display = formatBottleDisplayLabel(opt);
  if (/\d+\s*ml/i.test(display)) return display;
  return `${display} (${opt.ml}ml)`;
}

export function defaultBottleSizesForPrice(basePrice: number): BottleSizeOption[] {
  const safeBase = Math.max(0, Math.round(basePrice));
  const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
  return [
    {
      id: "bottle-500ml",
      ml: 500,
      label: "500ml",
      price: safeBase > 0 ? round5(safeBase * 1.4) : 180,
    },
    {
      id: "bottle-1000ml",
      ml: 1000,
      label: "1 Liter",
      price: safeBase > 0 ? round5(safeBase * 2.2) : 280,
    },
  ];
}

export function resolveItemBottleSizes(item: {
  price: number;
  drinkOptions?: DrinkOptionsConfig | undefined;
}): BottleSizeOption[] {
  const configured = item.drinkOptions?.bottleSizes;
  if (configured && configured.length > 0) {
    return configured;
  }
  return defaultBottleSizesForPrice(item.price);
}

export function matchBottleSizeOption(
  item: { price: number; drinkOptions?: DrinkOptionsConfig | undefined },
  size?: string | null,
): BottleSizeOption | null {
  const clean = size?.trim().toLowerCase();
  if (!clean) return null;
  const sizes = resolveItemBottleSizes(item);
  for (const opt of sizes) {
    const orderSize = formatBottleOrderSize(opt).toLowerCase();
    const display = formatBottleDisplayLabel(opt).toLowerCase();
    const mlLabel = `${opt.ml}ml`;
    if (
      clean === orderSize ||
      clean === display ||
      clean === mlLabel ||
      clean === opt.id.toLowerCase()
    ) {
      return opt;
    }
  }
  return null;
}

/**
 * Calculates total extra upcharge from owner-configured custom option groups matching order addons.
 * Uses only server-configured option prices and respects single-select per group.
 */
export function resolveCustomAddonsUpcharge(
  item: { drinkOptions?: DrinkOptionsConfig | undefined },
  addons?: string[] | null,
): number {
  const groups = item.drinkOptions?.customGroups;
  if (!groups || groups.length === 0 || !addons || addons.length === 0) return 0;

  let extra = 0;
  const matchedSingleGroup = new Set<string>();
  const matchedOptionKey = new Set<string>();

  for (const rawAddon of addons) {
    const clean = rawAddon.trim().toLowerCase();
    if (!clean || clean.startsWith("note:")) continue;
    for (const group of groups) {
      const groupPrefix = `${group.name.trim().toLowerCase()}:`;
      for (const opt of group.options) {
        const labelLower = opt.label.trim().toLowerCase();
        const fullKey = `${groupPrefix} ${labelLower}`;
        if (clean === fullKey || (!clean.includes(":") && clean === labelLower)) {
          const dedupeKey = `${group.id}::${opt.id}`;
          if (matchedOptionKey.has(dedupeKey)) break;
          if (!group.multiSelect && matchedSingleGroup.has(group.id)) break;
          matchedOptionKey.add(dedupeKey);
          if (!group.multiSelect) matchedSingleGroup.add(group.id);
          extra += Math.max(0, Number(opt.price) || 0);
          break;
        }
      }
    }
  }
  return extra;
}

export function resolveOrderLineUnitPrice(
  item: { price: number; drinkOptions?: DrinkOptionsConfig | undefined },
  size?: string | null,
  addons?: string[] | null,
): number {
  const customExtra = resolveCustomAddonsUpcharge(item, addons);
  const matchedBottle = matchBottleSizeOption(item, size);
  if (matchedBottle) return matchedBottle.price + customExtra;
  if (addons?.some((a) => a.trim().toLowerCase() === "bottle")) {
    const fallbackBottle = resolveItemBottleSizes(item)[0];
    if (fallbackBottle) return fallbackBottle.price + customExtra;
  }
  const cupUpcharge = size && size.toLowerCase().includes("16oz") ? 20 : 0;
  return Number(item.price) + cupUpcharge + customExtra;
}

export interface MenuItem {
  id: string;
  name: string;
  category: Category;
  categories?: string[] | undefined;
  description?: string | undefined;
  price: number;
  image?: string | undefined;
  recipe: RecipeLine[];
  online: boolean;
  drinkOptions?: DrinkOptionsConfig | undefined;
}

export interface SaleLine {
  itemId: string;
  name: string;
  qty: number;
  price: number;
  unitCost?: number | undefined;
  size?: string | undefined;
  addons?: string[] | undefined;
}

export interface StatusUpdate {
  status: OrderStatus;
  at: string;
  note?: string | undefined;
}

export type GcashPaymentStatus = "unpaid" | "sent" | "verified";

export type PaymentMethodKind = "cash" | "ewallet" | "bank" | "card";

export interface PaymentMethodConfig {
  id: string;
  name: string;
  kind: PaymentMethodKind;
  enabledOnline: boolean;
  enabledPos: boolean;
  accountName?: string | null | undefined;
  accountNumber?: string | null | undefined;
  qrDataUrl?: string | null | undefined;
  paymentUrl?: string | null | undefined;
  instructions?: string | null | undefined;
  accentColor?: string | null | undefined;
}

export const DEFAULT_PAYMENT_METHODS: PaymentMethodConfig[] = [
  {
    id: "gcash",
    name: "GCash",
    kind: "ewallet",
    enabledOnline: true,
    enabledPos: true,
    accountName: "Roxpresso",
    accountNumber: DEFAULT_GCASH_NUMBER,
    qrDataUrl: null,
    paymentUrl: null,
    instructions: "Send via GCash app or scan QR code.",
    accentColor: "#007DFE",
  },
  {
    id: "maya",
    name: "Maya",
    kind: "ewallet",
    enabledOnline: true,
    enabledPos: true,
    accountName: null,
    accountNumber: null,
    qrDataUrl: null,
    paymentUrl: null,
    instructions: "Pay via Maya mobile number or QRPh.",
    accentColor: "#00B14F",
  },
  {
    id: "maribank",
    name: "MariBank",
    kind: "bank",
    enabledOnline: true,
    enabledPos: true,
    accountName: null,
    accountNumber: null,
    qrDataUrl: null,
    paymentUrl: null,
    instructions: "Transfer via InstaPay or scan MariBank QR.",
    accentColor: "#EA580C",
  },
  {
    id: "gotyme",
    name: "GoTyme",
    kind: "bank",
    enabledOnline: true,
    enabledPos: true,
    accountName: null,
    accountNumber: null,
    qrDataUrl: null,
    paymentUrl: null,
    instructions: "Transfer via InstaPay or scan GoTyme Bank QR.",
    accentColor: "#0EA5E9",
  },
  {
    id: "cash",
    name: "Cash",
    kind: "cash",
    enabledOnline: true,
    enabledPos: true,
    accountName: null,
    accountNumber: null,
    qrDataUrl: null,
    paymentUrl: null,
    instructions: "Pay in cash at the counter.",
    accentColor: "#FFD400",
  },
  {
    id: "card",
    name: "Card",
    kind: "card",
    enabledOnline: false,
    enabledPos: true,
    accountName: null,
    accountNumber: null,
    qrDataUrl: null,
    paymentUrl: null,
    instructions: "Debit or credit card at the counter terminal.",
    accentColor: "#0B1B3B",
  },
];

export function basePaymentForKind(kind: PaymentMethodKind): Payment {
  if (kind === "cash") return "Cash";
  if (kind === "card") return "Card";
  return "GCash";
}

export function resolvePaymentMethods(source?: {
  paymentMethods?: PaymentMethodConfig[] | undefined;
  gcashNumber?: string | null | undefined;
  gcashName?: string | null | undefined;
  gcashQrDataUrl?: string | null | undefined;
  gcashPaymentUrl?: string | null | undefined;
}): PaymentMethodConfig[] {
  if (source?.paymentMethods && source.paymentMethods.length > 0) {
    return source.paymentMethods.map((m) => ({ ...m }));
  }
  return DEFAULT_PAYMENT_METHODS.map((method) => {
    if (method.id === "gcash") {
      return {
        ...method,
        accountNumber: source?.gcashNumber ?? DEFAULT_GCASH_NUMBER,
        accountName: source?.gcashName ?? method.accountName ?? null,
        qrDataUrl: source?.gcashQrDataUrl ?? null,
        paymentUrl: source?.gcashPaymentUrl ?? null,
      };
    }
    return { ...method };
  });
}

export function salePaymentLabel(sale: {
  payment: string;
  paymentMethod?: string | undefined;
  gcashPayment?: GcashPaymentNotice | undefined;
}): string {
  const explicit = sale.paymentMethod?.trim() || sale.gcashPayment?.methodName?.trim();
  return explicit || sale.payment;
}

export function isDigitalTransferOrder(order: {
  payment: string;
  paymentMethodId?: string | undefined;
  gcashPayment?: GcashPaymentNotice | undefined;
}): boolean {
  const methodId = order.paymentMethodId ?? order.gcashPayment?.methodId;
  if (methodId === "cash" || methodId === "card") return false;
  if (methodId) return true;
  return order.payment === "GCash";
}

export interface GcashPaymentNotice {
  status: GcashPaymentStatus;
  notifiedAt?: string | undefined;
  verifiedAt?: string | undefined;
  referenceNumber?: string | undefined;
  senderName?: string | undefined;
  receiptUrl?: string | null | undefined;
  methodId?: string | undefined;
  methodName?: string | undefined;
}

export interface Sale {
  id: string;
  number: number;
  at: string;
  lines: SaleLine[];
  total: number;
  subtotal?: number | undefined;
  payment: Payment;
  paymentMethodId?: string | undefined;
  paymentMethod?: string | undefined;
  source: "counter" | "online";
  status: OrderStatus;
  customer?: string | undefined;
  phone?: string | undefined;
  statusNote?: string | undefined;
  statusUpdatedAt?: string | undefined;
  statusHistory?: StatusUpdate[] | undefined;
  rewardAwarded?: boolean | undefined;
  rewardRedeemed?: boolean | undefined;
  rewardDiscount?: number | undefined;
  rewardLabel?: string | undefined;
  rewardCustomerKey?: string | undefined;
  rewardPointsDeducted?: number | undefined;
  rewardStampsDeducted?: number | undefined;
  rewardEarnedPoints?: number | undefined;
  rewardEarnedStamps?: number | undefined;
  rewardReversed?: boolean | undefined;
  promoLabel?: string | undefined;
  promoCode?: string | undefined;
  promoDiscount?: number | undefined;
  manualDiscount?: number | undefined;
  manualDiscountReason?: string | undefined;
  clientOrderId?: string | undefined;
  syncedOffline?: boolean | undefined;
  gcashPayment?: GcashPaymentNotice | undefined;
  delivery?: OrderDeliveryInfo | undefined;
}

export type MenuSize = "compact" | "regular" | "large";
export type LogoSize = "small" | "medium" | "large";

export type LoyaltyMode = "stamps" | "points";
export type StampRule = "per_item" | "per_order";

export interface LoyaltySettings {
  enabled: boolean;
  mode: LoyaltyMode;
  stampsNeeded: number;
  stampRule: StampRule;
  pointsPerPeso: number;
  pointsToRedeem: number;
  rewardLabel: string;
  maxRewardValue?: number | undefined;
  requireVerification?: boolean | undefined;
}

export const DEFAULT_MAX_REWARD_VALUE = 95;

export const DEFAULT_LOYALTY_SETTINGS: LoyaltySettings = {
  enabled: true,
  mode: "stamps",
  stampsNeeded: 8,
  stampRule: "per_item",
  pointsPerPeso: 10,
  pointsToRedeem: 100,
  rewardLabel: "Free regular drink",
  maxRewardValue: DEFAULT_MAX_REWARD_VALUE,
  requireVerification: true,
};

export interface LoyaltyCustomer {
  phone: string;
  name: string;
  stamps: number;
  points: number;
  lifetimeVisits: number;
  rewardsEarned: number;
  rewardsRedeemed: number;
  updatedAt: string;
  hasPin?: boolean | undefined;
  hasActiveClaimCode?: boolean | undefined;
  claimCodeExpiresAt?: string | undefined;
}

export type FeaturedBannerMode = "product" | "custom";
export type FeaturedBannerFit = "contain" | "cover";
export type FeaturedBannerHeight = "compact" | "regular" | "full";
export type FeaturedBannerActionType = "none" | "menu" | "category" | "rewards" | "item" | "url";
export type BannerTextAlign = "left" | "center";

export interface BannerSlide {
  id: string;
  imageUrl: string;
  badge?: string | undefined;
  title?: string | undefined;
  subtitle?: string | undefined;
  buttonText?: string | undefined;
  buttonBgColor?: string | undefined;
  buttonTextColor?: string | undefined;
  badgeBgColor?: string | undefined;
  textColor?: string | undefined;
  textAlign?: BannerTextAlign | undefined;
  overlayDim?: number | undefined;
  actionType?: FeaturedBannerActionType | undefined;
  actionTarget?: string | undefined;
  syncMenuCategory?: string | undefined;
  openInNewTab?: boolean | undefined;
}

export interface FeaturedBanner {
  enabled: boolean;
  itemId: string;
  badge: string;
  tagline: string;
  displayMode?: FeaturedBannerMode | undefined;
  customImageDataUrl?: string | null | undefined;
  mobileImageUrl?: string | null | undefined;
  customImageFit?: FeaturedBannerFit | undefined;
  bannerHeight?: FeaturedBannerHeight | undefined;
  bannerTitle?: string | undefined;
  bannerDescription?: string | undefined;
  bannerButtonText?: string | undefined;
  bannerActionType?: FeaturedBannerActionType | undefined;
  bannerActionTarget?: string | undefined;
  bannerOpenInNewTab?: boolean | undefined;
  autoPlaySeconds?: number | undefined;
  syncMenuOnSlideChange?: boolean | undefined;
  showSlideArrows?: boolean | undefined;
  showSlideDots?: boolean | undefined;
  slides?: BannerSlide[] | undefined;
}

export const DEFAULT_FEATURED_BANNER: FeaturedBanner = {
  enabled: true,
  itemId: "spanish-latte",
  badge: "House Favorite",
  tagline: "Rich espresso swirled with silky condensed milk — ready for pickup.",
  displayMode: "product",
  customImageDataUrl: null,
  mobileImageUrl: null,
  customImageFit: "cover",
  bannerHeight: "regular",
  bannerTitle: "",
  bannerDescription: "",
  bannerButtonText: "",
  bannerActionType: "none",
  bannerActionTarget: "",
  bannerOpenInNewTab: false,
  autoPlaySeconds: 6,
  syncMenuOnSlideChange: false,
  showSlideArrows: true,
  showSlideDots: true,
  slides: undefined,
};

export const BANNER_BUTTON_COLOR_PRESETS: Array<{
  id: string;
  label: string;
  bg: string;
  text: string;
}> = [
  { id: "yellow", label: "Roxpresso Yellow", bg: "#FFD400", text: "#0B1B3B" },
  { id: "white", label: "Crisp White", bg: "#FFFFFF", text: "#0052FF" },
  { id: "blue", label: "Royal Blue", bg: "#0052FF", text: "#FFFFFF" },
  { id: "navy", label: "Midnight Navy", bg: "#0B1B3B", text: "#FFFFFF" },
  { id: "emerald", label: "Matcha Green", bg: "#10B981", text: "#FFFFFF" },
  { id: "coral", label: "Warm Coral", bg: "#FF5A36", text: "#FFFFFF" },
];

/** Builds 3 starter editable slides matching the default storefront promo carousel so owners can customize every button, color, image, and menu link immediately. */
export function buildDefaultBannerSlides(input: {
  cafeName: string;
  currency: string;
  items: Pick<ShopItem, "id" | "name" | "category" | "price" | "image">[];
  loyalty?: LoyaltySettings | undefined;
  featuredItemId?: string | undefined;
}): BannerSlide[] {
  const featured =
    input.items.find((i) => i.id === input.featuredItemId) ??
    input.items.find((i) => i.id === "spanish-latte") ??
    input.items[0];
  const pastry = input.items.find((i) => i.category === "Pastry");
  const loyalty = input.loyalty ?? DEFAULT_LOYALTY_SETTINGS;
  const isPoints = loyalty.mode === "points";

  return [
    {
      id: "default-browse",
      imageUrl: "/assets/roxpresso-promo-banner.jpg",
      badge: "Order Ahead · Counter Pickup",
      title: `${input.cafeName || "Roxpresso"}, ready when you walk in.`,
      subtitle:
        "Pick your drinks and pastries, pay via e-wallet or at the counter, and track every cup live.",
      buttonText: "Browse Menu",
      buttonBgColor: "#FFD400",
      buttonTextColor: "#0B1B3B",
      badgeBgColor: "#FFD400",
      textColor: "#FFFFFF",
      textAlign: "left",
      overlayDim: 0,
      actionType: "menu",
      actionTarget: "",
      syncMenuCategory: "All",
      openInNewTab: false,
    },
    {
      id: "default-featured",
      imageUrl: featured?.image || "/assets/roxpresso-promo-banner.jpg",
      badge: "House Favorite",
      title: featured?.name || "Spanish Latte",
      subtitle: "Rich espresso swirled with silky condensed milk — ready for pickup.",
      buttonText: featured ? `Order ${featured.name}` : "Order Spanish Latte",
      buttonBgColor: "#FFD400",
      buttonTextColor: "#0B1B3B",
      badgeBgColor: "#FFD400",
      textColor: "#FFFFFF",
      textAlign: "left",
      overlayDim: 20,
      actionType: featured ? "item" : "menu",
      actionTarget: featured?.id ?? "",
      syncMenuCategory: featured?.category ?? "Coffee",
      openInNewTab: false,
    },
    {
      id: "default-rewards",
      imageUrl: pastry?.image || "/assets/roxpresso-promo-banner.jpg",
      badge: loyalty.enabled ? "Loyalty Rewards Promo" : "Coffee & Pastry Pairing",
      title: loyalty.enabled
        ? isPoints
          ? `Earn ${loyalty.pointsToRedeem} points, enjoy a reward`
          : `Collect ${loyalty.stampsNeeded} stamps, enjoy a free drink`
        : "Pair your favorite espresso with freshly baked treats",
      subtitle: loyalty.enabled
        ? isPoints
          ? `Order ahead to earn 1 pt per ${input.currency}${loyalty.pointsPerPeso} toward ${loyalty.rewardLabel}.`
          : "Order ahead with your mobile number to earn stamps automatically and redeem rewards at the counter."
        : "Warm cookies, banana bread, and ensaymada baked fresh daily for your pickup order.",
      buttonText: loyalty.enabled
        ? isPoints
          ? "Open Points Card"
          : "Open Stamp Card"
        : "Explore Pastries",
      buttonBgColor: "#FFD400",
      buttonTextColor: "#0B1B3B",
      badgeBgColor: "#FFD400",
      textColor: "#FFFFFF",
      textAlign: "left",
      overlayDim: 20,
      actionType: loyalty.enabled ? "rewards" : "category",
      actionTarget: loyalty.enabled ? "#loyalty-section" : "Pastry",
      syncMenuCategory: pastry ? "Pastry" : "All",
      openInNewTab: false,
    },
  ];
}

/** Validates and normalizes banner link targets so unsafe schemes like javascript: are rejected. */
export function sanitizeBannerUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("//")) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface StockSpendEntry {
  id: string;
  date: string;
  label: string;
  amount: number;
}

export const MENU_BADGE_PRESETS = [
  "Favorite",
  "Best Seller",
  "Must Try",
  "New",
  "Staff Pick",
] as const;

export interface FooterLinkItem {
  id: string;
  label: string;
  href: string;
}

export interface FooterLinkColumn {
  id: string;
  title: string;
  links: FooterLinkItem[];
}

export type FooterStyleVariant = "statement" | "classic";

export interface FooterConfig {
  style: FooterStyleVariant;
  bgColor: string;
  textColor: string;
  accentColor: string;
  accentTextColor: string;
  newsletterEnabled: boolean;
  newsletterHeading: string;
  newsletterSubtitle: string;
  newsletterPlaceholder: string;
  newsletterButtonText: string;
  columns: FooterLinkColumn[];
  showPayments: boolean;
  paymentsHeading: string;
  showWordmark: boolean;
  wordmarkText: string;
  showWordmarkOrnaments: boolean;
  copyrightText: string;
  bottomLinkLabel: string;
  bottomLinkUrl: string;
}

export interface FooterThemePreset {
  id: string;
  name: string;
  bgColor: string;
  textColor: string;
  accentColor: string;
  accentTextColor: string;
}

export const FOOTER_THEME_PRESETS: FooterThemePreset[] = [
  {
    id: "forest-lime",
    name: "Forest & Lime",
    bgColor: "#063B2C",
    textColor: "#F4FBF7",
    accentColor: "#B8F060",
    accentTextColor: "#063B2C",
  },
  {
    id: "espresso-gold",
    name: "Espresso & Gold",
    bgColor: "#1E130D",
    textColor: "#FBF7F2",
    accentColor: "#F5C451",
    accentTextColor: "#1E130D",
  },
  {
    id: "midnight-sun",
    name: "Midnight & Sun",
    bgColor: "#0B1B3B",
    textColor: "#F8FAFC",
    accentColor: "#FFD400",
    accentTextColor: "#0B1B3B",
  },
  {
    id: "charcoal-mint",
    name: "Charcoal & Mint",
    bgColor: "#15171A",
    textColor: "#F8FAFC",
    accentColor: "#6EE7B7",
    accentTextColor: "#0F172A",
  },
  {
    id: "royal-cream",
    name: "Cobalt & Cream",
    bgColor: "#0039A6",
    textColor: "#F8FAFC",
    accentColor: "#FDE68A",
    accentTextColor: "#0B1B3B",
  },
  {
    id: "berry-peach",
    name: "Burgundy & Peach",
    bgColor: "#3D1120",
    textColor: "#FFF5F7",
    accentColor: "#FDBA74",
    accentTextColor: "#3D1120",
  },
];

export const DEFAULT_FOOTER_CONFIG: FooterConfig = {
  style: "statement",
  bgColor: "#063B2C",
  textColor: "#F4FBF7",
  accentColor: "#B8F060",
  accentTextColor: "#063B2C",
  newsletterEnabled: true,
  newsletterHeading: "Stay in the brew.",
  newsletterSubtitle: "New drinks, seasonal flavors, and member perks straight to your inbox.",
  newsletterPlaceholder: "Enter your email",
  newsletterButtonText: "Join the club →",
  columns: [
    {
      id: "shop",
      title: "Menu",
      links: [
        { id: "all-menu", label: "All drinks & pastries", href: "#menu" },
        { id: "bestsellers", label: "Featured picks", href: "#featured" },
        { id: "rewards-club", label: "Rewards Club", href: "#rewards" },
      ],
    },
    {
      id: "explore",
      title: "Explore",
      links: [
        { id: "reviews", label: "Reviews & Perks", href: "/reviews" },
        { id: "directions", label: "Find our cafe", href: "#directions" },
        { id: "admin", label: "Staff portal", href: "/staff" },
      ],
    },
    {
      id: "help",
      title: "Help",
      links: [
        { id: "my-orders", label: "My orders", href: "#orders" },
        { id: "pickup-info", label: "Counter pickup info", href: "#directions" },
      ],
    },
  ],
  showPayments: true,
  paymentsHeading: "Payments",
  showWordmark: true,
  wordmarkText: "",
  showWordmarkOrnaments: true,
  copyrightText: "",
  bottomLinkLabel: "Privacy policy",
  bottomLinkUrl: "",
};

export function resolveFooterConfig(
  homeContent?: Partial<HomeContentSettings> | null,
): FooterConfig {
  const raw = homeContent?.footerConfig;
  if (!raw) {
    return {
      ...DEFAULT_FOOTER_CONFIG,
      columns: DEFAULT_FOOTER_CONFIG.columns.map((col) => ({
        ...col,
        links: col.links.map((link) => ({ ...link })),
      })),
    };
  }
  return {
    ...DEFAULT_FOOTER_CONFIG,
    ...raw,
    columns:
      Array.isArray(raw.columns) && raw.columns.length > 0
        ? raw.columns.map((col) => ({
            ...col,
            links: Array.isArray(col.links) ? col.links.map((l) => ({ ...l })) : [],
          }))
        : DEFAULT_FOOTER_CONFIG.columns.map((col) => ({
            ...col,
            links: col.links.map((link) => ({ ...link })),
          })),
  };
}

export interface HomeContentSettings {
  headerStatusOpen: string;
  headerStatusClosed: string;
  closedNotice: string;
  rewardsNavLabel: string;
  heroEyebrow: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroRewardsCta: string;
  announcementEnabled: boolean;
  announcementBadge: string;
  announcementText: string;
  loyaltyTitle: string;
  loyaltySubtitle: string;
  menuEmptyTitle: string;
  menuEmptySubtitle: string;
  footerEnabled: boolean;
  footerTagline: string;
  footerHours: string;
  footerLocation: string;
  footerConfig?: FooterConfig | undefined;
  seoSiteName?: string | undefined;
  seoTitle?: string | undefined;
  seoDescription?: string | undefined;
  headerHeightPx?: number | undefined;
  logoHeightPx?: number | undefined;
  brandTextSizePx?: number | undefined;
  menuBadges?: Record<string, string> | undefined;
  stockSpendEntries?: StockSpendEntry[] | undefined;
  customCategories?: string[] | undefined;
  categoryOrder?: string[] | undefined;
  hiddenCategories?: string[] | undefined;
  itemOrder?: string[] | undefined;
  categoryItemOrder?: Record<string, string[]> | undefined;
  itemCategories?: Record<string, string> | undefined;
  itemCategoryLists?: Record<string, string[]> | undefined;
  itemDescriptions?: Record<string, string> | undefined;
  /** Admin-only menu card size (0 = Smallest ... 100 = Biggest, default 50). */
  menuGridScale?: number | undefined;
  /** Admin-only menu grid spacing/density (0 = Tightest ... 100 = Roomiest, default 50). */
  menuGridDensity?: number | undefined;
}

export type MenuGridSizeTier = "xs" | "sm" | "md" | "lg" | "xl";

export interface ResolvedMenuGridLayout {
  scale: number;
  density: number;
  sizeTier: MenuGridSizeTier;
  sizeLabel: string;
  sizeShort: string;
  densityLabel: string;
  densityShort: string;
  desktopCols: 2 | 3 | 4 | 5 | 6;
  tabletCols: 2 | 3 | 4;
  mobileCols: 1 | 2 | 3;
  gridColsClass: string;
  gapPx: number;
  cardPaddingPx: number;
  contentGapPx: number;
  titleSizePx: number;
  priceSizePx: number;
  descLines: 0 | 1 | 2 | 3;
  stepperSize: "sm" | "md";
}

export const MENU_GRID_SCALE_DEFAULT = 50;
export const MENU_GRID_DENSITY_DEFAULT = 50;

export function resolveMenuGridLayout(
  homeContent?: Partial<HomeContentSettings> | null,
): ResolvedMenuGridLayout {
  const rawScale = homeContent?.menuGridScale;
  const rawDensity = homeContent?.menuGridDensity;
  const scale =
    typeof rawScale === "number" && Number.isFinite(rawScale)
      ? Math.max(0, Math.min(100, Math.round(rawScale)))
      : MENU_GRID_SCALE_DEFAULT;
  const density =
    typeof rawDensity === "number" && Number.isFinite(rawDensity)
      ? Math.max(0, Math.min(100, Math.round(rawDensity)))
      : MENU_GRID_DENSITY_DEFAULT;

  let sizeTier: MenuGridSizeTier = "md";
  let sizeLabel = "Medium";
  let sizeShort = "M";
  let desktopCols: 2 | 3 | 4 | 5 | 6 = 4;
  let tabletCols: 2 | 3 | 4 = 3;
  let mobileCols: 1 | 2 | 3 = 2;
  let gridColsClass = "grid-cols-2 md:grid-cols-3 lg:grid-cols-4";

  if (scale < 20) {
    sizeTier = "xs";
    sizeLabel = "Smallest";
    sizeShort = "XS";
    desktopCols = 6;
    tabletCols = 4;
    mobileCols = 3;
    gridColsClass = "grid-cols-3 md:grid-cols-4 lg:grid-cols-6";
  } else if (scale < 40) {
    sizeTier = "sm";
    sizeLabel = "Small";
    sizeShort = "S";
    desktopCols = 5;
    tabletCols = 4;
    mobileCols = 2;
    gridColsClass = "grid-cols-2 md:grid-cols-4 lg:grid-cols-5";
  } else if (scale < 60) {
    sizeTier = "md";
    sizeLabel = "Medium";
    sizeShort = "M";
    desktopCols = 4;
    tabletCols = 3;
    mobileCols = 2;
    gridColsClass = "grid-cols-2 md:grid-cols-3 lg:grid-cols-4";
  } else if (scale < 80) {
    sizeTier = "lg";
    sizeLabel = "Large";
    sizeShort = "L";
    desktopCols = 3;
    tabletCols = 2;
    mobileCols = 2;
    gridColsClass = "grid-cols-2 md:grid-cols-2 lg:grid-cols-3";
  } else {
    sizeTier = "xl";
    sizeLabel = "Biggest";
    sizeShort = "XL";
    desktopCols = 2;
    tabletCols = 2;
    mobileCols = 1;
    gridColsClass = "grid-cols-1 sm:grid-cols-2 lg:grid-cols-2";
  }

  let densityLabel = "Balanced";
  let densityShort = "Mid";
  if (density < 20) {
    densityLabel = "Tightest";
    densityShort = "Tight";
  } else if (density < 40) {
    densityLabel = "Compact";
    densityShort = "Cozy";
  } else if (density < 60) {
    densityLabel = "Balanced";
    densityShort = "Mid";
  } else if (density < 80) {
    densityLabel = "Roomy";
    densityShort = "Open";
  } else {
    densityLabel = "Spacious";
    densityShort = "Wide";
  }

  // Smooth continuous interpolation driven by slider position (0..100)
  const tScale = scale / 100;
  const tDensity = density / 100;
  const gapPx = Math.round(6 + tDensity * 26); // 6px .. 32px
  const cardPaddingPx = Math.round(8 + tDensity * 10 + tScale * 6); // 8px .. 24px
  const contentGapPx = Math.round(5 + tDensity * 9 + tScale * 4); // 5px .. 18px
  const titleSizePx = Math.round(12 + tScale * 7); // 12px .. 19px
  const priceSizePx = Math.round(13 + tScale * 8); // 13px .. 21px
  const descLines: 0 | 1 | 2 | 3 =
    scale < 18 && density < 30 ? 0 : density < 28 || scale < 25 ? 1 : density > 78 ? 3 : 2;
  const stepperSize: "sm" | "md" = scale < 42 || density < 22 ? "sm" : "md";

  return {
    scale,
    density,
    sizeTier,
    sizeLabel,
    sizeShort,
    densityLabel,
    densityShort,
    desktopCols,
    tabletCols,
    mobileCols,
    gridColsClass,
    gapPx,
    cardPaddingPx,
    contentGapPx,
    titleSizePx,
    priceSizePx,
    descLines,
    stepperSize,
  };
}

export const DEFAULT_HOME_CONTENT: HomeContentSettings = {
  headerStatusOpen: "Open for pickup",
  headerStatusClosed: "Online ordering paused",
  closedNotice: "Online ordering is currently paused. You can still browse the menu.",
  rewardsNavLabel: "Rewards",
  heroEyebrow: "Order Ahead · Counter Pickup",
  heroTitle: "{cafeName}, ready when you walk in.",
  heroSubtitle:
    "Pick your drinks and pastries, pay via GCash or at the counter, and track every cup live.",
  heroPrimaryCta: "Browse menu",
  heroRewardsCta: "",
  announcementEnabled: false,
  announcementBadge: "New",
  announcementText: "",
  loyaltyTitle: "",
  loyaltySubtitle: "",
  menuEmptyTitle: "Menu is currently empty",
  menuEmptySubtitle:
    "Add drinks and pastries in the Staff dashboard to start taking online orders.",
  footerEnabled: true,
  footerTagline: "Crafted fresh to order for quick counter pickup.",
  footerHours: "Daily · 7:00 AM – 9:00 PM",
  footerLocation: "Counter pickup · Cash & GCash accepted",
  footerConfig: DEFAULT_FOOTER_CONFIG,
  seoSiteName: "",
  seoTitle: "",
  seoDescription: "",
  headerHeightPx: 64,
  logoHeightPx: undefined,
  brandTextSizePx: 20,
  menuGridScale: MENU_GRID_SCALE_DEFAULT,
  menuGridDensity: MENU_GRID_DENSITY_DEFAULT,
};

export function resolveSeoMetadata(
  cafeName: string | null | undefined,
  homeContent?: Partial<HomeContentSettings> | null,
): { siteName: string; title: string; description: string } {
  const cleanCafe = cafeName?.trim() || "Roxpresso";
  const siteName = homeContent?.seoSiteName?.trim() || cleanCafe;
  const title = homeContent?.seoTitle?.trim() || `${siteName} — Specialty Coffee & Order Ahead`;
  const description =
    homeContent?.seoDescription?.trim() ||
    `Order craft coffee, matcha, and freshly baked pastries ahead for counter pickup at ${siteName}.`;
  return { siteName, title, description };
}

export const HEADER_HEIGHT_MIN = 56;
export const HEADER_HEIGHT_MAX = 140;
export const LOGO_HEIGHT_MIN = 24;
export const LOGO_HEIGHT_MAX = 116;
export const BRAND_TEXT_MIN = 16;
export const BRAND_TEXT_MAX = 40;

export function resolveHeaderMetrics(
  homeContent: Partial<HomeContentSettings> | null | undefined,
  logoSize: LogoSize = "medium",
): {
  headerHeightPx: number;
  mobileHeaderHeightPx: number;
  logoHeightPx: number;
  mobileLogoHeightPx: number;
  logoMaxWidthPx: number;
  brandTextSizePx: number;
} {
  const clamp = (val: number, min: number, max: number) =>
    Math.round(Math.min(max, Math.max(min, val)));

  const presetLogoHeight = logoSize === "small" ? 28 : logoSize === "large" ? 44 : 36;
  const rawLogo = homeContent?.logoHeightPx;
  const hasCustomLogo = typeof rawLogo === "number" && Number.isFinite(rawLogo);
  const desiredLogo = hasCustomLogo
    ? clamp(rawLogo, LOGO_HEIGHT_MIN, LOGO_HEIGHT_MAX)
    : presetLogoHeight;

  const rawHeader = homeContent?.headerHeightPx;
  const hasCustomHeader = typeof rawHeader === "number" && Number.isFinite(rawHeader);
  // Ensure the header is always tall enough to comfortably frame the chosen logo without clipping.
  const baseHeader = hasCustomHeader
    ? clamp(rawHeader, HEADER_HEIGHT_MIN, HEADER_HEIGHT_MAX)
    : Math.max(64, desiredLogo + 20);
  const headerHeightPx = clamp(
    Math.max(baseHeader, desiredLogo + 12),
    HEADER_HEIGHT_MIN,
    HEADER_HEIGHT_MAX,
  );
  const logoHeightPx = clamp(
    Math.min(desiredLogo, headerHeightPx - 12),
    LOGO_HEIGHT_MIN,
    LOGO_HEIGHT_MAX,
  );

  // Keep mobile header compact and comfortably usable while still honoring enlarged logos.
  const mobileLogoHeightPx = clamp(Math.min(logoHeightPx, 64), 24, 64);
  const mobileHeaderHeightPx = clamp(
    Math.min(headerHeightPx, 84),
    56,
    Math.max(mobileLogoHeightPx + 14, 56),
  );
  const logoMaxWidthPx = clamp(Math.round(logoHeightPx * 5.2), 140, 440);

  const rawText = homeContent?.brandTextSizePx;
  const brandTextSizePx =
    typeof rawText === "number" && Number.isFinite(rawText)
      ? clamp(rawText, BRAND_TEXT_MIN, BRAND_TEXT_MAX)
      : 20;

  return {
    headerHeightPx,
    mobileHeaderHeightPx,
    logoHeightPx,
    mobileLogoHeightPx,
    logoMaxWidthPx,
    brandTextSizePx,
  };
}

/**
 * Resolves the custom badge label (e.g. "Favorite", "Best Seller", "New") for a menu item.
 * When `menuBadges` is configured (even empty), only explicitly assigned items display a badge.
 * When `menuBadges` has never been set, falls back to "Favorite" on the featured banner item.
 */
export function resolveMenuItemBadge(
  homeContent: Partial<HomeContentSettings> | null | undefined,
  itemId: string,
  fallbackFeaturedItemId?: string | null,
): string | null {
  const map = homeContent?.menuBadges;
  if (map && typeof map === "object") {
    const raw = map[itemId];
    return typeof raw === "string" && raw.trim() ? raw.trim() : null;
  }
  if (fallbackFeaturedItemId && itemId === fallbackFeaturedItemId) {
    return "Favorite";
  }
  return null;
}

/**
 * Returns the owner-supplied custom description for a menu item if set, otherwise undefined.
 */
export function resolveItemDescription(
  item: { id?: string | undefined; description?: string | undefined },
  homeContent?: Partial<HomeContentSettings> | null,
): string | undefined {
  const fromItem = item.description?.trim();
  if (fromItem) return fromItem;
  if (item.id) {
    const fromSettings = homeContent?.itemDescriptions?.[item.id]?.trim();
    if (fromSettings) return fromSettings;
  }
  return undefined;
}

/**
 * Returns a deduplicated list of all categories an item belongs to (primary category first).
 */
export function resolveItemCategories(
  item: {
    id?: string | undefined;
    category: string;
    categories?: ReadonlyArray<string> | undefined;
  },
  homeContent?: Partial<HomeContentSettings> | null,
): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string | undefined) => {
    const clean = raw?.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };
  add(item.category);
  for (const cat of item.categories ?? []) add(cat);
  if (item.id) {
    for (const cat of homeContent?.itemCategoryLists?.[item.id] ?? []) add(cat);
  }
  return result.length > 0 ? result : ["Coffee"];
}

/**
 * Returns true if the item belongs to the given category (or if category is "All").
 */
export function itemMatchesCategory(
  item: {
    id?: string | undefined;
    category: string;
    categories?: ReadonlyArray<string> | undefined;
  },
  category: string,
  homeContent?: Partial<HomeContentSettings> | null,
): boolean {
  if (category === "All") return true;
  const target = category.trim().toLowerCase();
  return resolveItemCategories(item, homeContent).some((c) => c.toLowerCase() === target);
}

/**
 * Returns the ordered list of menu categories: respects owner-defined categoryOrder and
 * hiddenCategories, combines built-in defaults, custom categories, and item categories (deduped).
 */
export function resolveMenuCategories(
  homeContent?: Partial<HomeContentSettings> | null,
  items?: ReadonlyArray<{
    id?: string | undefined;
    category: string;
    categories?: ReadonlyArray<string> | undefined;
  }>,
): string[] {
  const hidden = new Set(
    (homeContent?.hiddenCategories ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean),
  );
  const result: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string | undefined, allowHidden = false) => {
    const clean = raw?.trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (!allowHidden && hidden.has(key)) return;
    if (seen.has(key)) return;
    seen.add(key);
    result.push(clean);
  };
  for (const cat of homeContent?.categoryOrder ?? []) add(cat);
  for (const cat of CATEGORIES) add(cat);
  for (const cat of homeContent?.customCategories ?? []) add(cat);
  for (const item of items ?? []) {
    for (const cat of resolveItemCategories(item, homeContent)) add(cat);
  }
  if (result.length === 0) {
    add("Coffee", true);
  }
  return result;
}

/**
 * Sorts menu items according to owner-defined homeContent.itemOrder.
 * Items not listed in itemOrder keep their original relative order after ordered items.
 */
export function sortMenuItemsByOrder<T extends { id: string }>(
  items: ReadonlyArray<T>,
  homeContent?: Partial<HomeContentSettings> | null,
): T[] {
  const order = homeContent?.itemOrder;
  if (!order || order.length === 0) return [...items];
  const rank = new Map<string, number>();
  order.forEach((id, idx) => {
    if (!rank.has(id)) rank.set(id, idx);
  });
  return items
    .map((item, idx) => ({ item, idx, r: rank.get(item.id) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => (a.r !== b.r ? a.r - b.r : a.idx - b.idx))
    .map((entry) => entry.item);
}

/**
 * Sorts menu items inside a specific category (including custom/secondary categories).
 * Prefers homeContent.categoryItemOrder[category.toLowerCase()], then falls back to itemOrder.
 */
export function sortMenuItemsForCategory<T extends { id: string }>(
  items: ReadonlyArray<T>,
  category: string,
  homeContent?: Partial<HomeContentSettings> | null,
): T[] {
  const key = category.trim().toLowerCase();
  const catOrder = key && key !== "all" ? homeContent?.categoryItemOrder?.[key] : undefined;
  const base = sortMenuItemsByOrder(items, homeContent);
  if (!catOrder || catOrder.length === 0) return base;
  const rank = new Map<string, number>();
  catOrder.forEach((id, idx) => {
    if (!rank.has(id)) rank.set(id, idx);
  });
  return base
    .map((item, idx) => ({ item, idx, r: rank.get(item.id) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => (a.r !== b.r ? a.r - b.r : a.idx - b.idx))
    .map((entry) => entry.item);
}

export function resolveHomeTemplate(text: string, cafeName: string): string {
  return text.replace(/\{cafeName\}/g, cafeName);
}

export interface CafeSettings {
  cafeName: string;
  currency: string;
  shopOpen: boolean;
  gcashNumber: string | null;
  gcashName: string | null;
  gcashQrDataUrl?: string | null | undefined;
  gcashPaymentUrl?: string | null | undefined;
  targetFoodCost: number;
  examples: boolean;
  logoDataUrl?: string | null | undefined;
  faviconDataUrl?: string | null | undefined;
  logoSize?: LogoSize | undefined;
  menuSize?: MenuSize | undefined;
  loyalty?: LoyaltySettings | undefined;
  featuredBanner?: FeaturedBanner | undefined;
  homeContent?: HomeContentSettings | undefined;
  paymentMethods?: PaymentMethodConfig[] | undefined;
  reviewRewards?: ReviewRewardsSettings | undefined;
  reviewRewardClaims?: ReviewRewardClaim[] | undefined;
  ingredientYields?: Record<string, IngredientYield> | undefined;
  promotions?: Promotion[] | undefined;
  delivery?: DeliverySettings | undefined;
}

export const SYSTEM_SETTINGS_ITEM_ID = "__roxpresso_settings__";
export const SYSTEM_LOYALTY_ITEM_ID = "__roxpresso_loyalty__";
export const SYSTEM_PAYMENT_NOTICES_ITEM_ID = "__roxpresso_payments__";
export const SYSTEM_WEB_ANALYTICS_ITEM_ID = "__roxpresso_web_analytics__";
export const SYSTEM_ADMIN_AUTH_ITEM_ID = "__roxpresso_admin_auth__";
export const SYSTEM_POS_OPS_ITEM_ID = "__roxpresso_pos_ops__";
export const SYSTEM_DELIVERY_ITEM_ID = "__roxpresso_delivery__";

export function isSystemMenuItemId(id: string): boolean {
  return (
    id === SYSTEM_SETTINGS_ITEM_ID ||
    id === SYSTEM_LOYALTY_ITEM_ID ||
    id === SYSTEM_PAYMENT_NOTICES_ITEM_ID ||
    id === SYSTEM_WEB_ANALYTICS_ITEM_ID ||
    id === SYSTEM_ADMIN_AUTH_ITEM_ID ||
    id === SYSTEM_POS_OPS_ITEM_ID ||
    id === SYSTEM_DELIVERY_ITEM_ID
  );
}

/** Validates an external HTTP/HTTPS link (e.g. a GCash merchant payment URL). */
export function sanitizeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export interface StoredPinRecord {
  salt: string;
  hash: string;
  claimCode?: string | undefined;
  claimCodeExpiresAt?: string | undefined;
}

export interface StoredLoyaltyData {
  customers: LoyaltyCustomer[];
  pinRecords: Record<string, StoredPinRecord>;
  awardedOrderIds: string[];
  redeemedOrderIds: string[];
}

const storedCustomerSchema = z.object({
  phone: z.string().min(3).max(64),
  name: z.string().max(60),
  stamps: z.number().int().min(0),
  points: z.number().int().min(0),
  lifetimeVisits: z.number().int().min(0),
  rewardsEarned: z.number().int().min(0),
  rewardsRedeemed: z.number().int().min(0),
  updatedAt: z.string(),
});

const storedPinRecordSchema = z.object({
  salt: z.string().min(1),
  hash: z.string().min(1),
  claimCode: z.string().optional(),
  claimCodeExpiresAt: z.string().optional(),
});

const storedLoyaltyDataSchema = z.object({
  customers: z.array(storedCustomerSchema).default([]),
  pinRecords: z.record(z.string(), storedPinRecordSchema).default({}),
  awardedOrderIds: z.array(z.string()).default([]),
  redeemedOrderIds: z.array(z.string()).default([]),
});

export function emptyStoredLoyaltyData(): StoredLoyaltyData {
  return {
    customers: [],
    pinRecords: {},
    awardedOrderIds: [],
    redeemedOrderIds: [],
  };
}

export function parseStoredLoyaltyData(raw: string | null | undefined): StoredLoyaltyData {
  if (!raw) return emptyStoredLoyaltyData();
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const checked = storedLoyaltyDataSchema.safeParse(parsedJson);
    if (!checked.success) return emptyStoredLoyaltyData();
    return {
      customers: checked.data.customers,
      pinRecords: checked.data.pinRecords,
      awardedOrderIds: checked.data.awardedOrderIds,
      redeemedOrderIds: checked.data.redeemedOrderIds,
    };
  } catch {
    return emptyStoredLoyaltyData();
  }
}

export function serializeStoredLoyaltyData(data: StoredLoyaltyData): string {
  const checked = storedLoyaltyDataSchema.parse({
    customers: data.customers,
    pinRecords: data.pinRecords,
    awardedOrderIds: data.awardedOrderIds.slice(-3000),
    redeemedOrderIds: data.redeemedOrderIds.slice(-3000),
  });
  return JSON.stringify(checked);
}

export type ExtendedCafeSettings = {
  logoDataUrl?: string | null | undefined;
  faviconDataUrl?: string | null | undefined;
  logoSize?: LogoSize | undefined;
  menuSize?: MenuSize | undefined;
  gcashQrDataUrl?: string | null | undefined;
  gcashPaymentUrl?: string | null | undefined;
  loyalty?: LoyaltySettings | undefined;
  featuredBanner?: FeaturedBanner | undefined;
  homeContent?: HomeContentSettings | undefined;
  itemDrinkOptions?: Record<string, DrinkOptionsConfig> | undefined;
  paymentMethods?: PaymentMethodConfig[] | undefined;
  reviewRewards?: ReviewRewardsSettings | undefined;
  reviewRewardClaims?: ReviewRewardClaim[] | undefined;
  reviewRewardLedger?: ReviewRewardLedgerEntry[] | undefined;
  ingredientYields?: Record<string, IngredientYield> | undefined;
  promotions?: Promotion[] | undefined;
  delivery?: DeliverySettings | undefined;
};

export type ReviewRewardTaskKind = "review" | "instagram" | "facebook";

export type ReviewClaimStatus = "pending" | "approved" | "rejected";

export interface ReviewRewardLedgerEntry {
  key: string;
  kind: ReviewRewardTaskKind;
  at: string;
}

export interface ReviewRewardsSettings {
  enabled: boolean;
  reviewPoints: number;
  instagramFollowPoints: number;
  instagramLikePoints: number;
  facebookFollowPoints: number;
  facebookLikePoints: number;
  instagramHandle: string;
  instagramUrl: string;
  instagramPostUrl: string;
  facebookPageName: string;
  facebookUrl: string;
  facebookPostUrl: string;
  autoCheckOnReturn: boolean;
  requireScreenshot: boolean;
  requirePhone: boolean;
  /** 0 = once per customer lifetime; 1..365 = once every N days. Social bonuses are always once lifetime. */
  reviewCooldownDays: number;
  /** Only allow submissions whose mobile number exists in loyalty members or non-excluded orders. */
  requireExistingCustomer: boolean;
  /** Require either a matching order number or a valid 4-digit rewards PIN. */
  requireOrderOrPin: boolean;
}

export interface ReviewRewardClaim {
  id: string;
  kind: ReviewRewardTaskKind;
  customerName: string;
  customerPhone?: string | undefined;
  createdAt: string;
  status: ReviewClaimStatus;
  points: number;
  pointsCredited?: boolean | undefined;
  reviewedAt?: string | undefined;
  staffNote?: string | undefined;
  rating?: number | undefined;
  itemName?: string | undefined;
  comment?: string | undefined;
  tags?: string[] | undefined;
  handle?: string | undefined;
  completedFollow?: boolean | undefined;
  completedLike?: boolean | undefined;
  screenshotDataUrl?: string | undefined;
  screenshotName?: string | undefined;
  verifiedCustomer?: boolean | undefined;
  matchedCustomerName?: string | undefined;
  verifiedOrderNumber?: number | undefined;
  verificationMethod?: "order_number" | "pin" | "record" | undefined;
}

export interface PublicCustomerReview {
  id: string;
  customerName: string;
  rating: number;
  itemName?: string | undefined;
  comment: string;
  tags?: string[] | undefined;
  createdAt: string;
}

export const DEFAULT_REVIEW_REWARDS_SETTINGS: ReviewRewardsSettings = {
  enabled: true,
  reviewPoints: 20,
  instagramFollowPoints: 10,
  instagramLikePoints: 5,
  facebookFollowPoints: 10,
  facebookLikePoints: 5,
  instagramHandle: "",
  instagramUrl: "",
  instagramPostUrl: "",
  facebookPageName: "",
  facebookUrl: "",
  facebookPostUrl: "",
  autoCheckOnReturn: true,
  requireScreenshot: false,
  requirePhone: true,
  reviewCooldownDays: 0,
  requireExistingCustomer: true,
  requireOrderOrPin: false,
};

export function resolveReviewRewardsSettings(
  raw?: Partial<ReviewRewardsSettings> | null,
): ReviewRewardsSettings {
  if (!raw) return { ...DEFAULT_REVIEW_REWARDS_SETTINGS };
  return {
    enabled: raw.enabled !== false,
    reviewPoints:
      typeof raw.reviewPoints === "number" && Number.isFinite(raw.reviewPoints)
        ? Math.max(0, Math.min(500, Math.round(raw.reviewPoints)))
        : DEFAULT_REVIEW_REWARDS_SETTINGS.reviewPoints,
    instagramFollowPoints:
      typeof raw.instagramFollowPoints === "number" && Number.isFinite(raw.instagramFollowPoints)
        ? Math.max(0, Math.min(500, Math.round(raw.instagramFollowPoints)))
        : DEFAULT_REVIEW_REWARDS_SETTINGS.instagramFollowPoints,
    instagramLikePoints:
      typeof raw.instagramLikePoints === "number" && Number.isFinite(raw.instagramLikePoints)
        ? Math.max(0, Math.min(500, Math.round(raw.instagramLikePoints)))
        : DEFAULT_REVIEW_REWARDS_SETTINGS.instagramLikePoints,
    facebookFollowPoints:
      typeof raw.facebookFollowPoints === "number" && Number.isFinite(raw.facebookFollowPoints)
        ? Math.max(0, Math.min(500, Math.round(raw.facebookFollowPoints)))
        : DEFAULT_REVIEW_REWARDS_SETTINGS.facebookFollowPoints,
    facebookLikePoints:
      typeof raw.facebookLikePoints === "number" && Number.isFinite(raw.facebookLikePoints)
        ? Math.max(0, Math.min(500, Math.round(raw.facebookLikePoints)))
        : DEFAULT_REVIEW_REWARDS_SETTINGS.facebookLikePoints,
    instagramHandle: raw.instagramHandle ?? "",
    instagramUrl: raw.instagramUrl ?? "",
    instagramPostUrl: raw.instagramPostUrl ?? "",
    facebookPageName: raw.facebookPageName ?? "",
    facebookUrl: raw.facebookUrl ?? "",
    facebookPostUrl: raw.facebookPostUrl ?? "",
    autoCheckOnReturn: raw.autoCheckOnReturn !== false,
    requireScreenshot: Boolean(raw.requireScreenshot),
    requirePhone: raw.requirePhone !== false,
    reviewCooldownDays:
      typeof raw.reviewCooldownDays === "number" && Number.isFinite(raw.reviewCooldownDays)
        ? Math.max(0, Math.min(365, Math.round(raw.reviewCooldownDays)))
        : DEFAULT_REVIEW_REWARDS_SETTINGS.reviewCooldownDays,
    requireExistingCustomer: raw.requireExistingCustomer !== false,
    requireOrderOrPin: Boolean(raw.requireOrderOrPin),
  };
}

export function normalizeSocialHandleKey(raw?: string | null): string {
  if (!raw) return "";
  return raw.trim().replace(/^@+/, "").replace(/\s+/g, " ").toLowerCase();
}

export function reviewClaimIdentityKeys(input: {
  kind: ReviewRewardTaskKind;
  customerPhone?: string | null | undefined;
  handle?: string | null | undefined;
  customerName?: string | null | undefined;
}): string[] {
  const keys: string[] = [];
  const phone = normalizePhilippineMobile(input.customerPhone ?? "");
  const digits = phone || normalizePhoneDigits(input.customerPhone ?? "");
  if (digits.length >= 10) {
    keys.push(`p:${digits}`);
  }
  if (input.kind !== "review") {
    const cleanHandle = normalizeSocialHandleKey(input.handle);
    if (cleanHandle) keys.push(`h:${input.kind}:${cleanHandle}`);
  }
  if (keys.length === 0) {
    const cleanName = (input.customerName ?? "").trim().replace(/\s+/g, " ").toLowerCase();
    if (cleanName) keys.push(`n:${cleanName}`);
  }
  return keys;
}

export function checkReviewClaimEligibility(params: {
  kind: ReviewRewardTaskKind;
  customerName: string;
  customerPhone?: string | undefined;
  handle?: string | undefined;
  rules: ReviewRewardsSettings;
  claims?: ReviewRewardClaim[] | undefined;
  ledger?: ReviewRewardLedgerEntry[] | undefined;
  excludeClaimId?: string | undefined;
  ignorePending?: boolean | undefined;
  nowMs?: number | undefined;
}): { ok: true; normalizedPhone?: string; identityKeys: string[] } | { ok: false; reason: string } {
  const { kind, customerName, customerPhone, handle, rules, claims = [], ledger = [] } = params;
  const nowMs = params.nowMs ?? Date.now();
  const taskLabel =
    kind === "review" ? "cafe review" : kind === "instagram" ? "Instagram" : "Facebook";

  if (!rules.enabled) {
    return { ok: false, reason: "Reviews and social rewards are currently turned off." };
  }

  const normalizedPhone = customerPhone?.trim()
    ? (normalizePhilippineMobile(customerPhone) ?? undefined)
    : undefined;

  if (rules.requirePhone && !normalizedPhone) {
    return {
      ok: false,
      reason: "Enter a valid 11-digit mobile number (e.g. 09171234567) to claim this reward.",
    };
  }

  const identityKeys = reviewClaimIdentityKeys({
    kind,
    customerPhone: normalizedPhone ?? customerPhone,
    handle,
    customerName,
  });

  if (identityKeys.length === 0) {
    return { ok: false, reason: "Enter your name and mobile number before submitting." };
  }

  const keySet = new Set(identityKeys);
  const cooldownDays = kind === "review" ? Math.max(0, Math.round(rules.reviewCooldownDays)) : 0;
  const cooldownMs = cooldownDays * 86_400_000;

  let latestApprovedMs = 0;
  for (const existing of claims) {
    if (params.excludeClaimId && existing.id === params.excludeClaimId) continue;
    if (existing.kind !== kind) continue;
    const existingKeys = reviewClaimIdentityKeys({
      kind: existing.kind,
      customerPhone: existing.customerPhone,
      handle: existing.handle,
      customerName: existing.customerName,
    });
    if (!existingKeys.some((k) => keySet.has(k))) continue;

    if (!params.ignorePending && existing.status === "pending") {
      return {
        ok: false,
        reason: `You already have a pending ${taskLabel} claim waiting for staff review.`,
      };
    }

    if (existing.status === "approved") {
      const ts = Date.parse(existing.reviewedAt ?? existing.createdAt);
      if (Number.isFinite(ts) && ts > latestApprovedMs) {
        latestApprovedMs = ts;
      } else if (latestApprovedMs === 0) {
        latestApprovedMs = nowMs;
      }
    }
  }

  for (const entry of ledger) {
    if (entry.kind !== kind) continue;
    if (!keySet.has(entry.key)) continue;
    const ts = Date.parse(entry.at);
    if (Number.isFinite(ts) && ts > latestApprovedMs) {
      latestApprovedMs = ts;
    } else if (latestApprovedMs === 0) {
      latestApprovedMs = nowMs;
    }
  }

  if (latestApprovedMs > 0) {
    if (kind !== "review") {
      return {
        ok: false,
        reason: `This mobile number or ${taskLabel} account has already claimed the ${taskLabel} bonus.`,
      };
    }
    if (cooldownDays === 0) {
      return {
        ok: false,
        reason:
          "This mobile number has already claimed a review reward. Limit is 1 rewarded review per customer.",
      };
    }
    const elapsedMs = nowMs - latestApprovedMs;
    if (elapsedMs < cooldownMs) {
      const daysLeft = Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 86_400_000));
      return {
        ok: false,
        reason: `You already claimed a review reward recently. You can earn another review reward in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}.`,
      };
    }
  }

  return {
    ok: true,
    ...(normalizedPhone ? { normalizedPhone } : {}),
    identityKeys,
  };
}

export function calcReviewRewardPoints(
  kind: ReviewRewardTaskKind,
  rules: ReviewRewardsSettings,
  opts?: { completedFollow?: boolean | undefined; completedLike?: boolean | undefined },
): number {
  if (!rules.enabled) return 0;
  if (kind === "review") return Math.max(0, Math.round(rules.reviewPoints));
  if (kind === "instagram") {
    return (
      (opts?.completedFollow ? Math.max(0, Math.round(rules.instagramFollowPoints)) : 0) +
      (opts?.completedLike ? Math.max(0, Math.round(rules.instagramLikePoints)) : 0)
    );
  }
  return (
    (opts?.completedFollow ? Math.max(0, Math.round(rules.facebookFollowPoints)) : 0) +
    (opts?.completedLike ? Math.max(0, Math.round(rules.facebookLikePoints)) : 0)
  );
}

export function toPublicCustomerReviews(
  claims?: ReviewRewardClaim[] | null,
): PublicCustomerReview[] {
  if (!claims || claims.length === 0) return [];
  return claims
    .filter(
      (c): c is ReviewRewardClaim & { comment: string } =>
        c.kind === "review" && c.status === "approved" && typeof c.comment === "string",
    )
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .map((c) => ({
      id: c.id,
      customerName: c.customerName,
      rating: typeof c.rating === "number" ? Math.max(1, Math.min(5, Math.round(c.rating))) : 5,
      ...(c.itemName ? { itemName: c.itemName } : {}),
      comment: c.comment,
      ...(c.tags && c.tags.length > 0 ? { tags: c.tags } : {}),
      createdAt: c.createdAt,
    }));
}

/** Allows only non-executable raster image data URLs (blocks SVG script injection). */
export function isSafeRasterImageDataUrl(val: string): boolean {
  return /^data:image\/(?:png|jpe?g|webp|gif|avif|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=\s]+$/i.test(
    val,
  );
}

const safeImageRefSchema = z
  .string()
  .max(3_000_000)
  .refine(
    (val) =>
      isSafeRasterImageDataUrl(val) || val.startsWith("https://") || val.startsWith("http://"),
    "Invalid image URL (use PNG, JPG, WEBP, GIF, or an https:// link)",
  );

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((val) => sanitizeHttpUrl(val) !== null, "Enter a valid https:// or http:// link");

export const paymentMethodConfigSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(50),
  kind: z.enum(["cash", "ewallet", "bank", "card"]),
  enabledOnline: z.boolean(),
  enabledPos: z.boolean(),
  accountName: z.string().trim().max(80).nullable().optional(),
  accountNumber: z.string().trim().max(60).nullable().optional(),
  qrDataUrl: safeImageRefSchema.nullable().optional(),
  paymentUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || sanitizeHttpUrl(v) !== null, "Enter a valid https:// or http:// link")
    .nullable()
    .optional(),
  instructions: z.string().trim().max(180).nullable().optional(),
  accentColor: z.string().trim().max(24).nullable().optional(),
});

const gcashPaymentNoticeSchema = z.object({
  status: z.enum(["unpaid", "sent", "verified"]),
  notifiedAt: z.string().optional(),
  verifiedAt: z.string().optional(),
  referenceNumber: z.string().max(40).optional(),
  senderName: z.string().max(60).optional(),
  receiptUrl: safeImageRefSchema.nullable().optional(),
  methodId: z.string().trim().max(60).optional(),
  methodName: z.string().trim().max(60).optional(),
});

const storedPaymentNoticesSchema = z.record(z.string(), gcashPaymentNoticeSchema);

export function parseStoredPaymentNotices(
  raw: string | null | undefined,
): Record<string, GcashPaymentNotice> {
  if (!raw) return {};
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const checked = storedPaymentNoticesSchema.safeParse(parsedJson);
    if (!checked.success) return {};
    return checked.data;
  } catch {
    return {};
  }
}

export function serializeStoredPaymentNotices(notices: Record<string, GcashPaymentNotice>): string {
  const entries = Object.entries(notices).slice(-1000);
  const checked = storedPaymentNoticesSchema.parse(Object.fromEntries(entries));
  return JSON.stringify(checked);
}

const extendedLoyaltySchema = z.object({
  enabled: z.boolean(),
  mode: z.enum(["stamps", "points"]),
  stampsNeeded: z.number().int().min(1).max(50),
  stampRule: z.enum(["per_item", "per_order"]),
  pointsPerPeso: z.number().min(1).max(1000),
  pointsToRedeem: z.number().int().min(1).max(10_000),
  rewardLabel: z.string().trim().min(1).max(60),
  maxRewardValue: z.number().min(1).max(50_000).optional(),
  requireVerification: z.boolean().optional(),
});

const safeBannerSlideImageSchema = z
  .string()
  .max(3_000_000)
  .refine(
    (val) =>
      val.startsWith("data:image/") ||
      val.startsWith("https://") ||
      val.startsWith("http://") ||
      (val.startsWith("/assets/") && !val.includes("..")) ||
      /^[a-z0-9-]+$/i.test(val),
    "Invalid slide image URL",
  );

const optionalHexColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Invalid color")
  .optional();

export const bannerSlideSchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    imageUrl: safeBannerSlideImageSchema,
    badge: z.string().trim().max(40).optional(),
    title: z.string().trim().max(80).optional(),
    subtitle: z.string().trim().max(180).optional(),
    buttonText: z.string().trim().max(40).optional(),
    buttonBgColor: optionalHexColorSchema,
    buttonTextColor: optionalHexColorSchema,
    badgeBgColor: optionalHexColorSchema,
    textColor: optionalHexColorSchema,
    textAlign: z.enum(["left", "center"]).optional(),
    overlayDim: z.number().min(0).max(70).optional(),
    actionType: z.enum(["none", "menu", "category", "rewards", "item", "url"]).optional(),
    actionTarget: z.string().trim().max(300).optional(),
    syncMenuCategory: z.string().trim().max(60).optional(),
    openInNewTab: z.boolean().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.actionType === "url" && val.actionTarget?.trim()) {
      if (!sanitizeBannerUrl(val.actionTarget)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["actionTarget"],
          message: "Enter a valid URL starting with https://, http://, /, or #.",
        });
      }
    }
  });

export const featuredBannerSchema = z
  .object({
    enabled: z.boolean(),
    itemId: z.string().max(80),
    badge: z.string().trim().max(40),
    tagline: z.string().trim().max(160),
    displayMode: z.enum(["product", "custom"]).optional(),
    customImageDataUrl: safeImageRefSchema.nullable().optional(),
    mobileImageUrl: safeImageRefSchema.nullable().optional(),
    customImageFit: z.enum(["contain", "cover"]).optional(),
    bannerHeight: z.enum(["compact", "regular", "full"]).optional(),
    bannerTitle: z.string().trim().max(80).optional(),
    bannerDescription: z.string().trim().max(180).optional(),
    bannerButtonText: z.string().trim().max(40).optional(),
    bannerActionType: z.enum(["none", "menu", "category", "rewards", "item", "url"]).optional(),
    bannerActionTarget: z.string().trim().max(300).optional(),
    bannerOpenInNewTab: z.boolean().optional(),
    autoPlaySeconds: z.number().min(0).max(30).optional(),
    syncMenuOnSlideChange: z.boolean().optional(),
    showSlideArrows: z.boolean().optional(),
    showSlideDots: z.boolean().optional(),
    slides: z.array(bannerSlideSchema).max(8).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.bannerActionType === "url" && val.bannerActionTarget?.trim()) {
      if (!sanitizeBannerUrl(val.bannerActionTarget)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["bannerActionTarget"],
          message: "Enter a valid URL starting with https://, http://, /, or #.",
        });
      }
    }
  });

const extendedBannerSchema = featuredBannerSchema;

export const homeContentSchema = z.object({
  headerStatusOpen: z.string().trim().max(60).default(DEFAULT_HOME_CONTENT.headerStatusOpen),
  headerStatusClosed: z.string().trim().max(60).default(DEFAULT_HOME_CONTENT.headerStatusClosed),
  closedNotice: z.string().trim().max(200).default(DEFAULT_HOME_CONTENT.closedNotice),
  rewardsNavLabel: z.string().trim().max(40).default(DEFAULT_HOME_CONTENT.rewardsNavLabel),
  heroEyebrow: z.string().trim().max(80).default(DEFAULT_HOME_CONTENT.heroEyebrow),
  heroTitle: z.string().trim().max(160).default(DEFAULT_HOME_CONTENT.heroTitle),
  heroSubtitle: z.string().trim().max(320).default(DEFAULT_HOME_CONTENT.heroSubtitle),
  heroPrimaryCta: z.string().trim().max(50).default(DEFAULT_HOME_CONTENT.heroPrimaryCta),
  heroRewardsCta: z.string().trim().max(50).default(DEFAULT_HOME_CONTENT.heroRewardsCta),
  announcementEnabled: z.boolean().default(false),
  announcementBadge: z.string().trim().max(40).default(DEFAULT_HOME_CONTENT.announcementBadge),
  announcementText: z.string().trim().max(240).default(DEFAULT_HOME_CONTENT.announcementText),
  loyaltyTitle: z.string().trim().max(80).default(DEFAULT_HOME_CONTENT.loyaltyTitle),
  loyaltySubtitle: z.string().trim().max(180).default(DEFAULT_HOME_CONTENT.loyaltySubtitle),
  menuEmptyTitle: z.string().trim().max(100).default(DEFAULT_HOME_CONTENT.menuEmptyTitle),
  menuEmptySubtitle: z.string().trim().max(220).default(DEFAULT_HOME_CONTENT.menuEmptySubtitle),
  footerEnabled: z.boolean().default(true),
  footerTagline: z.string().trim().max(200).default(DEFAULT_HOME_CONTENT.footerTagline),
  footerHours: z.string().trim().max(100).default(DEFAULT_HOME_CONTENT.footerHours),
  footerLocation: z.string().trim().max(140).default(DEFAULT_HOME_CONTENT.footerLocation),
  footerConfig: z
    .object({
      style: z.enum(["statement", "classic"]).default("statement"),
      bgColor: z
        .string()
        .trim()
        .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Invalid color")
        .default(DEFAULT_FOOTER_CONFIG.bgColor),
      textColor: z
        .string()
        .trim()
        .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Invalid color")
        .default(DEFAULT_FOOTER_CONFIG.textColor),
      accentColor: z
        .string()
        .trim()
        .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Invalid color")
        .default(DEFAULT_FOOTER_CONFIG.accentColor),
      accentTextColor: z
        .string()
        .trim()
        .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Invalid color")
        .default(DEFAULT_FOOTER_CONFIG.accentTextColor),
      newsletterEnabled: z.boolean().default(true),
      newsletterHeading: z
        .string()
        .trim()
        .max(100)
        .default(DEFAULT_FOOTER_CONFIG.newsletterHeading),
      newsletterSubtitle: z
        .string()
        .trim()
        .max(220)
        .default(DEFAULT_FOOTER_CONFIG.newsletterSubtitle),
      newsletterPlaceholder: z
        .string()
        .trim()
        .max(60)
        .default(DEFAULT_FOOTER_CONFIG.newsletterPlaceholder),
      newsletterButtonText: z
        .string()
        .trim()
        .max(40)
        .default(DEFAULT_FOOTER_CONFIG.newsletterButtonText),
      columns: z
        .array(
          z.object({
            id: z.string().trim().min(1).max(40),
            title: z.string().trim().max(40),
            links: z
              .array(
                z.object({
                  id: z.string().trim().min(1).max(40),
                  label: z.string().trim().max(60),
                  href: z.string().trim().max(300),
                }),
              )
              .max(8),
          }),
        )
        .max(4)
        .default(DEFAULT_FOOTER_CONFIG.columns),
      showPayments: z.boolean().default(true),
      paymentsHeading: z.string().trim().max(40).default(DEFAULT_FOOTER_CONFIG.paymentsHeading),
      showWordmark: z.boolean().default(true),
      wordmarkText: z.string().trim().max(40).default(""),
      showWordmarkOrnaments: z.boolean().default(true),
      copyrightText: z.string().trim().max(100).default(""),
      bottomLinkLabel: z.string().trim().max(50).default(DEFAULT_FOOTER_CONFIG.bottomLinkLabel),
      bottomLinkUrl: z.string().trim().max(300).default(""),
    })
    .optional(),
  seoSiteName: z.string().trim().max(60).optional(),
  seoTitle: z.string().trim().max(110).optional(),
  seoDescription: z.string().trim().max(260).optional(),
  menuGridScale: z.number().finite().min(0).max(100).optional(),
  menuGridDensity: z.number().finite().min(0).max(100).optional(),
  headerHeightPx: z.number().finite().min(HEADER_HEIGHT_MIN).max(HEADER_HEIGHT_MAX).optional(),
  logoHeightPx: z.number().finite().min(LOGO_HEIGHT_MIN).max(LOGO_HEIGHT_MAX).optional(),
  brandTextSizePx: z.number().finite().min(BRAND_TEXT_MIN).max(BRAND_TEXT_MAX).optional(),
  menuBadges: z.record(z.string().min(1).max(80), z.string().trim().max(28)).optional(),
  stockSpendEntries: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        date: z.string().min(1).max(40),
        label: z.string().trim().min(1).max(120),
        amount: z.number().finite().min(0).max(10_000_000),
      }),
    )
    .max(500)
    .optional(),
  customCategories: z.array(z.string().trim().min(1).max(32)).max(40).optional(),
  categoryOrder: z.array(z.string().trim().min(1).max(32)).max(60).optional(),
  hiddenCategories: z.array(z.string().trim().min(1).max(32)).max(40).optional(),
  itemOrder: z.array(z.string().trim().min(1).max(80)).max(500).optional(),
  categoryItemOrder: z
    .record(z.string().min(1).max(40), z.array(z.string().trim().min(1).max(80)).max(500))
    .optional(),
  itemCategories: z.record(z.string().min(1).max(80), z.string().trim().min(1).max(32)).optional(),
  itemCategoryLists: z
    .record(z.string().min(1).max(80), z.array(z.string().trim().min(1).max(32)).max(20))
    .optional(),
  itemDescriptions: z.record(z.string().min(1).max(80), z.string().trim().max(240)).optional(),
});

const optionalSafeUrlField = z
  .string()
  .trim()
  .max(300)
  .refine((v) => !v || sanitizeHttpUrl(v) !== null, "Enter a valid https:// or http:// link")
  .default("");

export const reviewRewardsSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  reviewPoints: z.number().int().min(0).max(500).default(20),
  instagramFollowPoints: z.number().int().min(0).max(500).default(10),
  instagramLikePoints: z.number().int().min(0).max(500).default(5),
  facebookFollowPoints: z.number().int().min(0).max(500).default(10),
  facebookLikePoints: z.number().int().min(0).max(500).default(5),
  instagramHandle: z.string().trim().max(60).default(""),
  instagramUrl: optionalSafeUrlField,
  instagramPostUrl: optionalSafeUrlField,
  facebookPageName: z.string().trim().max(80).default(""),
  facebookUrl: optionalSafeUrlField,
  facebookPostUrl: optionalSafeUrlField,
  autoCheckOnReturn: z.boolean().default(true),
  requireScreenshot: z.boolean().default(false),
  requirePhone: z.boolean().default(true),
  reviewCooldownDays: z.number().int().min(0).max(365).default(0),
  requireExistingCustomer: z.boolean().default(true),
  requireOrderOrPin: z.boolean().default(false),
});

export const reviewRewardClaimSchema = z.object({
  id: z.string().min(1).max(80),
  kind: z.enum(["review", "instagram", "facebook"]),
  customerName: z.string().trim().min(1).max(80),
  customerPhone: z.string().trim().max(24).optional(),
  createdAt: z.string().min(1).max(40),
  status: z.enum(["pending", "approved", "rejected"]),
  points: z.number().int().min(0).max(1000),
  pointsCredited: z.boolean().optional(),
  reviewedAt: z.string().min(1).max(40).optional(),
  staffNote: z.string().trim().max(240).optional(),
  rating: z.number().int().min(1).max(5).optional(),
  itemName: z.string().trim().max(80).optional(),
  comment: z.string().trim().max(400).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(6).optional(),
  handle: z.string().trim().max(80).optional(),
  completedFollow: z.boolean().optional(),
  completedLike: z.boolean().optional(),
  screenshotDataUrl: z
    .string()
    .max(350_000)
    .refine((v) => isSafeRasterImageDataUrl(v), "Invalid screenshot image")
    .optional(),
  screenshotName: z.string().trim().max(120).optional(),
  verifiedCustomer: z.boolean().optional(),
  matchedCustomerName: z.string().trim().max(80).optional(),
  verifiedOrderNumber: z.number().int().positive().optional(),
  verificationMethod: z.enum(["order_number", "pin", "record"]).optional(),
});

export const reviewRewardLedgerEntrySchema = z.object({
  key: z.string().min(1).max(120),
  kind: z.enum(["review", "instagram", "facebook"]),
  at: z.string().min(1).max(40),
});

export type PromotionType = "percent" | "fixed" | "bogo";
export type PromotionScope = "order" | "categories" | "items";
export type PromotionStatus = "active" | "scheduled" | "paused" | "expired" | "limit_reached";

export interface Promotion {
  id: string;
  name: string;
  code: string;
  type: PromotionType;
  /** Percentage (0-100) for "percent", peso amount for "fixed", or discount % on free/discounted item for "bogo" (100 = free). */
  value: number;
  /** For "bogo" promotions: number of qualifying items customer must buy (default 2). */
  buyQty?: number | undefined;
  /** For "bogo" promotions: number of items discounted per bundle (default 1). */
  getQty?: number | undefined;
  /** Optional peso cap on discount per order (useful for Percentage Off / BOGO). */
  maxDiscount?: number | null | undefined;
  appliesTo: PromotionScope;
  categoryNames?: string[] | undefined;
  itemIds?: string[] | undefined;
  minPurchase?: number | null | undefined;
  usageLimit?: number | null | undefined;
  perCustomerLimit?: number | null | undefined;
  /** YYYY-MM-DD local calendar start date (inclusive). */
  startDate?: string | null | undefined;
  /** YYYY-MM-DD local calendar end date (inclusive). Auto-refused after this date. */
  endDate?: string | null | undefined;
  priority: number;
  active: boolean;
  stackWithLoyalty?: boolean | undefined;
  showInPosQuickPick?: boolean | undefined;
  notes?: string | undefined;
  usedCount: number;
  usedByCustomer?: Record<string, number> | undefined;
  createdAt: string;
  updatedAt: string;
}

const isoDateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;

export function normalizePromoCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

export const promotionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1, "Enter a promotion name").max(80),
  code: z
    .string()
    .trim()
    .min(2, "Coupon code must be at least 2 characters")
    .max(32)
    .transform((v) => normalizePromoCode(v))
    .refine((v) => v.length >= 2, "Use letters or numbers for the coupon code"),
  type: z.enum(["percent", "fixed", "bogo"]),
  value: z.number().finite().positive().max(1_000_000),
  buyQty: z.number().int().min(1).max(20).optional(),
  getQty: z.number().int().min(1).max(20).optional(),
  maxDiscount: z.number().finite().positive().max(1_000_000).nullable().optional(),
  appliesTo: z.enum(["order", "categories", "items"]).default("order"),
  categoryNames: z.array(z.string().trim().min(1).max(40)).max(40).optional(),
  itemIds: z.array(z.string().trim().min(1).max(80)).max(200).optional(),
  minPurchase: z.number().finite().min(0).max(1_000_000).nullable().optional(),
  usageLimit: z.number().int().min(1).max(1_000_000).nullable().optional(),
  perCustomerLimit: z.number().int().min(1).max(10_000).nullable().optional(),
  startDate: z
    .string()
    .trim()
    .refine((v) => !v || isoDateOnlyRegex.test(v), "Invalid start date")
    .nullable()
    .optional(),
  endDate: z
    .string()
    .trim()
    .refine((v) => !v || isoDateOnlyRegex.test(v), "Invalid end date")
    .nullable()
    .optional(),
  priority: z.number().int().min(-999).max(999).default(0),
  active: z.boolean().default(true),
  stackWithLoyalty: z.boolean().optional(),
  showInPosQuickPick: z.boolean().optional(),
  notes: z.string().trim().max(240).optional(),
  usedCount: z.number().int().min(0).max(10_000_000).default(0),
  usedByCustomer: z.record(z.string().min(1).max(80), z.number().int().min(0)).optional(),
  createdAt: z.string().min(1).max(60),
  updatedAt: z.string().min(1).max(60),
});

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getPromotionStatus(promo: Promotion, now: Date = new Date()): PromotionStatus {
  const today = toLocalYmd(now);
  if (promo.endDate && today > promo.endDate) return "expired";
  if (!promo.active) return "paused";
  if (promo.usageLimit && promo.usedCount >= promo.usageLimit) return "limit_reached";
  if (promo.startDate && today < promo.startDate) return "scheduled";
  return "active";
}

export function formatPromotionSummary(promo: Promotion, currency = "₱"): string {
  const valueStr =
    promo.type === "percent"
      ? `${promo.value}% off${promo.maxDiscount ? ` (max ${money(promo.maxDiscount, currency)})` : ""}`
      : promo.type === "fixed"
        ? `${money(promo.value, currency)} off`
        : `Buy ${promo.buyQty ?? 2} Get ${promo.getQty ?? 1} ${promo.value >= 100 ? "Free" : `${promo.value}% off`}`;
  const scopeStr =
    promo.appliesTo === "categories"
      ? `${promo.categoryNames?.length ?? 0} categor${(promo.categoryNames?.length ?? 0) === 1 ? "y" : "ies"}`
      : promo.appliesTo === "items"
        ? `${promo.itemIds?.length ?? 0} item${(promo.itemIds?.length ?? 0) === 1 ? "" : "s"}`
        : "Whole order";
  const parts = [valueStr, scopeStr];
  if (promo.minPurchase && promo.minPurchase > 0) {
    parts.push(`Min ${money(promo.minPurchase, currency)}`);
  }
  return parts.join(" · ");
}

export type EvaluatePromotionResult =
  | {
      ok: true;
      discount: number;
      eligibleSubtotal: number;
      label: string;
      status: "active";
    }
  | {
      ok: false;
      reason: string;
      status: PromotionStatus;
    };

export function evaluateCouponPromotion(input: {
  promo: Promotion;
  lines: ReadonlyArray<{ itemId?: string | undefined; qty: number; price: number }>;
  items: ReadonlyArray<MenuItem>;
  homeContent?: Partial<HomeContentSettings> | null | undefined;
  customerKey?: string | null | undefined;
  currency?: string | undefined;
  now?: Date | undefined;
}): EvaluatePromotionResult {
  const { promo, lines, items, homeContent, customerKey } = input;
  const currency = input.currency ?? "₱";
  const now = input.now ?? new Date();
  const status = getPromotionStatus(promo, now);

  if (status === "expired") {
    return {
      ok: false,
      status,
      reason: `Promotion "${promo.code}" expired on ${promo.endDate}. Move the end date and switch it back on to reuse it.`,
    };
  }
  if (status === "paused") {
    return {
      ok: false,
      status,
      reason: `Promotion "${promo.code}" is currently turned off.`,
    };
  }
  if (status === "scheduled") {
    return {
      ok: false,
      status,
      reason: `Promotion "${promo.code}" starts on ${promo.startDate}.`,
    };
  }
  if (status === "limit_reached") {
    return {
      ok: false,
      status,
      reason: `Promotion "${promo.code}" has reached its usage limit (${promo.usedCount}/${promo.usageLimit}).`,
    };
  }

  if (promo.perCustomerLimit && promo.perCustomerLimit > 0) {
    const cleanKey = customerKey?.trim() ? normalizeLoyaltyKey(customerKey) : "";
    if (!cleanKey) {
      return {
        ok: false,
        status: "active",
        reason: `Select or enter a customer to verify the ${promo.perCustomerLimit}-per-customer limit for "${promo.code}".`,
      };
    }
    const custUsed = promo.usedByCustomer?.[cleanKey] ?? 0;
    if (custUsed >= promo.perCustomerLimit) {
      return {
        ok: false,
        status: "active",
        reason: `This customer has already used "${promo.code}" (${custUsed}/${promo.perCustomerLimit} max).`,
      };
    }
  }

  const orderSubtotal = roundPeso(
    lines.reduce((sum, l) => sum + Math.max(0, l.qty) * Math.max(0, l.price), 0),
  );
  if (orderSubtotal <= 0) {
    return { ok: false, status: "active", reason: "Add items to the ticket first." };
  }

  if (promo.minPurchase && promo.minPurchase > 0 && orderSubtotal < promo.minPurchase) {
    const remaining = roundPeso(promo.minPurchase - orderSubtotal);
    return {
      ok: false,
      status: "active",
      reason: `Add ${money(remaining, currency)} more to meet the ${money(promo.minPurchase, currency)} minimum purchase.`,
    };
  }

  const itemsById = new Map(items.map((item) => [item.id, item]));
  const catSet = new Set((promo.categoryNames ?? []).map((c) => c.trim().toLowerCase()));
  const itemSet = new Set(promo.itemIds ?? []);

  const qualifyingLines = lines.filter((line) => {
    if (!(line.qty > 0) || !(line.price > 0)) return false;
    if (promo.appliesTo === "order") return true;
    if (promo.appliesTo === "items") {
      return Boolean(line.itemId && itemSet.has(line.itemId));
    }
    if (promo.appliesTo === "categories") {
      const menuItem = line.itemId ? itemsById.get(line.itemId) : undefined;
      if (!menuItem) return false;
      return resolveItemCategories(menuItem, homeContent).some((c) =>
        catSet.has(c.trim().toLowerCase()),
      );
    }
    return true;
  });

  const eligibleSubtotal = roundPeso(
    qualifyingLines.reduce((sum, l) => sum + Math.max(0, l.qty) * Math.max(0, l.price), 0),
  );

  if (eligibleSubtotal <= 0) {
    return {
      ok: false,
      status: "active",
      reason: `No items in this order qualify for "${promo.code}".`,
    };
  }

  let discount = 0;
  if (promo.type === "percent") {
    const pct = Math.min(100, Math.max(0, promo.value));
    discount = roundPeso(eligibleSubtotal * (pct / 100));
  } else if (promo.type === "fixed") {
    discount = roundPeso(Math.min(eligibleSubtotal, Math.max(0, promo.value)));
  } else {
    // Buy X Get Y (discounts cheapest Y units per complete X+Y bundle of qualifying items)
    const buyQty = Math.max(1, Math.floor(promo.buyQty ?? 2));
    const getQty = Math.max(1, Math.floor(promo.getQty ?? 1));
    const bundleSize = buyQty + getQty;
    const unitPrices: number[] = [];
    for (const line of qualifyingLines) {
      const count = Math.max(0, Math.floor(line.qty));
      for (let i = 0; i < count; i++) unitPrices.push(line.price);
    }
    if (unitPrices.length < bundleSize) {
      const needed = bundleSize - unitPrices.length;
      return {
        ok: false,
        status: "active",
        reason: `Add ${needed} more qualifying item${needed === 1 ? "" : "s"} for Buy ${buyQty} Get ${getQty}.`,
      };
    }
    unitPrices.sort((a, b) => b - a); // Highest-priced paid first; cheapest in each bundle discounted
    const bundles = Math.floor(unitPrices.length / bundleSize);
    const pct = Math.min(100, Math.max(0, promo.value));
    let rawBogoDiscount = 0;
    for (let b = 0; b < bundles; b++) {
      const sliceStart = b * bundleSize + buyQty;
      for (let g = 0; g < getQty; g++) {
        rawBogoDiscount += (unitPrices[sliceStart + g] ?? 0) * (pct / 100);
      }
    }
    discount = roundPeso(Math.min(eligibleSubtotal, rawBogoDiscount));
  }

  if (promo.maxDiscount && promo.maxDiscount > 0) {
    discount = roundPeso(Math.min(discount, promo.maxDiscount));
  }
  discount = roundPeso(Math.min(orderSubtotal, discount));

  if (discount <= 0) {
    return {
      ok: false,
      status: "active",
      reason: `Promotion "${promo.code}" results in ₱0 discount for this order.`,
    };
  }

  return {
    ok: true,
    status: "active",
    discount,
    eligibleSubtotal,
    label: `${promo.name} (${promo.code})`,
  };
}

const extendedCafeSettingsSchema = z.object({
  logoDataUrl: safeImageRefSchema.nullable().optional(),
  faviconDataUrl: safeImageRefSchema.nullable().optional(),
  logoSize: z.enum(["small", "medium", "large"]).optional(),
  menuSize: z.enum(["compact", "regular", "large"]).optional(),
  gcashQrDataUrl: safeImageRefSchema.nullable().optional(),
  gcashPaymentUrl: safeHttpUrlSchema.nullable().optional(),
  loyalty: extendedLoyaltySchema.optional(),
  featuredBanner: extendedBannerSchema.optional(),
  homeContent: homeContentSchema.optional(),
  itemDrinkOptions: z.record(z.string(), drinkOptionsSchema).optional(),
  paymentMethods: z.array(paymentMethodConfigSchema).max(20).optional(),
  reviewRewards: reviewRewardsSettingsSchema.optional(),
  reviewRewardClaims: z.array(reviewRewardClaimSchema).max(200).optional(),
  reviewRewardLedger: z.array(reviewRewardLedgerEntrySchema).max(2000).optional(),
  ingredientYields: z.record(z.string().min(1).max(80), ingredientYieldSchema).optional(),
  promotions: z.array(promotionSchema).max(200).optional(),
  delivery: deliverySettingsSchema.optional(),
});

export function parseExtendedCafeSettings(raw: string | null | undefined): ExtendedCafeSettings {
  if (!raw) return {};
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const checked = extendedCafeSettingsSchema.safeParse(parsedJson);
    if (!checked.success) return {};
    return checked.data;
  } catch {
    return {};
  }
}

export function serializeExtendedCafeSettings(ext: ExtendedCafeSettings): string {
  const checked = extendedCafeSettingsSchema.parse(ext);
  return JSON.stringify(checked);
}

export interface CafeSnapshot {
  settings: CafeSettings;
  ingredients: Ingredient[];
  items: MenuItem[];
  sales: Sale[];
  customers?: LoyaltyCustomer[] | undefined;
}

export type ShopItem = {
  id: string;
  name: string;
  category: string;
  categories?: string[] | undefined;
  description?: string | undefined;
  price: number;
  image: string | null;
  soldOut: boolean;
  drinkOptions?: DrinkOptionsConfig | undefined;
};

export type Shop = {
  cafeName: string;
  currency: string;
  open: boolean;
  gcashNumber: string | null;
  gcashName: string | null;
  gcashQrDataUrl?: string | null | undefined;
  gcashPaymentUrl?: string | null | undefined;
  logoDataUrl?: string | null | undefined;
  faviconDataUrl?: string | null | undefined;
  logoSize?: LogoSize | undefined;
  menuSize?: MenuSize | undefined;
  loyalty?: LoyaltySettings | undefined;
  featuredBanner?: FeaturedBanner | undefined;
  homeContent?: HomeContentSettings | undefined;
  paymentMethods?: PaymentMethodConfig[] | undefined;
  reviewRewards?: ReviewRewardsSettings | undefined;
  publicReviews?: PublicCustomerReview[] | undefined;
  delivery?: DeliverySettings | undefined;
  items: ShopItem[];
};

export type PlacedOrderLine = {
  itemId?: string | undefined;
  name: string;
  qty: number;
  price: number;
  size?: string | undefined;
  addons?: string[] | undefined;
};

export type PlacedOrder = {
  id: string;
  number: number;
  at?: string | undefined;
  total: number;
  payment: string;
  paymentMethodId?: string | undefined;
  paymentMethod?: string | undefined;
  status: string;
  statusNote?: string | undefined;
  statusUpdatedAt?: string | undefined;
  statusHistory?: StatusUpdate[] | undefined;
  phone?: string | undefined;
  rewardAwarded?: boolean | undefined;
  rewardRedeemed?: boolean | undefined;
  loyaltyCustomer?: LoyaltyCustomer | null | undefined;
  gcashPayment?: GcashPaymentNotice | undefined;
  delivery?: OrderDeliveryInfo | undefined;
  lines: PlacedOrderLine[];
};

export interface PreviousOrderLine {
  itemId?: string | undefined;
  name: string;
  qty: number;
  price: number;
  currentPrice: number | null;
  available: boolean;
  soldOut: boolean;
  size?: string | undefined;
  addons?: string[] | undefined;
}

export interface PreviousOrder {
  id: string;
  number: number;
  at: string;
  status: string;
  payment: string;
  total: number;
  currentTotal: number;
  hasUnavailableItems: boolean;
  hasPriceChanges: boolean;
  lines: PreviousOrderLine[];
}

export interface ReorderPriceChange {
  name: string;
  oldPrice: number;
  newPrice: number;
}

export interface ReorderCartPlan {
  nextBasket: Record<string, number>;
  addedUnits: number;
  addedItemNames: string[];
  unavailableNames: string[];
  priceChanges: ReorderPriceChange[];
  cappedNames: string[];
}

function findMatchingShopItem(
  line: Pick<PlacedOrderLine, "itemId" | "name">,
  shopItems: ShopItem[],
): ShopItem | undefined {
  if (line.itemId) {
    const byId = shopItems.find((item) => item.id === line.itemId);
    if (byId) return byId;
  }
  const normalizedName = line.name.trim().toLowerCase();
  if (!normalizedName) return undefined;
  return shopItems.find((item) => item.name.trim().toLowerCase() === normalizedName);
}

/** Enriches a stored order against the live storefront menu for availability and current prices. */
export function buildPreviousOrderSummary(
  raw: {
    id: string;
    number: number;
    at: string;
    status: string;
    payment: string;
    total: number;
    lines: PlacedOrderLine[];
  },
  shopItems: ShopItem[],
): PreviousOrder {
  let currentTotal = 0;
  let hasUnavailableItems = false;
  let hasPriceChanges = false;

  const enrichedLines: PreviousOrderLine[] = raw.lines.map((line) => {
    const match = findMatchingShopItem(line, shopItems);
    const available = Boolean(match && !match.soldOut);
    const soldOut = Boolean(match?.soldOut);
    const currentPrice = match ? resolveOrderLineUnitPrice(match, line.size, line.addons) : null;

    if (!available) {
      hasUnavailableItems = true;
    } else if (currentPrice !== null) {
      currentTotal += currentPrice * line.qty;
      if (currentPrice !== line.price) {
        hasPriceChanges = true;
      }
    }

    return {
      itemId: match?.id ?? line.itemId,
      name: match?.name ?? line.name,
      qty: line.qty,
      price: line.price,
      currentPrice,
      available,
      soldOut,
      size: line.size,
      addons: line.addons,
    };
  });

  return {
    id: raw.id,
    number: raw.number,
    at: raw.at,
    status: raw.status,
    payment: raw.payment,
    total: raw.total,
    currentTotal,
    hasUnavailableItems,
    hasPriceChanges,
    lines: enrichedLines,
  };
}

/**
 * Checks live availability & current menu prices before adding a previous order's items to the cart.
 * Never submits or pays for the order.
 */
export function buildReorderCartPlan(
  order: Pick<PreviousOrder, "lines">,
  shopItems: ShopItem[],
  currentBasket: Record<string, number>,
): ReorderCartPlan {
  const nextBasket: Record<string, number> = { ...currentBasket };
  let addedUnits = 0;
  const addedItemNames: string[] = [];
  const unavailableNames: string[] = [];
  const priceChanges: ReorderPriceChange[] = [];
  const cappedNames: string[] = [];

  for (const line of order.lines) {
    const match = findMatchingShopItem(line, shopItems);
    if (!match || match.soldOut) {
      unavailableNames.push(line.name);
      continue;
    }

    const existingQty = nextBasket[match.id] ?? 0;
    const desiredQty = existingQty + Math.max(1, Math.floor(line.qty));
    const cappedQty = Math.min(20, desiredQty);
    const delta = cappedQty - existingQty;

    if (desiredQty > 20) {
      cappedNames.push(match.name);
    }

    if (delta > 0) {
      nextBasket[match.id] = cappedQty;
      addedUnits += delta;
      addedItemNames.push(match.name);
    }

    if (match.price !== line.price) {
      priceChanges.push({
        name: match.name,
        oldPrice: line.price,
        newPrice: match.price,
      });
    }
  }

  return {
    nextBasket,
    addedUnits,
    addedItemNames,
    unavailableNames,
    priceChanges,
    cappedNames,
  };
}

export const DECLINE_REASONS = [
  "Out of stock for an item in your order",
  "We're closing soon and can't prepare this in time",
  "Unable to verify your GCash payment",
  "Kitchen is temporarily at capacity",
] as const;

export function formatOrderNotification(args: {
  cafeName: string;
  number: number;
  status: string;
  customer?: string | undefined;
  note?: string | undefined;
  trackingUrl?: string | undefined;
}): string {
  const greeting = args.customer ? `Hi ${args.customer}, ` : "Hi, ";
  const head = `${greeting}update on your ${args.cafeName} order #${args.number}: `;
  const statusLine =
    args.status === "preparing"
      ? "we've accepted your order and are making it now."
      : args.status === "ready"
        ? "your order is ready for pickup at the counter!"
        : args.status === "done"
          ? "your order has been picked up. Thank you!"
          : args.status === "declined"
            ? "sorry, we had to decline your order."
            : args.status === "cancelled"
              ? "your order has been cancelled."
              : args.status === "voided"
                ? "your order has been voided."
                : "we've received your order.";
  const reason = args.note?.trim() ? ` Note: ${args.note.trim()}.` : "";
  const link = args.trackingUrl ? ` Track here: ${args.trackingUrl}` : "";
  return `${head}${statusLine}${reason}${link}`;
}

export type SalesPeriod = "daily" | "weekly" | "monthly" | "total";

export function money(n: number, currency: string): string {
  const r = Math.round(n * 100) / 100;
  return `${currency}${r.toLocaleString("en-PH", {
    minimumFractionDigits: Number.isInteger(r) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/** A mobile number in the groups people say it in: 0908 928 9389. */
export function phoneGroups(text: string): string {
  const d = normalizePhoneDigits(text);
  return [d.slice(0, 4), d.slice(4, 7), d.slice(7)].filter(Boolean).join(" ");
}

/** Resolves a built-in menu image key or an uploaded data/HTTP image URL. */
export function resolveMenuImage(
  image: string | null | undefined,
  builtIn: Record<string, string>,
): string | undefined {
  if (!image) return undefined;
  if (
    image.startsWith("data:image/") ||
    image.startsWith("http://") ||
    image.startsWith("https://")
  ) {
    return image;
  }
  return builtIn[image];
}

/** What the basket comes to at the menu's prices; lines for items no longer on the menu count for nothing. */
export function basketTotal(
  basket: Record<string, number>,
  items: Pick<ShopItem, "id" | "price">[],
): number {
  return items.reduce((sum, item) => sum + (basket[item.id] ?? 0) * item.price, 0);
}

/** Cost of one gram, millilitre or piece. */
export function unitCost(ing: Ingredient): number {
  return ing.packSize > 0 ? ing.packCost / ing.packSize : 0;
}

/** What the ingredients of one serving cost. Lines naming a removed ingredient cost nothing. */
export function itemCost(item: Pick<MenuItem, "recipe">, ingredients: Ingredient[]): number {
  return item.recipe.reduce((sum, line) => {
    const ing = ingredients.find((i) => i.id === line.ingredientId);
    return sum + (ing ? unitCost(ing) * line.qty : 0);
  }, 0);
}

/** Share of the price that goes to ingredients, 0 to 1 (and above 1 when it sells at a loss). */
export function foodCostShare(cost: number, price: number): number {
  return price > 0 ? cost / price : 0;
}

/** The lowest price, rounded up to the next 5, that keeps ingredients within the target share. */
export function suggestedPrice(cost: number, target: number): number {
  if (cost <= 0 || target <= 0) return 0;
  return Math.ceil(cost / target / 5) * 5;
}

/** How many more servings the stock allows; Infinity for an item with no recipe. */
export function servingsLeft(item: Pick<MenuItem, "recipe">, ingredients: Ingredient[]): number {
  let left = Infinity;
  for (const line of item.recipe) {
    const ing = ingredients.find((i) => i.id === line.ingredientId);
    if (!ing || line.qty <= 0) continue;
    left = Math.min(left, Math.floor(ing.stock / line.qty));
  }
  return left;
}

export function isLow(ing: Ingredient): boolean {
  return ing.stock <= ing.lowAt;
}

/** An amount with its unit, in the size people say: 2.4 kg, 850 ml, 9 pcs. */
export function amount(n: number, unit: Unit): string {
  const r = (x: number) => String(Math.round(x * 10) / 10);
  if (unit === "pc") return `${r(n)} ${n === 1 ? "pc" : "pcs"}`;
  if (n >= 1000) return `${r(n / 1000)} ${unit === "g" ? "kg" : "L"}`;
  return `${r(n)} ${unit}`;
}

export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function startOfWeek(t: number): number {
  const d = new Date(startOfDay(t));
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  return d.getTime();
}

export function startOfMonth(t: number): number {
  const d = new Date(startOfDay(t));
  d.setDate(1);
  return d.getTime();
}

export function filterSalesByPeriod(sales: Sale[], period: SalesPeriod, now = Date.now()): Sale[] {
  if (period === "total") return sales;
  const from =
    period === "daily"
      ? startOfDay(now)
      : period === "weekly"
        ? startOfWeek(now)
        : startOfMonth(now);
  return sales.filter((s) => Date.parse(s.at) >= from);
}

/** Parses YYYY-MM-DD in local time (or ISO timestamp) to epoch ms for stock spend filtering. */
export function parseStockSpendDateMs(value: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    if (!year || !month || !day) return null;
    return new Date(year, month - 1, day).getTime();
  }
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Computes total replacement value of positive on-hand ingredient stock. */
export function stockValueOnHand(ingredients: Ingredient[]): number {
  return ingredients.reduce((sum, ing) => sum + Math.max(0, ing.stock) * unitCost(ing), 0);
}

export interface StockRestockSummary {
  ingredientCount: number;
  stockValueOnHand: number;
  fullRestockCost: number;
  reorderCount: number;
  reorderCost: number;
  outCount: number;
}

/** Summarizes total stock value on hand, 1-pack full restock price, and low/out reorder cost. */
export function stockRestockSummary(ingredients: Ingredient[]): StockRestockSummary {
  let valueOnHand = 0;
  let fullRestockCost = 0;
  let reorderCount = 0;
  let reorderCost = 0;
  let outCount = 0;
  for (const ing of ingredients) {
    valueOnHand += Math.max(0, ing.stock) * unitCost(ing);
    const packCost = Math.max(0, ing.packCost);
    fullRestockCost += packCost;
    if (ing.stock <= 0) outCount += 1;
    if (isLow(ing)) {
      reorderCount += 1;
      reorderCost += packCost;
    }
  }
  return {
    ingredientCount: ingredients.length,
    stockValueOnHand: valueOnHand,
    fullRestockCost,
    reorderCount,
    reorderCost,
    outCount,
  };
}

export function activeSales(sales: Sale[]): Sale[] {
  return sales.filter((s) => !isExcludedStatus(s.status));
}

export function salesTotal(sales: Sale[]): number {
  return activeSales(sales).reduce((sum, s) => sum + s.total, 0);
}

export function normalizePhoneDigits(raw: string): string {
  const normalized = normalizePhilippineMobile(raw);
  if (normalized) return normalized;
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("00639")) return `09${digits.slice(5)}`;
  if (digits.startsWith("639")) return `09${digits.slice(3)}`;
  return digits;
}

export function calcStampsEarned(lines: Pick<SaleLine, "qty">[], rule: StampRule): number {
  if (rule === "per_order") return lines.length > 0 ? 1 : 0;
  return lines.reduce((sum, l) => sum + Math.max(0, l.qty), 0);
}

export function calcPointsEarned(total: number, pointsPerPeso: number): number {
  if (total <= 0 || pointsPerPeso <= 0) return 0;
  return Math.floor(total / pointsPerPeso);
}

export function rewardsAvailable(
  customer: Pick<LoyaltyCustomer, "stamps" | "points">,
  settings: LoyaltySettings,
): number {
  if (!settings.enabled) return 0;
  if (settings.mode === "stamps") {
    return settings.stampsNeeded > 0 ? Math.floor(customer.stamps / settings.stampsNeeded) : 0;
  }
  return settings.pointsToRedeem > 0 ? Math.floor(customer.points / settings.pointsToRedeem) : 0;
}

export function isValidPin(raw: string): boolean {
  return /^\d{4}$/.test(raw.trim());
}

export type ParsedLoyaltyQr =
  { type: "stamp"; phone: string } | { type: "claim"; phone: string; code: string };

export function formatStampQrPayload(phone: string, baseUrl?: string): string {
  const digits = normalizePhoneDigits(phone);
  if (baseUrl) {
    const cleanBase = baseUrl.replace(/\/+$/, "");
    return `${cleanBase}/staff?scan=stamp&phone=${encodeURIComponent(digits)}`;
  }
  return `roxpresso:stamp:${digits}`;
}

export function formatClaimQrPayload(phone: string, code: string, baseUrl?: string): string {
  const digits = normalizePhoneDigits(phone);
  const cleanCode = code.replace(/\D/g, "").slice(0, 4);
  if (baseUrl) {
    const cleanBase = baseUrl.replace(/\/+$/, "");
    return `${cleanBase}/staff?scan=claim&phone=${encodeURIComponent(digits)}&code=${encodeURIComponent(cleanCode)}`;
  }
  return `roxpresso:claim:${digits}:${cleanCode}`;
}

export function parseLoyaltyQr(raw: string): ParsedLoyaltyQr | null {
  const text = raw.trim();
  if (!text) return null;

  // Support full URLs generated for native phone Camera scanning (e.g. https://.../staff?scan=stamp&phone=...)
  if (/^https?:\/\//i.test(text) || text.startsWith("/staff?")) {
    try {
      const url = text.startsWith("/") ? new URL(text, "https://local.invalid") : new URL(text);
      const scan = url.searchParams.get("scan");
      const phone = normalizePhoneDigits(url.searchParams.get("phone") ?? "");
      const code = (url.searchParams.get("code") ?? "").replace(/\D/g, "");
      if (scan === "claim" && phone.length >= 7 && code.length === 4) {
        return { type: "claim", phone, code };
      }
      if ((scan === "stamp" || scan === "loyalty") && phone.length >= 7) {
        return { type: "stamp", phone };
      }
    } catch {
      // Fall through to legacy patterns.
    }
  }

  const claimMatch = /^roxpresso:claim:(\d{7,15}):(\d{4})$/i.exec(text);
  if (claimMatch && claimMatch[1] && claimMatch[2]) {
    return { type: "claim", phone: claimMatch[1], code: claimMatch[2] };
  }

  const stampMatch = /^roxpresso:stamp:(\d{7,15})$/i.exec(text);
  if (stampMatch && stampMatch[1]) {
    return { type: "stamp", phone: stampMatch[1] };
  }

  const digits = normalizePhoneDigits(text);
  if (digits.length >= 7 && digits.length <= 15 && /^\+?[\d\s\-()]+$/.test(text)) {
    return { type: "stamp", phone: digits };
  }

  return null;
}

// ---------------------------------------------------------------------------
// Web Analytics (Website Visits & Online Order Locations)
// ---------------------------------------------------------------------------

export type WebDeviceType = "mobile" | "tablet" | "desktop";
export type WebLocationSource = "geo" | "timezone" | "unknown";
export type WebAnalyticsPeriod = "today" | "7d" | "30d" | "all";

export const MAX_STORED_VISITS = 1500;
export const MAX_STORED_ORDER_ORIGINS = 500;

export interface WebVisitEvent {
  id: string;
  at: string;
  visitorId: string;
  path: string;
  city: string | null;
  region: string | null;
  country: string | null;
  locationLabel: string;
  locationSource: WebLocationSource;
  device: WebDeviceType;
  browser: string;
  source: string;
  referrerHost: string | null;
}

export interface OrderOriginEvent {
  orderId: string;
  orderNumber: number;
  at: string;
  total: number;
  visitorId?: string | undefined;
  city: string | null;
  region: string | null;
  country: string | null;
  locationLabel: string;
  locationSource: WebLocationSource;
  device: WebDeviceType;
  browser: string;
  source: string;
  referrerHost: string | null;
}

export interface StoredWebAnalytics {
  visits: WebVisitEvent[];
  orderOrigins: OrderOriginEvent[];
}

export const clientAnalyticsMetaSchema = z.object({
  visitorId: z
    .string()
    .trim()
    .min(6)
    .max(64)
    .regex(/^[a-zA-Z0-9_-]+$/, "Invalid visitor id")
    .optional(),
  path: z
    .string()
    .trim()
    .max(120)
    .refine((p) => p.startsWith("/"), "Invalid path")
    .optional(),
  referrer: z.string().trim().max(300).optional(),
  utmSource: z.string().trim().max(60).optional(),
  timezone: z.string().trim().max(80).optional(),
  screenWidth: z.number().int().min(100).max(10_000).optional(),
});

export type ClientAnalyticsMeta = z.infer<typeof clientAnalyticsMetaSchema>;

const webVisitEventSchema = z.object({
  id: z.string().min(1).max(64),
  at: z.string().min(1).max(40),
  visitorId: z.string().min(1).max(64),
  path: z.string().min(1).max(120),
  city: z.string().max(80).nullable(),
  region: z.string().max(80).nullable(),
  country: z.string().max(80).nullable(),
  locationLabel: z.string().min(1).max(120),
  locationSource: z.enum(["geo", "timezone", "unknown"]),
  device: z.enum(["mobile", "tablet", "desktop"]),
  browser: z.string().min(1).max(40),
  source: z.string().min(1).max(60),
  referrerHost: z.string().max(100).nullable(),
});

const orderOriginEventSchema = z.object({
  orderId: z.string().min(1).max(80),
  orderNumber: z.number().int().min(0),
  at: z.string().min(1).max(40),
  total: z.number().min(0),
  visitorId: z.string().max(64).optional(),
  city: z.string().max(80).nullable(),
  region: z.string().max(80).nullable(),
  country: z.string().max(80).nullable(),
  locationLabel: z.string().min(1).max(120),
  locationSource: z.enum(["geo", "timezone", "unknown"]),
  device: z.enum(["mobile", "tablet", "desktop"]),
  browser: z.string().min(1).max(40),
  source: z.string().min(1).max(60),
  referrerHost: z.string().max(100).nullable(),
});

const storedWebAnalyticsSchema = z.object({
  visits: z.array(webVisitEventSchema).default([]),
  orderOrigins: z.array(orderOriginEventSchema).default([]),
});

export function emptyStoredWebAnalytics(): StoredWebAnalytics {
  return {
    visits: [],
    orderOrigins: [],
  };
}

export function parseStoredWebAnalytics(raw: string | null | undefined): StoredWebAnalytics {
  if (!raw) return emptyStoredWebAnalytics();
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const checked = storedWebAnalyticsSchema.safeParse(parsedJson);
    if (!checked.success) return emptyStoredWebAnalytics();
    return {
      visits: checked.data.visits.slice(-MAX_STORED_VISITS),
      orderOrigins: checked.data.orderOrigins.slice(-MAX_STORED_ORDER_ORIGINS),
    };
  } catch {
    return emptyStoredWebAnalytics();
  }
}

export function serializeStoredWebAnalytics(data: StoredWebAnalytics): string {
  const checked = storedWebAnalyticsSchema.parse({
    visits: data.visits.slice(-MAX_STORED_VISITS),
    orderOrigins: data.orderOrigins.slice(-MAX_STORED_ORDER_ORIGINS),
  });
  return JSON.stringify(checked);
}

export interface WebAnalyticsTrendPoint {
  label: string;
  visits: number;
  orders: number;
  revenue: number;
}

export interface WebAnalyticsLocationRow {
  label: string;
  city: string | null;
  region: string | null;
  country: string | null;
  locationSource: WebLocationSource;
  visits: number;
  uniqueVisitors: number;
  orders: number;
  revenue: number;
  conversionRate: number;
}

export interface WebAnalyticsSourceRow {
  source: string;
  visits: number;
  orders: number;
  revenue: number;
  share: number;
}

export interface WebAnalyticsDeviceRow {
  device: WebDeviceType;
  label: string;
  visits: number;
  orders: number;
  share: number;
}

export interface WebAnalyticsBrowserRow {
  browser: string;
  visits: number;
  share: number;
}

export interface WebAnalyticsSummary {
  period: WebAnalyticsPeriod;
  totalVisits: number;
  uniqueVisitors: number;
  onlineOrders: number;
  onlineRevenue: number;
  conversionRate: number;
  mobileShare: number;
  returningVisitorRate: number;
  topOrderLocation: WebAnalyticsLocationRow | null;
  trend: WebAnalyticsTrendPoint[];
  locations: WebAnalyticsLocationRow[];
  sources: WebAnalyticsSourceRow[];
  devices: WebAnalyticsDeviceRow[];
  browsers: WebAnalyticsBrowserRow[];
  recentOrders: OrderOriginEvent[];
  recentVisits: WebVisitEvent[];
}

function periodStartMs(period: WebAnalyticsPeriod, now: number): number | null {
  if (period === "all") return null;
  if (period === "today") return startOfDay(now);
  const days = period === "7d" ? 6 : 29;
  const d = new Date(startOfDay(now));
  d.setDate(d.getDate() - days);
  return d.getTime();
}

function formatDayShort(ts: number): string {
  return new Date(ts).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatHourShort(hour: number): string {
  if (hour === 0) return "12a";
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return "12p";
  return `${hour - 12}p`;
}

export function summarizeWebAnalytics(
  store: StoredWebAnalytics,
  period: WebAnalyticsPeriod,
  now = Date.now(),
): WebAnalyticsSummary {
  const fromMs = periodStartMs(period, now);
  const visits =
    fromMs === null
      ? store.visits
      : store.visits.filter((v) => {
          const t = Date.parse(v.at);
          return Number.isFinite(t) && t >= fromMs;
        });
  const orderOrigins =
    fromMs === null
      ? store.orderOrigins
      : store.orderOrigins.filter((o) => {
          const t = Date.parse(o.at);
          return Number.isFinite(t) && t >= fromMs;
        });

  const totalVisits = visits.length;
  const uniqueVisitorSet = new Set(visits.map((v) => v.visitorId));
  const uniqueVisitors = uniqueVisitorSet.size;
  const onlineOrders = orderOrigins.length;
  const onlineRevenue = orderOrigins.reduce((sum, o) => sum + o.total, 0);
  const conversionRate =
    uniqueVisitors > 0 ? Math.min(100, Math.round((onlineOrders / uniqueVisitors) * 1000) / 10) : 0;

  // Returning visitors (visited more than once across stored visits)
  const visitorCounts = new Map<string, number>();
  for (const v of store.visits) {
    visitorCounts.set(v.visitorId, (visitorCounts.get(v.visitorId) ?? 0) + 1);
  }
  let returningInPeriod = 0;
  for (const vid of uniqueVisitorSet) {
    if ((visitorCounts.get(vid) ?? 0) > 1) returningInPeriod += 1;
  }
  const returningVisitorRate =
    uniqueVisitors > 0 ? Math.round((returningInPeriod / uniqueVisitors) * 100) : 0;

  // Locations aggregation
  const locMap = new Map<
    string,
    {
      label: string;
      city: string | null;
      region: string | null;
      country: string | null;
      locationSource: WebLocationSource;
      visits: number;
      visitors: Set<string>;
      orders: number;
      revenue: number;
    }
  >();

  for (const v of visits) {
    const key = v.locationLabel;
    let entry = locMap.get(key);
    if (!entry) {
      entry = {
        label: v.locationLabel,
        city: v.city,
        region: v.region,
        country: v.country,
        locationSource: v.locationSource,
        visits: 0,
        visitors: new Set(),
        orders: 0,
        revenue: 0,
      };
      locMap.set(key, entry);
    }
    entry.visits += 1;
    entry.visitors.add(v.visitorId);
    if (v.locationSource === "geo") entry.locationSource = "geo";
  }

  for (const o of orderOrigins) {
    const key = o.locationLabel;
    let entry = locMap.get(key);
    if (!entry) {
      entry = {
        label: o.locationLabel,
        city: o.city,
        region: o.region,
        country: o.country,
        locationSource: o.locationSource,
        visits: 0,
        visitors: new Set(),
        orders: 0,
        revenue: 0,
      };
      locMap.set(key, entry);
    }
    entry.orders += 1;
    entry.revenue += o.total;
    if (o.visitorId) entry.visitors.add(o.visitorId);
    if (o.locationSource === "geo") entry.locationSource = "geo";
  }

  const locations: WebAnalyticsLocationRow[] = Array.from(locMap.values())
    .map((entry) => {
      const uniq = entry.visitors.size;
      return {
        label: entry.label,
        city: entry.city,
        region: entry.region,
        country: entry.country,
        locationSource: entry.locationSource,
        visits: entry.visits,
        uniqueVisitors: uniq,
        orders: entry.orders,
        revenue: entry.revenue,
        conversionRate: uniq > 0 ? Math.min(100, Math.round((entry.orders / uniq) * 1000) / 10) : 0,
      };
    })
    .sort((a, b) => b.orders - a.orders || b.revenue - a.revenue || b.visits - a.visits);

  const topOrderLocation = locations.find((l) => l.orders > 0) ?? locations[0] ?? null;

  // Sources aggregation
  const sourceMap = new Map<string, { visits: number; orders: number; revenue: number }>();
  for (const v of visits) {
    const cur = sourceMap.get(v.source) ?? { visits: 0, orders: 0, revenue: 0 };
    cur.visits += 1;
    sourceMap.set(v.source, cur);
  }
  for (const o of orderOrigins) {
    const cur = sourceMap.get(o.source) ?? { visits: 0, orders: 0, revenue: 0 };
    cur.orders += 1;
    cur.revenue += o.total;
    sourceMap.set(o.source, cur);
  }
  const sources: WebAnalyticsSourceRow[] = Array.from(sourceMap.entries())
    .map(([source, stat]) => ({
      source,
      visits: stat.visits,
      orders: stat.orders,
      revenue: stat.revenue,
      share: totalVisits > 0 ? Math.round((stat.visits / totalVisits) * 100) : 0,
    }))
    .sort((a, b) => b.visits - a.visits || b.orders - a.orders);

  // Devices aggregation
  const deviceStats: Record<WebDeviceType, { visits: number; orders: number }> = {
    mobile: { visits: 0, orders: 0 },
    desktop: { visits: 0, orders: 0 },
    tablet: { visits: 0, orders: 0 },
  };
  for (const v of visits) deviceStats[v.device].visits += 1;
  for (const o of orderOrigins) deviceStats[o.device].orders += 1;
  const deviceLabels: Record<WebDeviceType, string> = {
    mobile: "Mobile",
    desktop: "Desktop",
    tablet: "Tablet",
  };
  const devices: WebAnalyticsDeviceRow[] = (["mobile", "desktop", "tablet"] as const).map(
    (device) => ({
      device,
      label: deviceLabels[device],
      visits: deviceStats[device].visits,
      orders: deviceStats[device].orders,
      share: totalVisits > 0 ? Math.round((deviceStats[device].visits / totalVisits) * 100) : 0,
    }),
  );
  const mobileShare =
    totalVisits > 0 ? Math.round((deviceStats.mobile.visits / totalVisits) * 100) : 0;

  // Browsers aggregation
  const browserMap = new Map<string, number>();
  for (const v of visits) {
    browserMap.set(v.browser, (browserMap.get(v.browser) ?? 0) + 1);
  }
  const browsers: WebAnalyticsBrowserRow[] = Array.from(browserMap.entries())
    .map(([browser, count]) => ({
      browser,
      visits: count,
      share: totalVisits > 0 ? Math.round((count / totalVisits) * 100) : 0,
    }))
    .sort((a, b) => b.visits - a.visits)
    .slice(0, 6);

  // Trend series
  const trend: WebAnalyticsTrendPoint[] = [];
  if (period === "today") {
    const dayStart = startOfDay(now);
    const buckets: WebAnalyticsTrendPoint[] = Array.from({ length: 24 }, (_, h) => ({
      label: formatHourShort(h),
      visits: 0,
      orders: 0,
      revenue: 0,
    }));
    for (const v of visits) {
      const t = Date.parse(v.at);
      if (Number.isFinite(t) && t >= dayStart) {
        const h = new Date(t).getHours();
        if (buckets[h]) buckets[h]!.visits += 1;
      }
    }
    for (const o of orderOrigins) {
      const t = Date.parse(o.at);
      if (Number.isFinite(t) && t >= dayStart) {
        const h = new Date(t).getHours();
        if (buckets[h]) {
          buckets[h]!.orders += 1;
          buckets[h]!.revenue += o.total;
        }
      }
    }
    trend.push(...buckets);
  } else {
    const dayCount = period === "7d" ? 7 : period === "30d" ? 30 : 14;
    const todayStart = startOfDay(now);
    const dayKeys: number[] = [];
    const bucketMap = new Map<number, WebAnalyticsTrendPoint>();
    for (let i = dayCount - 1; i >= 0; i--) {
      const d = new Date(todayStart);
      d.setDate(d.getDate() - i);
      const key = d.getTime();
      dayKeys.push(key);
      bucketMap.set(key, {
        label: formatDayShort(key),
        visits: 0,
        orders: 0,
        revenue: 0,
      });
    }
    for (const v of visits) {
      const t = Date.parse(v.at);
      if (!Number.isFinite(t)) continue;
      const bucket = bucketMap.get(startOfDay(t));
      if (bucket) bucket.visits += 1;
    }
    for (const o of orderOrigins) {
      const t = Date.parse(o.at);
      if (!Number.isFinite(t)) continue;
      const bucket = bucketMap.get(startOfDay(t));
      if (bucket) {
        bucket.orders += 1;
        bucket.revenue += o.total;
      }
    }
    for (const key of dayKeys) {
      trend.push(bucketMap.get(key)!);
    }
  }

  const recentOrders = [...orderOrigins]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 30);
  const recentVisits = [...visits].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 30);

  return {
    period,
    totalVisits,
    uniqueVisitors,
    onlineOrders,
    onlineRevenue,
    conversionRate,
    mobileShare,
    returningVisitorRate,
    topOrderLocation,
    trend,
    locations,
    sources,
    devices,
    browsers,
    recentOrders,
    recentVisits,
  };
}

// ---------------------------------------------------------------------------
// POS Operations: Automated Capped Reward Pricing, Roles, Overrides & Promos
// ---------------------------------------------------------------------------

export type PosStaffRole = "owner" | "cashier";

export const POS_RESTRICTED_ACTIONS = [
  "void_order",
  "refund_order",
  "manual_discount",
  "open_cash_drawer",
  "switch_to_owner",
] as const;
export type PosRestrictedAction = (typeof POS_RESTRICTED_ACTIONS)[number];

export const POS_OVERRIDE_REASONS = [
  "Wrong milk / drink remake",
  "Customer changed mind",
  "Cash drop / change needed",
  "Promo / loyalty adjustment",
  "Duplicate ring-up",
] as const;

export interface PosAuditLogEntry {
  id: string;
  at: string;
  action: PosRestrictedAction;
  actionLabel: string;
  cashierOnDuty: string;
  approvingManager: string;
  reason: string;
  orderId?: string | undefined;
  orderNumber?: number | undefined;
  amount?: number | undefined;
}

export interface PublicManagerPin {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt?: string | undefined;
}

export interface PresetPromo {
  id: string;
  label: string;
  description: string;
  type: "percent" | "fixed";
  value: number;
}

export const DEFAULT_PRESET_PROMOS: PresetPromo[] = [
  {
    id: "pwd-senior-20",
    label: "20% Senior / PWD",
    description: "Statutory 20% discount",
    type: "percent",
    value: 20,
  },
  {
    id: "bundle-20",
    label: "₱20 Coffee + Pastry",
    description: "Fixed ₱20 bundle savings",
    type: "fixed",
    value: 20,
  },
  {
    id: "student-10",
    label: "10% Student",
    description: "10% off with valid ID",
    type: "percent",
    value: 10,
  },
];

export interface CounterTicketPricingInput {
  lines: Pick<SaleLine, "qty" | "price">[];
  loyalty: LoyaltySettings;
  customer?: Pick<LoyaltyCustomer, "stamps" | "points"> | null | undefined;
  redeemReward?: boolean | undefined;
  promo?: PresetPromo | null | undefined;
  /** Pre-evaluated custom coupon promotion discount (takes precedence over preset promo when > 0). */
  promoDiscountOverride?: number | undefined;
  manualDiscount?: number | undefined;
}

export interface CounterTicketPricingResult {
  subtotal: number;
  promoDiscount: number;
  manualDiscount: number;
  rewardEligible: boolean;
  rewardCap: number;
  rewardDiscount: number;
  netTotal: number;
  earnedPoints: number;
  earnedStamps: number;
  stampsToDeduct: number;
  pointsToDeduct: number;
}

function roundPeso(value: number): number {
  return Math.round(Math.max(0, value) * 100) / 100;
}

export function resolveRewardCap(loyalty: LoyaltySettings): number {
  const cap = loyalty.maxRewardValue;
  if (typeof cap === "number" && Number.isFinite(cap) && cap > 0) {
    return roundPeso(cap);
  }
  return DEFAULT_MAX_REWARD_VALUE;
}

/**
 * Authoritative counter ticket calculation shared by POS UI and server:
 * - Applies optional coupon/preset promo and Manager-approved manual discount.
 * - Applies capped loyalty reward credit (e.g. up to ₱95 on a ₱135 drink -> ₱40 balance).
 * - Prevents partial-balance redemption (must meet full stamp/point threshold) and limits to 1 reward per ticket.
 * - Calculates earned points/stamps strictly on net cash paid after discounts & reward deduction (no double-dipping).
 */
export function computeCounterTicketPricing(
  input: CounterTicketPricingInput,
): CounterTicketPricingResult {
  const subtotal = roundPeso(
    input.lines.reduce((sum, l) => sum + Math.max(0, l.qty) * Math.max(0, l.price), 0),
  );
  const totalQty = input.lines.reduce((sum, l) => sum + Math.max(0, l.qty), 0);

  let promoDiscount = 0;
  if (
    typeof input.promoDiscountOverride === "number" &&
    Number.isFinite(input.promoDiscountOverride) &&
    input.promoDiscountOverride > 0 &&
    subtotal > 0
  ) {
    promoDiscount = roundPeso(Math.min(subtotal, input.promoDiscountOverride));
  } else if (input.promo && subtotal > 0) {
    promoDiscount =
      input.promo.type === "percent"
        ? roundPeso(subtotal * (Math.min(100, Math.max(0, input.promo.value)) / 100))
        : roundPeso(Math.min(subtotal, Math.max(0, input.promo.value)));
  }

  const afterPromo = Math.max(0, roundPeso(subtotal - promoDiscount));
  const rawManual =
    typeof input.manualDiscount === "number" && Number.isFinite(input.manualDiscount)
      ? Math.max(0, input.manualDiscount)
      : 0;
  const manualDiscount = roundPeso(Math.min(afterPromo, rawManual));
  const afterDiscounts = Math.max(0, roundPeso(afterPromo - manualDiscount));

  const rewardCap = resolveRewardCap(input.loyalty);
  const availableRewards =
    input.loyalty.enabled && input.customer ? rewardsAvailable(input.customer, input.loyalty) : 0;
  const rewardEligible = availableRewards > 0 && afterDiscounts > 0;

  let rewardDiscount = 0;
  let stampsToDeduct = 0;
  let pointsToDeduct = 0;
  if (input.redeemReward && rewardEligible) {
    // Capped reward credit: never exceeds either the configured cap (e.g. ₱95) or the remaining ticket balance.
    rewardDiscount = roundPeso(Math.min(afterDiscounts, rewardCap));
    if (input.loyalty.mode === "stamps") {
      stampsToDeduct = input.loyalty.stampsNeeded;
    } else {
      pointsToDeduct = input.loyalty.pointsToRedeem;
    }
  }

  const netTotal = Math.max(0, roundPeso(afterDiscounts - rewardDiscount));

  // No double-dipping: points earned are strictly derived from net cash paid (after reward & discounts).
  const earnedPoints =
    input.loyalty.enabled && netTotal > 0
      ? calcPointsEarned(netTotal, input.loyalty.pointsPerPeso)
      : 0;

  // Stamps earned also respect no-double-dipping: zero stamps when netTotal is ₱0, and exclude 1 redeemed unit.
  let earnedStamps = 0;
  if (input.loyalty.enabled && netTotal > 0 && totalQty > 0) {
    if (rewardDiscount > 0) {
      if (input.loyalty.stampRule === "per_order") {
        // Only award a visit stamp if customer paid for additional items beyond the single redeemed drink.
        earnedStamps = totalQty > 1 ? 1 : 0;
      } else {
        // Exclude the 1 redeemed item unit from stamp count.
        earnedStamps = Math.max(0, totalQty - 1);
      }
    } else {
      earnedStamps = calcStampsEarned(input.lines, input.loyalty.stampRule);
    }
  }

  return {
    subtotal,
    promoDiscount,
    manualDiscount,
    rewardEligible,
    rewardCap,
    rewardDiscount,
    netTotal,
    earnedPoints,
    earnedStamps,
    stampsToDeduct,
    pointsToDeduct,
  };
}

export interface StoredSaleOpsMeta {
  subtotal?: number | undefined;
  rewardDiscount?: number | undefined;
  rewardLabel?: string | undefined;
  rewardCustomerKey?: string | undefined;
  rewardPointsDeducted?: number | undefined;
  rewardStampsDeducted?: number | undefined;
  rewardEarnedPoints?: number | undefined;
  rewardEarnedStamps?: number | undefined;
  rewardReversed?: boolean | undefined;
  promoLabel?: string | undefined;
  promoCode?: string | undefined;
  promoDiscount?: number | undefined;
  manualDiscount?: number | undefined;
  manualDiscountReason?: string | undefined;
  clientOrderId?: string | undefined;
  syncedOffline?: boolean | undefined;
}
