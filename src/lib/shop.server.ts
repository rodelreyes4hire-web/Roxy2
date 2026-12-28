import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

import { deleteHeroBannerStorageUrls, uploadHeroBannerImage } from "./banner-storage.server";
import {
  mockAdjustLoyalty,
  mockClearExamples,
  mockClearOrders,
  mockClearWebAnalytics,
  mockCreateSale,
  mockDeleteIngredient,
  mockDeleteLoyaltyCustomer,
  mockDeleteMenuItem,
  mockDeleteOrder,
  mockGenerateClaimCode,
  mockImportSalesRecords,
  mockLookupLoyalty,
  mockModerateReviewRewardClaim,
  mockNotifyOrderGcashPayment,
  mockPlaceOrder,
  mockReadCafe,
  mockReadGuestPreviousOrders,
  mockReadOrder,
  mockReadShop,
  mockReadWebAnalytics,
  mockRecordOrderOrigin,
  mockRecordWebVisit,
  mockResetExamples,
  mockResetLoyaltyPin,
  mockRestoreCafeBackup,
  mockSaveIngredient,
  mockSaveMenuItem,
  mockSetLoyaltyPin,
  mockSetOrderStatus,
  mockSubmitReviewRewardClaim,
  mockSyncHistoricalLoyaltyMembers,
  mockUpdateLoyaltyMember,
  mockUpdateOrderDelivery,
  mockUpdateSettings,
  mockVerifyOrderGcashPayment,
  type SubmitReviewClaimInput,
} from "./cafe-mock.server";
import {
  parseStoredDeliveryOrders,
  resolveDeliverySettings,
  resolveOrderDeliveryFee,
  serializeStoredDeliveryOrders,
  type DeliveryDispatchStatus,
  type DeliveryOrderRequestInput,
  type DeliverySettings,
  type LalamoveVehicleType,
  type OrderDeliveryInfo,
} from "./delivery";
import {
  createLalamoveOrder,
  getLalamoveConfigStatus,
  getLalamoveOrderStatus,
  requestLalamoveQuotation,
} from "./lalamove.server";
import {
  buildHistoricalRewardCustomers,
  needsHistoricalRewardSync,
  type ImportedSaleRecord,
} from "./historical-sales";
import {
  DEFAULT_FEATURED_BANNER,
  DEFAULT_GCASH_NUMBER,
  DEFAULT_HOME_CONTENT,
  DEFAULT_LOYALTY_SETTINGS,
  DEFAULT_PRESET_PROMOS,
  DEFAULT_REVIEW_REWARDS_SETTINGS,
  MAX_STORED_ORDER_ORIGINS,
  MAX_STORED_VISITS,
  SYSTEM_ADMIN_AUTH_ITEM_ID,
  SYSTEM_DELIVERY_ITEM_ID,
  SYSTEM_LOYALTY_ITEM_ID,
  SYSTEM_PAYMENT_NOTICES_ITEM_ID,
  SYSTEM_POS_OPS_ITEM_ID,
  SYSTEM_SETTINGS_ITEM_ID,
  SYSTEM_WEB_ANALYTICS_ITEM_ID,
  buildPreviousOrderSummary,
  calcPointsEarned,
  calcReviewRewardPoints,
  calcStampsEarned,
  checkReviewClaimEligibility,
  computeCounterTicketPricing,
  emptyStoredWebAnalytics,
  evaluateCouponPromotion,
  isBuiltInCategory,
  isExcludedStatus,
  isSystemMenuItemId,
  isUnlinkedMemberKey,
  isValidPin,
  makeUnlinkedMemberKey,
  normalizeLoyaltyKey,
  normalizePhilippineMobile,
  normalizePhoneDigits,
  normalizePromoCode,
  parseExtendedCafeSettings,
  toDbCategory,
  parseStoredLoyaltyData,
  parseStoredPaymentNotices,
  parseStoredWebAnalytics,
  resolveItemCategories,
  resolveItemDescription,
  resolveOrderLineUnitPrice,
  resolvePaymentMethods,
  resolveReviewRewardsSettings,
  rewardsAvailable,
  sanitizeHttpUrl,
  serializeExtendedCafeSettings,
  serializeStoredLoyaltyData,
  serializeStoredPaymentNotices,
  serializeStoredWebAnalytics,
  toPublicCustomerReviews,
  validatePhilippineMobile,
  type CafeSettings,
  type CafeSnapshot,
  type ExtendedCafeSettings,
  type FeaturedBanner,
  type GcashPaymentNotice,
  type HomeContentSettings,
  type Ingredient,
  type IngredientYield,
  type Promotion,
  type LoyaltyCustomer,
  type OrderOriginEvent,
  type PosAuditLogEntry,
  type PosRestrictedAction,
  type PublicManagerPin,
  type ReviewRewardClaim,
  type ReviewRewardsSettings,
  type StoredSaleOpsMeta,
  type StoredWebAnalytics,
  type WebVisitEvent,
  type LoyaltySettings,
  type MenuItem,
  type OrderInput,
  type OrderStatus,
  type Payment,
  type PaymentMethodConfig,
  type PlacedOrder,
  type PlacedOrderLine,
  type PreviousOrder,
  type Sale,
  type Shop,
  type StoredLoyaltyData,
  type StoredPinRecord,
} from "./shop";
import {
  appendPosAuditLog,
  buildAuditActionLabel,
  createManagerPinRecord,
  getInMemoryPosOpsStore,
  hydrateInMemoryPosOpsStore,
  parseStoredPosOpsData,
  serializeStoredPosOpsData,
  toPublicManagerPin,
  verifyManagerPinAgainstStore,
  type StoredPosOpsData,
} from "./pos-security.server";

type Line = {
  itemId: string;
  name: string;
  qty: number;
  price: number;
  size?: string | undefined;
  addons?: string[] | undefined;
};

const CLAIM_CODE_TTL_MS = 10 * 60_000;

function hashPin(pin: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${pin.trim()}`).digest("hex");
}

function safeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function verifyPinMatch(record: StoredPinRecord, candidate: string): boolean {
  if (!isValidPin(candidate)) return false;
  const hashed = hashPin(candidate, record.salt);
  return safeHexEqual(record.hash, hashed);
}

function activeClaimCode(record: StoredPinRecord | undefined, now = Date.now()): string | null {
  if (!record?.claimCode || !record.claimCodeExpiresAt) return null;
  if (Date.parse(record.claimCodeExpiresAt) <= now) return null;
  return record.claimCode;
}

function toPublicCustomer(store: StoredLoyaltyData, c: LoyaltyCustomer): LoyaltyCustomer {
  const rec = store.pinRecords[c.phone];
  const liveCode = activeClaimCode(rec);
  return {
    phone: c.phone,
    name: c.name,
    stamps: c.stamps,
    points: c.points,
    lifetimeVisits: c.lifetimeVisits,
    rewardsEarned: c.rewardsEarned,
    rewardsRedeemed: c.rewardsRedeemed,
    updatedAt: c.updatedAt,
    hasPin: Boolean(rec?.hash),
    hasActiveClaimCode: Boolean(liveCode),
    claimCodeExpiresAt: liveCode ? rec?.claimCodeExpiresAt : undefined,
  };
}

function uniqueStoreUnlinkedKey(
  customers: LoyaltyCustomer[],
  name: string,
  excludeKey?: string,
): string {
  const base = makeUnlinkedMemberKey(name);
  const taken = new Set(
    customers
      .filter((c) => !excludeKey || normalizeLoyaltyKey(c.phone) !== excludeKey)
      .map((c) => normalizeLoyaltyKey(c.phone)),
  );
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

function upsertStoreCustomer(
  store: StoredLoyaltyData,
  rawPhone: string,
  name?: string,
  allowUnlinked = false,
): LoyaltyCustomer | null {
  const trimmedPhone = rawPhone.trim();
  const cleanName = name?.trim() ?? "";

  if (allowUnlinked && (!trimmedPhone || isUnlinkedMemberKey(trimmedPhone))) {
    if (isUnlinkedMemberKey(trimmedPhone)) {
      const key = normalizeLoyaltyKey(trimmedPhone);
      const existing = store.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
      if (existing) {
        if (cleanName) existing.name = cleanName;
        return existing;
      }
      if (!cleanName) return null;
      const created: LoyaltyCustomer = {
        phone: key,
        name: cleanName,
        stamps: 0,
        points: 0,
        lifetimeVisits: 0,
        rewardsEarned: 0,
        rewardsRedeemed: 0,
        updatedAt: new Date().toISOString(),
      };
      store.customers.push(created);
      return created;
    }
    if (!cleanName) return null;
    const lowerName = cleanName.toLowerCase();
    const existingByName = store.customers.find(
      (c) => isUnlinkedMemberKey(c.phone) && c.name.trim().toLowerCase() === lowerName,
    );
    if (existingByName) return existingByName;
    const key = uniqueStoreUnlinkedKey(store.customers, cleanName);
    const created: LoyaltyCustomer = {
      phone: key,
      name: cleanName,
      stamps: 0,
      points: 0,
      lifetimeVisits: 0,
      rewardsEarned: 0,
      rewardsRedeemed: 0,
      updatedAt: new Date().toISOString(),
    };
    store.customers.push(created);
    return created;
  }

  const phone = normalizePhoneDigits(rawPhone);
  if (phone.length < 7) return null;
  let customer = store.customers.find((c) => normalizePhoneDigits(c.phone) === phone);
  if (!customer) {
    customer = {
      phone,
      name: cleanName || "Customer",
      stamps: 0,
      points: 0,
      lifetimeVisits: 0,
      rewardsEarned: 0,
      rewardsRedeemed: 0,
      updatedAt: new Date().toISOString(),
    };
    store.customers.push(customer);
  } else {
    // Normalize any legacy stored format to standard 09XXXXXXXXX so duplicates cannot form.
    if (customer.phone !== phone) {
      if (store.pinRecords[customer.phone] && !store.pinRecords[phone]) {
        store.pinRecords[phone] = store.pinRecords[customer.phone]!;
        delete store.pinRecords[customer.phone];
      }
      customer.phone = phone;
    }
    if (cleanName && (!customer.name || customer.name === "Customer")) {
      customer.name = cleanName;
    }
  }
  return customer;
}

function redeemInStore(
  store: StoredLoyaltyData,
  loyalty: LoyaltySettings,
  rawPhone: string,
  verificationCode?: string,
): { ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string } {
  if (!loyalty.enabled) {
    return { ok: false, reason: "Loyalty rewards are currently turned off." };
  }
  const key = normalizeLoyaltyKey(rawPhone);
  const customer = store.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
  if (!customer) return { ok: false, reason: "Customer not found." };
  if (rewardsAvailable(customer, loyalty) <= 0) {
    return { ok: false, reason: "Not enough stamps or points for a free reward yet." };
  }
  const requireCheck = loyalty.requireVerification !== false;
  const rec = store.pinRecords[key];
  if (requireCheck && rec?.hash) {
    const cleanCode = (verificationCode ?? "").trim();
    if (!isValidPin(cleanCode)) {
      return {
        ok: false,
        reason: "Enter the customer's 4-digit PIN or one-time claim code to redeem.",
      };
    }
    const liveClaim = activeClaimCode(rec);
    const matchesClaim = liveClaim !== null && cleanCode === liveClaim;
    const matchesPin = verifyPinMatch(rec, cleanCode);
    if (!matchesClaim && !matchesPin) {
      return { ok: false, reason: "Incorrect PIN or expired claim code." };
    }
    if (matchesClaim) {
      delete rec.claimCode;
      delete rec.claimCodeExpiresAt;
    }
  }
  if (loyalty.mode === "stamps") {
    customer.stamps = Math.max(0, customer.stamps - loyalty.stampsNeeded);
  } else {
    customer.points = Math.max(0, customer.points - loyalty.pointsToRedeem);
  }
  customer.rewardsRedeemed += 1;
  customer.updatedAt = new Date().toISOString();
  return { ok: true, customer: toPublicCustomer(store, customer) };
}

function getSupabaseServerUrl(): string | null {
  const val =
    process.env["SUPABASE_URL"]?.trim() ||
    process.env["VITE_SUPABASE_URL"]?.trim() ||
    process.env["NEXT_PUBLIC_SUPABASE_URL"]?.trim();
  return val ? val : null;
}

function getSupabaseServerSecretKey(): string | null {
  const val =
    process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim() || process.env["SUPABASE_SECRET_KEY"]?.trim();
  return val ? val : null;
}

export function hasSupabaseAdminEnv(): boolean {
  return Boolean(getSupabaseServerUrl() && getSupabaseServerSecretKey());
}

export function isMissingSchemaError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const record = err as { code?: unknown; message?: unknown; details?: unknown };
  const code = typeof record.code === "string" ? record.code.toUpperCase() : "";
  if (code === "42P01" || code === "PGRST205") return true;
  const msg =
    `${typeof record.message === "string" ? record.message : ""} ${typeof record.details === "string" ? record.details : ""}`.toLowerCase();
  return (
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    (msg.includes("relation") && msg.includes("cafe_settings"))
  );
}

export async function checkDatabaseHealth(): Promise<{
  connected: boolean;
  tablesMissing: boolean;
}> {
  if (!hasSupabaseAdminEnv()) {
    return { connected: false, tablesMissing: false };
  }
  try {
    const db = await admin();
    const { error } = await db.from("cafe_settings").select("id").limit(1);
    if (error) {
      return {
        connected: false,
        tablesMissing: isMissingSchemaError(error),
      };
    }
    return { connected: true, tablesMissing: false };
  } catch (err) {
    return {
      connected: false,
      tablesMissing: isMissingSchemaError(err),
    };
  }
}

let fallbackSupabaseAdmin: { url: string; key: string; client: SupabaseClient<Database> } | null =
  null;

function createFallbackAdminClient(url: string, key: string): SupabaseClient<Database> {
  if (
    fallbackSupabaseAdmin &&
    fallbackSupabaseAdmin.url === url &&
    fallbackSupabaseAdmin.key === key
  ) {
    return fallbackSupabaseAdmin.client;
  }
  const isNewKey = key.startsWith("sb_publishable_") || key.startsWith("sb_secret_");
  const client = createClient<Database>(url, key, {
    global: {
      fetch: (input, init) => {
        const headers = new Headers(
          typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
        );
        if (init?.headers) {
          new Headers(init.headers).forEach((value, k) => headers.set(k, value));
        }
        if (isNewKey && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  fallbackSupabaseAdmin = { url, key, client };
  return client;
}

async function admin() {
  if (process.env["SUPABASE_URL"]?.trim() && process.env["SUPABASE_SERVICE_ROLE_KEY"]?.trim()) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return supabaseAdmin;
  }
  const url = getSupabaseServerUrl();
  const key = getSupabaseServerSecretKey();
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
  }
  return createFallbackAdminClient(url, key);
}

export async function getSupabaseAdminClient(): Promise<SupabaseClient<Database> | null> {
  if (!hasSupabaseAdminEnv()) return null;
  return admin();
}

async function readLoyaltyStore(db: SupabaseClient<Database>): Promise<StoredLoyaltyData> {
  const { data, error } = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_LOYALTY_ITEM_ID)
    .maybeSingle();
  if (error) throw error;
  return parseStoredLoyaltyData(data?.image);
}

async function writeLoyaltyStore(
  db: SupabaseClient<Database>,
  store: StoredLoyaltyData,
): Promise<void> {
  const { error } = await db.from("menu_items").upsert(
    {
      id: SYSTEM_LOYALTY_ITEM_ID,
      name: SYSTEM_LOYALTY_ITEM_ID,
      category: "Coffee",
      price: 0,
      image: serializeStoredLoyaltyData(store),
      online: false,
      sort: -9998,
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

async function readEffectiveLoyaltySettings(
  db: SupabaseClient<Database>,
): Promise<LoyaltySettings> {
  const { data, error } = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_SETTINGS_ITEM_ID)
    .maybeSingle();
  if (error) throw error;
  return parseExtendedCafeSettings(data?.image).loyalty ?? { ...DEFAULT_LOYALTY_SETTINGS };
}

async function readPaymentNotices(
  db: SupabaseClient<Database>,
): Promise<Record<string, GcashPaymentNotice>> {
  const { data, error } = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_PAYMENT_NOTICES_ITEM_ID)
    .maybeSingle();
  if (error) throw error;
  return parseStoredPaymentNotices(data?.image);
}

async function writePaymentNotices(
  db: SupabaseClient<Database>,
  notices: Record<string, GcashPaymentNotice>,
): Promise<void> {
  const { error } = await db.from("menu_items").upsert(
    {
      id: SYSTEM_PAYMENT_NOTICES_ITEM_ID,
      name: SYSTEM_PAYMENT_NOTICES_ITEM_ID,
      category: "Coffee",
      price: 0,
      image: serializeStoredPaymentNotices(notices),
      online: false,
      sort: -9997,
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

async function readDeliveryOrders(
  db: SupabaseClient<Database>,
): Promise<Record<string, OrderDeliveryInfo>> {
  const { data, error } = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_DELIVERY_ITEM_ID)
    .maybeSingle();
  if (error) throw error;
  return parseStoredDeliveryOrders(data?.image);
}

async function writeDeliveryOrders(
  db: SupabaseClient<Database>,
  records: Record<string, OrderDeliveryInfo>,
): Promise<void> {
  const { error } = await db.from("menu_items").upsert(
    {
      id: SYSTEM_DELIVERY_ITEM_ID,
      name: SYSTEM_DELIVERY_ITEM_ID,
      category: "Coffee",
      price: 0,
      image: serializeStoredDeliveryOrders(records),
      online: false,
      sort: -9993,
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

async function readWebAnalyticsStore(db: SupabaseClient<Database>): Promise<StoredWebAnalytics> {
  const { data, error } = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_WEB_ANALYTICS_ITEM_ID)
    .maybeSingle();
  if (error) throw error;
  return parseStoredWebAnalytics(data?.image);
}

async function writeWebAnalyticsStore(
  db: SupabaseClient<Database>,
  store: StoredWebAnalytics,
): Promise<void> {
  const { error } = await db.from("menu_items").upsert(
    {
      id: SYSTEM_WEB_ANALYTICS_ITEM_ID,
      name: SYSTEM_WEB_ANALYTICS_ITEM_ID,
      category: "Coffee",
      price: 0,
      image: serializeStoredWebAnalytics(store),
      online: false,
      sort: -9996,
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

async function readPosOpsStore(db: SupabaseClient<Database>): Promise<StoredPosOpsData> {
  const { data, error } = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_POS_OPS_ITEM_ID)
    .maybeSingle();
  if (error) throw error;
  const parsed = parseStoredPosOpsData(data?.image);
  hydrateInMemoryPosOpsStore(parsed);
  return parsed;
}

async function writePosOpsStore(
  db: SupabaseClient<Database>,
  store: StoredPosOpsData,
): Promise<void> {
  hydrateInMemoryPosOpsStore(store);
  const { error } = await db.from("menu_items").upsert(
    {
      id: SYSTEM_POS_OPS_ITEM_ID,
      name: SYSTEM_POS_OPS_ITEM_ID,
      category: "Coffee",
      price: 0,
      image: serializeStoredPosOpsData(store),
      online: false,
      sort: -9994,
    },
    { onConflict: "id" },
  );
  if (error) throw error;
}

function applySaleOpsMeta(sale: Sale, meta?: StoredSaleOpsMeta): Sale {
  if (!meta) return sale;
  return {
    ...sale,
    ...(meta.subtotal !== undefined ? { subtotal: meta.subtotal } : {}),
    ...(meta.rewardDiscount !== undefined ? { rewardDiscount: meta.rewardDiscount } : {}),
    ...(meta.rewardLabel !== undefined ? { rewardLabel: meta.rewardLabel } : {}),
    ...(meta.rewardCustomerKey !== undefined ? { rewardCustomerKey: meta.rewardCustomerKey } : {}),
    ...(meta.rewardPointsDeducted !== undefined
      ? { rewardPointsDeducted: meta.rewardPointsDeducted }
      : {}),
    ...(meta.rewardStampsDeducted !== undefined
      ? { rewardStampsDeducted: meta.rewardStampsDeducted }
      : {}),
    ...(meta.rewardEarnedPoints !== undefined
      ? { rewardEarnedPoints: meta.rewardEarnedPoints }
      : {}),
    ...(meta.rewardEarnedStamps !== undefined
      ? { rewardEarnedStamps: meta.rewardEarnedStamps }
      : {}),
    ...(meta.rewardReversed !== undefined ? { rewardReversed: meta.rewardReversed } : {}),
    ...(meta.promoLabel !== undefined ? { promoLabel: meta.promoLabel } : {}),
    ...(meta.promoCode !== undefined ? { promoCode: meta.promoCode } : {}),
    ...(meta.promoDiscount !== undefined ? { promoDiscount: meta.promoDiscount } : {}),
    ...(meta.manualDiscount !== undefined ? { manualDiscount: meta.manualDiscount } : {}),
    ...(meta.manualDiscountReason !== undefined
      ? { manualDiscountReason: meta.manualDiscountReason }
      : {}),
    ...(meta.clientOrderId !== undefined ? { clientOrderId: meta.clientOrderId } : {}),
    ...(meta.syncedOffline !== undefined ? { syncedOffline: meta.syncedOffline } : {}),
  };
}

function buildExtendedValues(
  ext: ExtendedCafeSettings,
  legacyGcash?: { gcashNumber?: string | null; gcashName?: string | null },
) {
  return {
    logoDataUrl: ext.logoDataUrl ?? null,
    faviconDataUrl: ext.faviconDataUrl ?? null,
    logoSize: ext.logoSize ?? ("medium" as const),
    menuSize: ext.menuSize ?? ("regular" as const),
    gcashQrDataUrl: ext.gcashQrDataUrl ?? null,
    gcashPaymentUrl: ext.gcashPaymentUrl ?? null,
    loyalty: ext.loyalty ?? { ...DEFAULT_LOYALTY_SETTINGS },
    featuredBanner: ext.featuredBanner ?? { ...DEFAULT_FEATURED_BANNER },
    homeContent: ext.homeContent ?? { ...DEFAULT_HOME_CONTENT },
    paymentMethods: resolvePaymentMethods({
      paymentMethods: ext.paymentMethods,
      gcashNumber: legacyGcash?.gcashNumber,
      gcashName: legacyGcash?.gcashName,
      gcashQrDataUrl: ext.gcashQrDataUrl ?? null,
      gcashPaymentUrl: ext.gcashPaymentUrl ?? null,
    }),
    reviewRewards: resolveReviewRewardsSettings(ext.reviewRewards),
    reviewRewardClaims: ext.reviewRewardClaims ?? [],
    ingredientYields: ext.ingredientYields ?? {},
    promotions: ext.promotions ?? [],
    delivery: resolveDeliverySettings(ext.delivery),
  };
}

/** The website's menu: only what the cafe chose to show, with nothing about costs or stock amounts. */
export async function readShop(): Promise<Shop> {
  if (!hasSupabaseAdminEnv()) return mockReadShop();
  try {
    const db = await admin();
    const [settings, extendedRow, items, recipes, ingredients] = await Promise.all([
      db
        .from("cafe_settings")
        .select("cafe_name, currency, shop_open, gcash_number, gcash_name")
        .eq("id", true)
        .maybeSingle(),
      db.from("menu_items").select("image").eq("id", SYSTEM_SETTINGS_ITEM_ID).maybeSingle(),
      db
        .from("menu_items")
        .select("id, name, category, price, image")
        .eq("online", true)
        .neq("id", SYSTEM_SETTINGS_ITEM_ID)
        .neq("id", SYSTEM_LOYALTY_ITEM_ID)
        .neq("id", SYSTEM_PAYMENT_NOTICES_ITEM_ID)
        .neq("id", SYSTEM_WEB_ANALYTICS_ITEM_ID)
        .neq("id", SYSTEM_ADMIN_AUTH_ITEM_ID)
        .neq("id", SYSTEM_POS_OPS_ITEM_ID)
        .neq("id", SYSTEM_DELIVERY_ITEM_ID)
        .order("sort")
        .order("created_at"),
      db.from("recipe_lines").select("menu_item_id, ingredient_id, qty"),
      db.from("ingredients").select("id, stock"),
    ]);
    if (settings.error) throw settings.error;
    if (extendedRow.error) throw extendedRow.error;
    if (items.error) throw items.error;

    const rawExtended = parseExtendedCafeSettings(extendedRow.data?.image);
    const gcashNumber = settings.data?.gcash_number ?? DEFAULT_GCASH_NUMBER;
    const gcashName = settings.data?.gcash_name ?? null;
    const extended = buildExtendedValues(rawExtended, { gcashNumber, gcashName });
    const { reviewRewardClaims: _privateClaims, ...publicExtended } = extended;
    const itemDrinkOptions = rawExtended.itemDrinkOptions ?? {};
    const itemCategories = rawExtended.homeContent?.itemCategories ?? {};
    const stock = new Map((ingredients.data ?? []).map((i) => [i.id, Number(i.stock)]));
    return {
      cafeName: settings.data?.cafe_name ?? "Roxpresso",
      currency: settings.data?.currency ?? "₱",
      open: settings.data?.shop_open ?? true,
      gcashNumber,
      gcashName,
      ...publicExtended,
      publicReviews: toPublicCustomerReviews(rawExtended.reviewRewardClaims),
      items: (items.data ?? [])
        .filter((m) => !isSystemMenuItemId(m.id))
        .map((m) => {
          const primaryCategory = itemCategories[m.id] ?? m.category;
          const allItemCats = resolveItemCategories(
            { id: m.id, category: primaryCategory },
            rawExtended.homeContent,
          );
          const itemDescription = resolveItemDescription({ id: m.id }, rawExtended.homeContent);
          return {
            id: m.id,
            name: m.name,
            category: primaryCategory,
            categories: allItemCats,
            ...(itemDescription ? { description: itemDescription } : {}),
            price: Number(m.price),
            image: m.image,
            soldOut: (recipes.data ?? []).some(
              (r) =>
                r.menu_item_id === m.id &&
                Number(r.qty) > 0 &&
                (stock.get(r.ingredient_id) ?? 0) < Number(r.qty),
            ),
            drinkOptions: itemDrinkOptions[m.id],
          };
        }),
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return mockReadShop();
    }
    throw err;
  }
}

export type PlaceResult = { ok: true; order: PlacedOrder } | { ok: false; reason: string };

/** Records a website order at the menu's own prices and takes its ingredients off the stock. */
export async function placeOrder(input: {
  name: string;
  phone: string;
  payment: OrderInput["payment"];
  paymentMethodId?: string | undefined;
  paymentMethod?: string | undefined;
  fulfillment?: "pickup" | "delivery" | undefined;
  delivery?: DeliveryOrderRequestInput | undefined;
  lines: OrderInput["lines"];
}): Promise<PlaceResult> {
  if (input.lines.some((l) => isSystemMenuItemId(l.itemId))) {
    return {
      ok: false,
      reason: "Something in your basket is no longer on the menu. Please check it and try again.",
    };
  }
  const normalizedPhone = normalizePhilippineMobile(input.phone);
  if (!normalizedPhone) {
    return {
      ok: false,
      reason: "Enter a valid 11-digit Philippine mobile number (e.g. 09171234567).",
    };
  }
  if (!hasSupabaseAdminEnv()) return mockPlaceOrder({ ...input, phone: normalizedPhone });
  const db = await admin();
  const settings = await db
    .from("cafe_settings")
    .select("shop_open, currency")
    .eq("id", true)
    .maybeSingle();
  if (settings.error) throw settings.error;
  if (!(settings.data?.shop_open ?? true))
    return { ok: false, reason: "We're not taking online orders right now." };
  const [menu, extendedRow] = await Promise.all([
    db
      .from("menu_items")
      .select("id, name, price")
      .eq("online", true)
      .neq("id", SYSTEM_SETTINGS_ITEM_ID)
      .neq("id", SYSTEM_LOYALTY_ITEM_ID)
      .neq("id", SYSTEM_PAYMENT_NOTICES_ITEM_ID)
      .neq("id", SYSTEM_WEB_ANALYTICS_ITEM_ID)
      .neq("id", SYSTEM_ADMIN_AUTH_ITEM_ID)
      .neq("id", SYSTEM_POS_OPS_ITEM_ID)
      .neq("id", SYSTEM_DELIVERY_ITEM_ID)
      .in(
        "id",
        input.lines.map((l) => l.itemId),
      ),
    db.from("menu_items").select("image").eq("id", SYSTEM_SETTINGS_ITEM_ID).maybeSingle(),
  ]);
  if (menu.error) throw menu.error;
  const parsedExt = parseExtendedCafeSettings(extendedRow.data?.image);
  const itemDrinkOptions = parsedExt.itemDrinkOptions ?? {};
  const deliverySettings = resolveDeliverySettings(parsedExt.delivery);
  const isDelivery = input.fulfillment === "delivery";
  if (isDelivery) {
    if (!deliverySettings.enabled) {
      return { ok: false, reason: "Lalamove delivery is currently turned off." };
    }
    if (!input.delivery?.address?.trim() || input.delivery.address.trim().length < 5) {
      return { ok: false, reason: "Enter your complete delivery address for Lalamove." };
    }
    if (input.payment === "Cash" && !deliverySettings.allowCashOnDelivery) {
      return {
        ok: false,
        reason: "Delivery orders require digital payment (e.g. GCash) before rider dispatch.",
      };
    }
  }
  const lines: Line[] = [];
  for (const l of input.lines) {
    const item = menu.data.find((m) => m.id === l.itemId);
    if (!item) {
      return {
        ok: false,
        reason: "Something in your basket is no longer on the menu. Please check it and try again.",
      };
    }
    const unitPrice = resolveOrderLineUnitPrice(
      { price: Number(item.price), drinkOptions: itemDrinkOptions[item.id] },
      l.size,
      l.addons,
    );
    lines.push({
      itemId: item.id,
      name: item.name,
      qty: l.qty,
      price: unitPrice,
      ...(l.size ? { size: l.size } : {}),
      ...(l.addons && l.addons.length > 0 ? { addons: l.addons } : {}),
    });
  }
  const itemsSubtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const currency = settings.data?.currency ?? "₱";
  if (
    isDelivery &&
    deliverySettings.minimumOrderAmount > 0 &&
    itemsSubtotal < deliverySettings.minimumOrderAmount
  ) {
    return {
      ok: false,
      reason: `Minimum order for Lalamove delivery is ${currency}${deliverySettings.minimumOrderAmount}.`,
    };
  }
  let quotedFee: number | undefined;
  let quotationId: string | undefined;
  if (
    isDelivery &&
    deliverySettings.feeMode === "lalamove_api" &&
    getLalamoveConfigStatus().configured &&
    deliverySettings.pickupLat != null &&
    deliverySettings.pickupLng != null &&
    input.delivery?.lat != null &&
    input.delivery?.lng != null
  ) {
    const quoteRes = await requestLalamoveQuotation({
      vehicleType: input.delivery.vehicleType ?? deliverySettings.vehicleType,
      pickup: {
        address: deliverySettings.pickupAddress || "Cafe pickup",
        lat: deliverySettings.pickupLat,
        lng: deliverySettings.pickupLng,
      },
      dropoff: {
        address: input.delivery.address.trim(),
        lat: input.delivery.lat,
        lng: input.delivery.lng,
      },
    });
    if (quoteRes.ok) {
      quotedFee = quoteRes.quote.fee;
      quotationId = quoteRes.quote.quotationId;
    }
  }
  const feeBreakdown = isDelivery
    ? resolveOrderDeliveryFee({
        settings: deliverySettings,
        itemsSubtotal,
        quotedFee,
      })
    : { fee: 0, freeApplied: false, paidToRider: false };
  const total = itemsSubtotal + feeBreakdown.fee;
  const made = await db
    .from("orders")
    .insert({
      lines,
      total,
      payment: input.payment,
      source: "online",
      status: "new",
      customer_name: input.name,
      customer_phone: normalizedPhone,
    })
    .select("id, number, placed_at")
    .single();
  if (made.error) throw made.error;
  const used = await db.rpc("use_stock", { order_lines: lines });
  if (used.error) console.error("Could not take the order's ingredients off the stock", used.error);
  const methodId = input.paymentMethodId?.trim() || undefined;
  const methodName = input.paymentMethod?.trim() || undefined;
  let initialNotice: GcashPaymentNotice | undefined;
  if (input.payment === "GCash" && (methodId || methodName)) {
    const notices = await readPaymentNotices(db);
    initialNotice = { status: "unpaid", methodId, methodName };
    notices[made.data.id] = initialNotice;
    await writePaymentNotices(db, notices);
  }
  let deliveryInfo: OrderDeliveryInfo | undefined;
  if (isDelivery && input.delivery) {
    const nowIso = new Date().toISOString();
    deliveryInfo = {
      mode: "delivery",
      partner: "lalamove",
      address: input.delivery.address.trim(),
      landmark: input.delivery.landmark?.trim() || undefined,
      notes: input.delivery.notes?.trim() || undefined,
      lat: input.delivery.lat,
      lng: input.delivery.lng,
      feeMode: deliverySettings.feeMode,
      fee: feeBreakdown.fee,
      vehicleType: input.delivery.vehicleType ?? deliverySettings.vehicleType,
      status: "pending_booking",
      quotationId,
      updatedAt: nowIso,
    };
    const deliveryMap = await readDeliveryOrders(db);
    deliveryMap[made.data.id] = deliveryInfo;
    await writeDeliveryOrders(db, deliveryMap);
  }
  return {
    ok: true,
    order: {
      id: made.data.id,
      number: made.data.number,
      at: new Date(made.data.placed_at).toISOString(),
      total,
      payment: input.payment,
      paymentMethodId: methodId,
      paymentMethod: methodName,
      status: "new",
      phone: normalizedPhone,
      gcashPayment: initialNotice,
      delivery: deliveryInfo,
      lines,
    },
  };
}

function normalizeStoredOrderLines(raw: unknown): PlacedOrderLine[] {
  if (!Array.isArray(raw)) return [];
  const parsed: PlacedOrderLine[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const name = typeof rec["name"] === "string" ? rec["name"] : "";
    const qty = typeof rec["qty"] === "number" ? rec["qty"] : Number(rec["qty"]);
    const price = typeof rec["price"] === "number" ? rec["price"] : Number(rec["price"]);
    if (!name || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price)) continue;
    const itemId = typeof rec["itemId"] === "string" ? rec["itemId"] : undefined;
    const size =
      typeof rec["size"] === "string" && rec["size"].trim() ? rec["size"].trim() : undefined;
    const addons = Array.isArray(rec["addons"])
      ? rec["addons"].filter((a): a is string => typeof a === "string" && a.trim().length > 0)
      : undefined;
    parsed.push({
      itemId,
      name,
      qty: Math.floor(qty),
      price,
      size,
      addons: addons && addons.length > 0 ? addons : undefined,
    });
  }
  return parsed;
}

/** What a customer may see of their order: its number, what was ordered and how far along it is. */
export async function readOrder(id: string): Promise<PlacedOrder | null> {
  if (!hasSupabaseAdminEnv()) return mockReadOrder(id);
  try {
    const db = await admin();
    const [{ data, error }, loyaltyStore, paymentNotices, deliveryOrders] = await Promise.all([
      db
        .from("orders")
        .select("id, number, placed_at, total, payment, status, lines, customer_phone")
        .eq("id", id)
        .eq("source", "online")
        .maybeSingle(),
      readLoyaltyStore(db),
      readPaymentNotices(db),
      readDeliveryOrders(db),
    ]);
    if (error) throw error;
    if (!data) return null;
    const cleanPhone = data.customer_phone ? normalizePhoneDigits(data.customer_phone) : "";
    const matchedCustomer = cleanPhone
      ? (loyaltyStore.customers.find((c) => c.phone === cleanPhone) ?? null)
      : null;
    const notice = paymentNotices[data.id];
    const delivery = deliveryOrders[data.id];
    return {
      id: data.id,
      number: data.number,
      at: new Date(data.placed_at).toISOString(),
      total: Number(data.total),
      payment: data.payment,
      paymentMethodId: notice?.methodId,
      paymentMethod: notice?.methodName,
      status: data.status,
      phone: data.customer_phone ?? undefined,
      rewardAwarded: loyaltyStore.awardedOrderIds.includes(data.id),
      rewardRedeemed: loyaltyStore.redeemedOrderIds.includes(data.id),
      loyaltyCustomer: matchedCustomer ? toPublicCustomer(loyaltyStore, matchedCustomer) : null,
      gcashPayment: notice,
      delivery,
      lines: normalizeStoredOrderLines(data.lines),
    };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return mockReadOrder(id);
    }
    throw err;
  }
}

/**
 * Fetches previous online orders strictly for a caller-verified list of order IDs.
 * Never returns customer names or phone numbers, and enriches each line with live stock & prices.
 */
export async function readGuestPreviousOrders(orderIds: string[]): Promise<PreviousOrder[]> {
  if (orderIds.length === 0) return [];
  const cleanIds = [...new Set(orderIds.map((id) => id.trim().toLowerCase()))].slice(0, 15);
  if (!hasSupabaseAdminEnv()) return mockReadGuestPreviousOrders(cleanIds);
  try {
    const db = await admin();
    const [{ data, error }, shop] = await Promise.all([
      db
        .from("orders")
        .select("id, number, placed_at, lines, total, payment, status")
        .eq("source", "online")
        .in("id", cleanIds)
        .order("placed_at", { ascending: false })
        .limit(10),
      readShop(),
    ]);
    if (error) throw error;
    return (data ?? []).map((row) =>
      buildPreviousOrderSummary(
        {
          id: row.id,
          number: row.number,
          at: new Date(row.placed_at).toISOString(),
          status: row.status,
          payment: row.payment,
          total: Number(row.total),
          lines: normalizeStoredOrderLines(row.lines),
        },
        shop.items,
      ),
    );
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return mockReadGuestPreviousOrders(cleanIds);
    }
    throw err;
  }
}

export async function readCafe(): Promise<CafeSnapshot> {
  if (!hasSupabaseAdminEnv()) return mockReadCafe();
  const db = await admin();
  const [settings, ingredients, items, recipes, orders] = await Promise.all([
    db
      .from("cafe_settings")
      .select(
        "cafe_name, currency, shop_open, gcash_number, gcash_name, target_food_cost, examples",
      )
      .eq("id", true)
      .maybeSingle(),
    db
      .from("ingredients")
      .select("id, name, unit, pack_size, pack_cost, stock, low_at")
      .order("name"),
    db
      .from("menu_items")
      .select("id, name, category, price, image, online")
      .order("sort")
      .order("created_at"),
    db.from("recipe_lines").select("menu_item_id, ingredient_id, qty"),
    db
      .from("orders")
      .select(
        "id, number, placed_at, lines, total, payment, source, status, customer_name, customer_phone",
      )
      .order("placed_at", { ascending: false })
      .limit(1000),
  ]);
  for (const r of [settings, ingredients, items, recipes, orders]) if (r.error) throw r.error;

  const allItems = items.data ?? [];
  const extendedRow = allItems.find((m) => m.id === SYSTEM_SETTINGS_ITEM_ID);
  const loyaltyRow = allItems.find((m) => m.id === SYSTEM_LOYALTY_ITEM_ID);
  const paymentsRow = allItems.find((m) => m.id === SYSTEM_PAYMENT_NOTICES_ITEM_ID);
  const posOpsRow = allItems.find((m) => m.id === SYSTEM_POS_OPS_ITEM_ID);
  const deliveryRow = allItems.find((m) => m.id === SYSTEM_DELIVERY_ITEM_ID);
  const rawExtended = parseExtendedCafeSettings(extendedRow?.image);
  const gcashNumber = settings.data?.gcash_number ?? DEFAULT_GCASH_NUMBER;
  const gcashName = settings.data?.gcash_name ?? null;
  const extended = buildExtendedValues(rawExtended, { gcashNumber, gcashName });
  const itemDrinkOptions = rawExtended.itemDrinkOptions ?? {};
  const itemCategories = rawExtended.homeContent?.itemCategories ?? {};
  const loyaltyStore = parseStoredLoyaltyData(loyaltyRow?.image);
  const paymentNotices = parseStoredPaymentNotices(paymentsRow?.image);
  const posOpsStore = parseStoredPosOpsData(posOpsRow?.image);
  const deliveryOrders = parseStoredDeliveryOrders(deliveryRow?.image);
  const awardedSet = new Set(loyaltyStore.awardedOrderIds);
  const redeemedSet = new Set(loyaltyStore.redeemedOrderIds);

  return {
    settings: {
      cafeName: settings.data?.cafe_name ?? "Roxpresso",
      currency: settings.data?.currency ?? "₱",
      shopOpen: settings.data?.shop_open ?? true,
      gcashNumber,
      gcashName,
      targetFoodCost: Number(settings.data?.target_food_cost ?? 0.3),
      examples: settings.data?.examples ?? true,
      ...extended,
    },
    ingredients: (ingredients.data ?? []).map((i) => ({
      id: i.id,
      name: i.name,
      unit: i.unit as Ingredient["unit"],
      packSize: Number(i.pack_size),
      packCost: Number(i.pack_cost),
      stock: Number(i.stock),
      lowAt: Number(i.low_at),
    })),
    items: allItems
      .filter((m) => !isSystemMenuItemId(m.id))
      .map((m) => {
        const primaryCategory = (itemCategories[m.id] ?? m.category) as MenuItem["category"];
        const allItemCats = resolveItemCategories(
          { id: m.id, category: primaryCategory },
          rawExtended.homeContent,
        );
        const itemDescription = resolveItemDescription({ id: m.id }, rawExtended.homeContent);
        return {
          id: m.id,
          name: m.name,
          category: primaryCategory,
          categories: allItemCats,
          ...(itemDescription ? { description: itemDescription } : {}),
          price: Number(m.price),
          image: m.image ?? undefined,
          online: m.online,
          drinkOptions: itemDrinkOptions[m.id],
          recipe: (recipes.data ?? [])
            .filter((r) => r.menu_item_id === m.id)
            .map((r) => ({ ingredientId: r.ingredient_id, qty: Number(r.qty) })),
        };
      }),
    sales: (orders.data ?? []).map((row) => {
      const notice = paymentNotices[row.id];
      const baseSale: Sale = {
        id: row.id,
        number: row.number,
        at: new Date(row.placed_at).toISOString(),
        lines: row.lines as unknown as Sale["lines"],
        total: Number(row.total),
        payment: row.payment as Payment,
        paymentMethodId: notice?.methodId,
        paymentMethod: notice?.methodName,
        source: row.source as "counter" | "online",
        status: row.status as OrderStatus,
        customer: row.customer_name ?? undefined,
        phone: row.customer_phone ?? undefined,
        rewardAwarded: awardedSet.has(row.id) || undefined,
        rewardRedeemed: redeemedSet.has(row.id) || undefined,
        gcashPayment: notice,
        delivery: deliveryOrders[row.id],
      };
      return applySaleOpsMeta(baseSale, posOpsStore.saleMetaByOrderId[row.id]);
    }),
    customers: loyaltyStore.customers
      .map((c) => toPublicCustomer(loyaltyStore, c))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
  };
}

export async function createCounterSale(input: {
  lines: {
    itemId: string;
    qty: number;
    size?: string | undefined;
    addons?: string[] | undefined;
  }[];
  payment: Payment;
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
  clientOrderId?: string | undefined;
  syncedOffline?: boolean | undefined;
  at?: string | undefined;
}): Promise<Sale> {
  if (input.lines.some((l) => isSystemMenuItemId(l.itemId))) {
    throw new Error("A menu item on this order no longer exists");
  }
  if (!hasSupabaseAdminEnv()) return mockCreateSale(input);
  const db = await admin();
  const cleanClientOrderId = input.clientOrderId?.trim() || undefined;
  const posOpsStore = await readPosOpsStore(db);

  // Idempotency guard for offline-queued order syncs: never create duplicates or double-deduct stock.
  if (cleanClientOrderId) {
    const existingOrderId = posOpsStore.orderIdByClientId[cleanClientOrderId];
    if (existingOrderId) {
      const { data: existingRow } = await db
        .from("orders")
        .select(
          "id, number, placed_at, lines, total, payment, source, status, customer_name, customer_phone",
        )
        .eq("id", existingOrderId)
        .maybeSingle();
      if (existingRow) {
        const existingSale: Sale = {
          id: existingRow.id,
          number: existingRow.number,
          at: new Date(existingRow.placed_at).toISOString(),
          lines: existingRow.lines as unknown as Sale["lines"],
          total: Number(existingRow.total),
          payment: existingRow.payment as Payment,
          source: existingRow.source as "counter" | "online",
          status: existingRow.status as OrderStatus,
          customer: existingRow.customer_name ?? undefined,
          phone: existingRow.customer_phone ?? undefined,
        };
        return applySaleOpsMeta(existingSale, posOpsStore.saleMetaByOrderId[existingRow.id]);
      }
    }
  }

  const rawLoyaltyInput = input.phone?.trim() ?? "";
  const loyaltyKey = rawLoyaltyInput ? normalizeLoyaltyKey(rawLoyaltyInput) : "";
  const hasUnlinkedKey = Boolean(loyaltyKey && isUnlinkedMemberKey(loyaltyKey));
  const cleanPhone =
    !hasUnlinkedKey && rawLoyaltyInput ? normalizePhoneDigits(rawLoyaltyInput) : "";
  const hasCustomerKey = hasUnlinkedKey || cleanPhone.length >= 7;

  const [menu, extendedRow, loyaltyStore, loyaltySettings] = await Promise.all([
    db
      .from("menu_items")
      .select("id, name, price, category")
      .neq("id", SYSTEM_SETTINGS_ITEM_ID)
      .neq("id", SYSTEM_LOYALTY_ITEM_ID)
      .neq("id", SYSTEM_PAYMENT_NOTICES_ITEM_ID)
      .neq("id", SYSTEM_WEB_ANALYTICS_ITEM_ID)
      .neq("id", SYSTEM_ADMIN_AUTH_ITEM_ID)
      .neq("id", SYSTEM_POS_OPS_ITEM_ID)
      .neq("id", SYSTEM_DELIVERY_ITEM_ID)
      .in(
        "id",
        input.lines.map((l) => l.itemId),
      ),
    db.from("menu_items").select("image").eq("id", SYSTEM_SETTINGS_ITEM_ID).maybeSingle(),
    hasCustomerKey ? readLoyaltyStore(db) : Promise.resolve(null),
    hasCustomerKey ? readEffectiveLoyaltySettings(db) : Promise.resolve(null),
  ]);
  if (menu.error) throw menu.error;
  const parsedExtended = parseExtendedCafeSettings(extendedRow.data?.image);
  const itemDrinkOptions = parsedExtended.itemDrinkOptions ?? {};

  const lines: Line[] = input.lines.map((l) => {
    const item = menu.data.find((m) => m.id === l.itemId);
    if (!item) throw new Error("A menu item on this order no longer exists");
    const unitPrice = resolveOrderLineUnitPrice(
      { price: Number(item.price), drinkOptions: itemDrinkOptions[item.id] },
      l.size,
      l.addons,
    );
    return {
      itemId: item.id,
      name: item.name,
      qty: l.qty,
      price: unitPrice,
      ...(l.size ? { size: l.size } : {}),
      ...(l.addons && l.addons.length > 0 ? { addons: l.addons } : {}),
    };
  });

  const effectiveLoyalty = loyaltySettings ?? { ...DEFAULT_LOYALTY_SETTINGS };
  const matchedCustomer =
    hasCustomerKey && loyaltyStore
      ? (loyaltyStore.customers.find((c) => normalizeLoyaltyKey(c.phone) === loyaltyKey) ?? null)
      : null;

  const rawCouponCode = input.promoCode?.trim() ? normalizePromoCode(input.promoCode) : "";
  let matchedCouponPromo: Promotion | null = null;
  let evaluatedCouponDiscount = 0;
  let evaluatedCouponLabel: string | undefined;

  if (rawCouponCode) {
    const storedPromos = parsedExtended.promotions ?? [];
    matchedCouponPromo =
      storedPromos.find((p) => normalizePromoCode(p.code) === rawCouponCode) ?? null;
    if (!matchedCouponPromo) {
      throw new Error(`Coupon code "${rawCouponCode}" was not found.`);
    }
    const evalMenuItems: MenuItem[] = menu.data.map((m) => ({
      id: m.id,
      name: m.name,
      category: m.category,
      price: Number(m.price),
      recipe: [],
      online: true,
    }));
    const evalResult = evaluateCouponPromotion({
      promo: matchedCouponPromo,
      lines,
      items: evalMenuItems,
      homeContent: parsedExtended.homeContent,
      customerKey: hasCustomerKey ? loyaltyKey : null,
      currency: "₱",
    });
    if (!evalResult.ok) {
      throw new Error(evalResult.reason);
    }
    if (matchedCouponPromo.stackWithLoyalty === false && input.redeemFree) {
      throw new Error("This promotion cannot be combined with a loyalty reward.");
    }
    evaluatedCouponDiscount = evalResult.discount;
    evaluatedCouponLabel = evalResult.label;
  }

  const promo =
    !matchedCouponPromo && input.promoId
      ? (DEFAULT_PRESET_PROMOS.find((p) => p.id === input.promoId) ?? null)
      : null;

  if (input.redeemFree) {
    if (!effectiveLoyalty.enabled) {
      throw new Error("Loyalty rewards are currently turned off.");
    }
    if (!hasCustomerKey || !matchedCustomer) {
      throw new Error("Select a registered rewards customer to redeem.");
    }
    if (rewardsAvailable(matchedCustomer, effectiveLoyalty) <= 0) {
      throw new Error("Not enough stamps or points for a reward yet.");
    }
  }

  const pricing = computeCounterTicketPricing({
    lines,
    loyalty: effectiveLoyalty,
    customer: matchedCustomer,
    redeemReward: Boolean(input.redeemFree),
    promo,
    promoDiscountOverride: evaluatedCouponDiscount > 0 ? evaluatedCouponDiscount : undefined,
    manualDiscount: input.manualDiscount,
  });

  let rewardRedeemed = false;
  let rewardStampsDeducted = 0;
  let rewardPointsDeducted = 0;
  let loyaltyDirty = false;

  if (input.redeemFree && hasCustomerKey && loyaltyStore && loyaltySettings) {
    if (pricing.rewardDiscount <= 0) {
      throw new Error("Cannot apply a reward to a zero-balance order.");
    }
    const redeemed = redeemInStore(
      loyaltyStore,
      loyaltySettings,
      loyaltyKey,
      input.verificationCode,
    );
    if (!redeemed.ok) {
      throw new Error(redeemed.reason);
    }
    rewardRedeemed = true;
    rewardStampsDeducted = pricing.stampsToDeduct;
    rewardPointsDeducted = pricing.pointsToDeduct;
    loyaltyDirty = true;
  }

  const parsedAt = input.at ? Date.parse(input.at) : Number.NaN;
  const isHistoricalOrSynced = Number.isFinite(parsedAt) || Boolean(input.syncedOffline);
  const insertRow: {
    lines: Line[];
    total: number;
    payment: Payment;
    source: string;
    status: string;
    customer_name?: string | null;
    customer_phone?: string | null;
    placed_at?: string;
  } = {
    lines,
    total: pricing.netTotal,
    payment: input.payment,
    source: "counter",
    status: isHistoricalOrSynced ? "done" : "new",
    customer_name: input.customer?.trim() || matchedCustomer?.name || null,
    customer_phone: cleanPhone.length >= 7 ? cleanPhone : null,
  };
  if (Number.isFinite(parsedAt)) {
    insertRow.placed_at = new Date(parsedAt).toISOString();
  }
  const { data, error } = await db
    .from("orders")
    .insert(insertRow)
    .select(
      "id, number, placed_at, lines, total, payment, source, status, customer_name, customer_phone",
    )
    .single();
  if (error) throw error;

  let rewardAwarded = false;
  let rewardEarnedStamps = 0;
  let rewardEarnedPoints = 0;
  let resolvedCustomerKey: string | undefined = matchedCustomer?.phone ?? (cleanPhone || undefined);

  if (hasCustomerKey && loyaltyStore && loyaltySettings) {
    if (rewardRedeemed) {
      loyaltyStore.redeemedOrderIds.push(data.id);
      loyaltyDirty = true;
    }
    if (loyaltySettings.enabled && (pricing.earnedStamps > 0 || pricing.earnedPoints > 0)) {
      const cust = hasUnlinkedKey
        ? matchedCustomer
        : upsertStoreCustomer(loyaltyStore, cleanPhone, input.customer);
      if (cust) {
        cust.stamps += pricing.earnedStamps;
        cust.points += pricing.earnedPoints;
        cust.lifetimeVisits += 1;
        cust.updatedAt = new Date().toISOString();
        loyaltyStore.awardedOrderIds.push(data.id);
        rewardAwarded = true;
        rewardEarnedStamps = pricing.earnedStamps;
        rewardEarnedPoints = pricing.earnedPoints;
        resolvedCustomerKey = cust.phone;
        loyaltyDirty = true;
      }
    }
    if (loyaltyDirty) {
      await writeLoyaltyStore(db, loyaltyStore);
    }
  }

  const saleMeta: StoredSaleOpsMeta = {
    subtotal: pricing.subtotal,
    ...(pricing.rewardDiscount > 0
      ? { rewardDiscount: pricing.rewardDiscount, rewardLabel: effectiveLoyalty.rewardLabel }
      : {}),
    ...(resolvedCustomerKey ? { rewardCustomerKey: resolvedCustomerKey } : {}),
    ...(rewardRedeemed ? { rewardPointsDeducted, rewardStampsDeducted } : {}),
    ...(rewardAwarded || rewardRedeemed ? { rewardEarnedPoints, rewardEarnedStamps } : {}),
    ...(pricing.promoDiscount > 0
      ? {
          promoDiscount: pricing.promoDiscount,
          promoLabel: evaluatedCouponLabel ?? promo?.label,
          ...(matchedCouponPromo ? { promoCode: matchedCouponPromo.code } : {}),
        }
      : {}),
    ...(pricing.manualDiscount > 0
      ? {
          manualDiscount: pricing.manualDiscount,
          manualDiscountReason: input.manualDiscountReason?.trim() || undefined,
        }
      : {}),
    ...(cleanClientOrderId ? { clientOrderId: cleanClientOrderId } : {}),
    ...(input.syncedOffline ? { syncedOffline: true } : {}),
  };
  const hasMeta =
    Object.keys(saleMeta).length > 1 ||
    pricing.rewardDiscount > 0 ||
    pricing.promoDiscount > 0 ||
    pricing.manualDiscount > 0 ||
    Boolean(cleanClientOrderId) ||
    rewardAwarded ||
    rewardRedeemed;
  if (hasMeta) {
    posOpsStore.saleMetaByOrderId[data.id] = saleMeta;
    if (cleanClientOrderId) {
      posOpsStore.orderIdByClientId[cleanClientOrderId] = data.id;
    }
    await writePosOpsStore(db, posOpsStore);
  }

  if (matchedCouponPromo && pricing.promoDiscount > 0) {
    const nowIso = new Date().toISOString();
    const updatedPromotions = (parsedExtended.promotions ?? []).map((p) => {
      if (p.id !== matchedCouponPromo.id) return p;
      const nextUsedByCustomer = { ...(p.usedByCustomer ?? {}) };
      if (hasCustomerKey && loyaltyKey) {
        nextUsedByCustomer[loyaltyKey] = (nextUsedByCustomer[loyaltyKey] ?? 0) + 1;
        const keys = Object.keys(nextUsedByCustomer);
        if (keys.length > 500) {
          delete nextUsedByCustomer[keys[0]];
        }
      }
      return {
        ...p,
        usedCount: (p.usedCount ?? 0) + 1,
        usedByCustomer: Object.keys(nextUsedByCustomer).length > 0 ? nextUsedByCustomer : undefined,
        updatedAt: nowIso,
      };
    });
    const nextExt: ExtendedCafeSettings = {
      ...parsedExtended,
      promotions: updatedPromotions,
    };
    const { error: promoUpdateErr } = await db.from("menu_items").upsert(
      {
        id: SYSTEM_SETTINGS_ITEM_ID,
        name: SYSTEM_SETTINGS_ITEM_ID,
        category: "Coffee",
        price: 0,
        image: serializeExtendedCafeSettings(nextExt),
        online: false,
        sort: -9999,
      },
      { onConflict: "id" },
    );
    if (promoUpdateErr) console.error("Could not update promotion usage count", promoUpdateErr);
  }

  const used = await db.rpc("use_stock", { order_lines: lines });
  if (used.error) console.error("Could not deduct stock", used.error);
  const methodId = input.paymentMethodId?.trim() || undefined;
  const methodName = input.paymentMethod?.trim() || undefined;
  if (methodName && methodName !== data.payment) {
    const notices = await readPaymentNotices(db);
    notices[data.id] = {
      status: "verified",
      verifiedAt: new Date(data.placed_at).toISOString(),
      methodId,
      methodName,
    };
    await writePaymentNotices(db, notices);
  }
  const baseSale: Sale = {
    id: data.id,
    number: data.number,
    at: new Date(data.placed_at).toISOString(),
    lines: data.lines as unknown as Sale["lines"],
    total: Number(data.total),
    payment: data.payment as Payment,
    paymentMethodId: methodId,
    paymentMethod: methodName,
    source: data.source as "counter" | "online",
    status: data.status as OrderStatus,
    customer: data.customer_name ?? undefined,
    phone: data.customer_phone ?? undefined,
    rewardAwarded: rewardAwarded || undefined,
    rewardRedeemed: rewardRedeemed || undefined,
  };
  return applySaleOpsMeta(baseSale, saleMeta);
}

export async function updateOrderStatus(input: {
  id: string;
  status: OrderStatus;
  note?: string | undefined;
}): Promise<Sale | null> {
  if (!hasSupabaseAdminEnv()) return mockSetOrderStatus(input);
  const db = await admin();
  const priorRes = await db.from("orders").select("status").eq("id", input.id).maybeSingle();
  if (priorRes.error) throw priorRes.error;
  if (!priorRes.data) return null;
  const previousStatus = priorRes.data.status;

  const { data, error } = await db
    .from("orders")
    .update({ status: input.status })
    .eq("id", input.id)
    .select(
      "id, number, placed_at, lines, total, payment, source, status, customer_name, customer_phone",
    )
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  let rewardAwarded = false;
  let rewardReversed = false;
  const posOpsStore = await readPosOpsStore(db);
  const saleMeta = posOpsStore.saleMetaByOrderId[data.id];

  // Reverse redeemed and earned points/stamps automatically when a paid/active order is voided, cancelled, or declined.
  if (
    !isExcludedStatus(previousStatus) &&
    isExcludedStatus(input.status) &&
    !saleMeta?.rewardReversed
  ) {
    const [loyaltyStore, loyaltySettings] = await Promise.all([
      readLoyaltyStore(db),
      readEffectiveLoyaltySettings(db),
    ]);
    const wasRedeemed =
      loyaltyStore.redeemedOrderIds.includes(data.id) ||
      (saleMeta?.rewardStampsDeducted ?? 0) > 0 ||
      (saleMeta?.rewardPointsDeducted ?? 0) > 0;
    const wasAwarded =
      loyaltyStore.awardedOrderIds.includes(data.id) ||
      (saleMeta?.rewardEarnedStamps ?? 0) > 0 ||
      (saleMeta?.rewardEarnedPoints ?? 0) > 0;
    const lookupKey = saleMeta?.rewardCustomerKey || data.customer_phone || "";
    if ((wasRedeemed || wasAwarded) && lookupKey) {
      const normalized = normalizeLoyaltyKey(lookupKey);
      const cust = loyaltyStore.customers.find((c) => normalizeLoyaltyKey(c.phone) === normalized);
      if (cust) {
        if (wasRedeemed) {
          const refundStamps =
            saleMeta?.rewardStampsDeducted ??
            (loyaltySettings.mode === "stamps" ? loyaltySettings.stampsNeeded : 0);
          const refundPoints =
            saleMeta?.rewardPointsDeducted ??
            (loyaltySettings.mode === "points" ? loyaltySettings.pointsToRedeem : 0);
          cust.stamps += refundStamps;
          cust.points += refundPoints;
          cust.rewardsRedeemed = Math.max(0, cust.rewardsRedeemed - 1);
        }
        if (wasAwarded) {
          const saleLines = data.lines as unknown as Sale["lines"];
          const revStamps =
            saleMeta?.rewardEarnedStamps ?? calcStampsEarned(saleLines, loyaltySettings.stampRule);
          const revPoints =
            saleMeta?.rewardEarnedPoints ??
            calcPointsEarned(Number(data.total), loyaltySettings.pointsPerPeso);
          cust.stamps = Math.max(0, cust.stamps - revStamps);
          cust.points = Math.max(0, cust.points - revPoints);
          cust.lifetimeVisits = Math.max(0, cust.lifetimeVisits - 1);
        }
        cust.updatedAt = new Date().toISOString();
        await writeLoyaltyStore(db, loyaltyStore);
        posOpsStore.saleMetaByOrderId[data.id] = {
          ...(saleMeta ?? {}),
          rewardReversed: true,
        };
        await writePosOpsStore(db, posOpsStore);
        rewardReversed = true;
      }
    }
  } else if (input.status === "done" && data.source === "online" && data.customer_phone) {
    const cleanPhone = normalizePhoneDigits(data.customer_phone);
    if (cleanPhone.length >= 7) {
      const [loyaltyStore, loyaltySettings] = await Promise.all([
        readLoyaltyStore(db),
        readEffectiveLoyaltySettings(db),
      ]);
      if (
        loyaltySettings.enabled &&
        !loyaltyStore.awardedOrderIds.includes(data.id) &&
        !loyaltyStore.redeemedOrderIds.includes(data.id)
      ) {
        const cust = upsertStoreCustomer(loyaltyStore, cleanPhone, data.customer_name ?? undefined);
        if (cust) {
          const saleLines = data.lines as unknown as Sale["lines"];
          const earnedStamps = calcStampsEarned(saleLines, loyaltySettings.stampRule);
          const earnedPoints = calcPointsEarned(Number(data.total), loyaltySettings.pointsPerPeso);
          cust.stamps += earnedStamps;
          cust.points += earnedPoints;
          cust.lifetimeVisits += 1;
          cust.updatedAt = new Date().toISOString();
          loyaltyStore.awardedOrderIds.push(data.id);
          await writeLoyaltyStore(db, loyaltyStore);
          posOpsStore.saleMetaByOrderId[data.id] = {
            ...(saleMeta ?? {}),
            rewardCustomerKey: cust.phone,
            rewardEarnedStamps: earnedStamps,
            rewardEarnedPoints: earnedPoints,
          };
          await writePosOpsStore(db, posOpsStore);
          rewardAwarded = true;
        }
      }
    }
  }

  const nowIso = new Date().toISOString();
  const baseSale: Sale = {
    id: data.id,
    number: data.number,
    at: new Date(data.placed_at).toISOString(),
    lines: data.lines as unknown as Sale["lines"],
    total: Number(data.total),
    payment: data.payment as Payment,
    source: data.source as "counter" | "online",
    status: data.status as OrderStatus,
    customer: data.customer_name ?? undefined,
    phone: data.customer_phone ?? undefined,
    statusNote: input.note?.trim() || undefined,
    statusUpdatedAt: nowIso,
    rewardAwarded: rewardAwarded || undefined,
    rewardReversed: rewardReversed || saleMeta?.rewardReversed || undefined,
  };
  return applySaleOpsMeta(baseSale, posOpsStore.saleMetaByOrderId[data.id]);
}

export async function removeOrder(id: string): Promise<boolean> {
  if (!hasSupabaseAdminEnv()) return mockDeleteOrder(id);
  const db = await admin();
  const [{ error }, notices] = await Promise.all([
    db.from("orders").delete().eq("id", id),
    readPaymentNotices(db),
  ]);
  if (error) throw error;
  const existing = notices[id];
  if (existing) {
    delete notices[id];
    await writePaymentNotices(db, notices);
    if (existing.receiptUrl) {
      await deleteHeroBannerStorageUrls(db, [existing.receiptUrl]);
    }
  }
  return true;
}

export async function notifyOrderGcashPayment(input: {
  orderId: string;
  referenceNumber?: string | undefined;
  senderName?: string | undefined;
  receiptDataUrl?: string | null | undefined;
}): Promise<{ ok: true; notice: GcashPaymentNotice } | { ok: false; reason: string }> {
  if (!hasSupabaseAdminEnv()) {
    let receiptUrl: string | null | undefined = undefined;
    if (input.receiptDataUrl) {
      try {
        const uploaded = await uploadHeroBannerImage({
          variant: "receipt",
          dataUrl: input.receiptDataUrl,
          client: null,
        });
        receiptUrl = uploaded.url;
      } catch (err) {
        return {
          ok: false,
          reason: err instanceof Error ? err.message : "Invalid receipt image.",
        };
      }
    } else if (input.receiptDataUrl === null) {
      receiptUrl = null;
    }
    return mockNotifyOrderGcashPayment({
      orderId: input.orderId,
      referenceNumber: input.referenceNumber,
      senderName: input.senderName,
      receiptUrl,
    });
  }

  const db = await admin();
  const [{ data: order, error }, notices] = await Promise.all([
    db
      .from("orders")
      .select("id, source, payment, status")
      .eq("id", input.orderId)
      .eq("source", "online")
      .maybeSingle(),
    readPaymentNotices(db),
  ]);
  if (error) throw error;
  if (!order) return { ok: false, reason: "Order not found." };
  if (order.payment !== "GCash") {
    return { ok: false, reason: "This order is not set to pay with GCash." };
  }
  if (isExcludedStatus(order.status) || order.status === "done") {
    return { ok: false, reason: "This order is already closed." };
  }

  const existing = notices[order.id];
  if (existing?.status === "verified") {
    return { ok: true, notice: { ...existing } };
  }

  let nextReceiptUrl = existing?.receiptUrl ?? null;
  let replacedReceiptUrl: string | null = null;
  if (input.receiptDataUrl) {
    try {
      const uploaded = await uploadHeroBannerImage({
        variant: "receipt",
        dataUrl: input.receiptDataUrl,
        client: db,
      });
      if (existing?.receiptUrl && existing.receiptUrl !== uploaded.url) {
        replacedReceiptUrl = existing.receiptUrl;
      }
      nextReceiptUrl = uploaded.url;
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error ? err.message : "Could not upload receipt image.",
      };
    }
  } else if (input.receiptDataUrl === null) {
    if (existing?.receiptUrl) replacedReceiptUrl = existing.receiptUrl;
    nextReceiptUrl = null;
  }

  const cleanRef = input.referenceNumber?.trim() || undefined;
  const cleanSender = input.senderName?.trim() || undefined;
  const nextNotice: GcashPaymentNotice = {
    status: "sent",
    notifiedAt: new Date().toISOString(),
    referenceNumber: cleanRef ?? existing?.referenceNumber,
    senderName: cleanSender ?? existing?.senderName,
    receiptUrl: nextReceiptUrl,
    methodId: existing?.methodId,
    methodName: existing?.methodName,
  };
  notices[order.id] = nextNotice;
  await writePaymentNotices(db, notices);
  if (replacedReceiptUrl) {
    await deleteHeroBannerStorageUrls(db, [replacedReceiptUrl]);
  }
  return { ok: true, notice: nextNotice };
}

export async function verifyOrderGcashPayment(input: {
  orderId: string;
  verified: boolean;
}): Promise<{ ok: true; notice: GcashPaymentNotice } | { ok: false; reason: string }> {
  if (!hasSupabaseAdminEnv()) return mockVerifyOrderGcashPayment(input);
  const db = await admin();
  const [{ data: order, error }, notices] = await Promise.all([
    db.from("orders").select("id, payment").eq("id", input.orderId).maybeSingle(),
    readPaymentNotices(db),
  ]);
  if (error) throw error;
  if (!order) return { ok: false, reason: "Order not found." };
  const existing = notices[order.id];
  const nowIso = new Date().toISOString();
  const nextNotice: GcashPaymentNotice = input.verified
    ? {
        status: "verified",
        notifiedAt: existing?.notifiedAt ?? nowIso,
        verifiedAt: nowIso,
        referenceNumber: existing?.referenceNumber,
        senderName: existing?.senderName,
        receiptUrl: existing?.receiptUrl ?? null,
        methodId: existing?.methodId,
        methodName: existing?.methodName,
      }
    : {
        status: order.payment === "GCash" && existing?.notifiedAt ? "sent" : "unpaid",
        notifiedAt: order.payment === "GCash" ? existing?.notifiedAt : undefined,
        referenceNumber: existing?.referenceNumber,
        senderName: existing?.senderName,
        receiptUrl: existing?.receiptUrl ?? null,
        methodId: existing?.methodId,
        methodName: existing?.methodName,
      };
  notices[order.id] = nextNotice;
  await writePaymentNotices(db, notices);
  return { ok: true, notice: nextNotice };
}

export async function upsertMenuItem(item: MenuItem): Promise<MenuItem> {
  if (isSystemMenuItemId(item.id)) {
    throw new Error("Reserved menu item ID");
  }
  if (!hasSupabaseAdminEnv()) return mockSaveMenuItem(item);
  const db = await admin();
  const cleanCategory = item.category.trim() || "Coffee";
  const { error } = await db.from("menu_items").upsert({
    id: item.id,
    name: item.name,
    category: toDbCategory(cleanCategory),
    price: item.price,
    image: item.image ?? null,
    online: item.online,
  });
  if (error) throw error;
  const cleared = await db.from("recipe_lines").delete().eq("menu_item_id", item.id);
  if (cleared.error) throw cleared.error;
  const lines = item.recipe.filter((r) => r.qty > 0);
  if (lines.length > 0) {
    const added = await db
      .from("recipe_lines")
      .insert(
        lines.map((r) => ({ menu_item_id: item.id, ingredient_id: r.ingredientId, qty: r.qty })),
      );
    if (added.error) throw added.error;
  }

  const pastryCustomGroups = item.drinkOptions?.customGroups?.filter((g) => g.options.length > 0);
  const nextDrinkOptions =
    item.category === "Pastry"
      ? pastryCustomGroups && pastryCustomGroups.length > 0
        ? {
            temperatureEnabled: false,
            hotAvailable: false,
            icedAvailable: false,
            cupSizeEnabled: false,
            regularSizeAvailable: false,
            largeSizeAvailable: false,
            sweetnessEnabled: false,
            sweetnessLevels: [],
            customGroups: pastryCustomGroups,
          }
        : undefined
      : item.drinkOptions;
  const extRes = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_SETTINGS_ITEM_ID)
    .maybeSingle();
  if (extRes.error) throw extRes.error;
  const existingExt = parseExtendedCafeSettings(extRes.data?.image);
  const nextMap = { ...(existingExt.itemDrinkOptions ?? {}) };
  if (nextDrinkOptions) {
    nextMap[item.id] = nextDrinkOptions;
  } else {
    delete nextMap[item.id];
  }
  const prevHome = existingExt.homeContent ?? { ...DEFAULT_HOME_CONTENT };
  const nextItemCategories = { ...(prevHome.itemCategories ?? {}) };
  const nextItemCategoryLists = { ...(prevHome.itemCategoryLists ?? {}) };
  const nextItemDescriptions = { ...(prevHome.itemDescriptions ?? {}) };
  const nextCustomCategories = [...(prevHome.customCategories ?? [])];
  const cleanCategories = resolveItemCategories({
    category: cleanCategory,
    categories: item.categories,
  });
  const nextHiddenCategories = [...(prevHome.hiddenCategories ?? [])].filter(
    (c) => !cleanCategories.some((cc) => cc.toLowerCase() === c.toLowerCase()),
  );
  const cleanDescription = item.description?.trim() ?? "";
  if (isBuiltInCategory(cleanCategory) && nextHiddenCategories.length === 0) {
    delete nextItemCategories[item.id];
  } else {
    nextItemCategories[item.id] = cleanCategory;
  }
  if (cleanCategories.length > 1) {
    nextItemCategoryLists[item.id] = cleanCategories;
  } else {
    delete nextItemCategoryLists[item.id];
  }
  if (cleanDescription) {
    nextItemDescriptions[item.id] = cleanDescription;
  } else {
    delete nextItemDescriptions[item.id];
  }
  for (const cat of cleanCategories) {
    if (
      !isBuiltInCategory(cat) &&
      !nextCustomCategories.some((c) => c.toLowerCase() === cat.toLowerCase())
    ) {
      nextCustomCategories.push(cat);
    }
  }
  const mergedExt: ExtendedCafeSettings = {
    ...existingExt,
    itemDrinkOptions: nextMap,
    homeContent: {
      ...prevHome,
      ...(nextCustomCategories.length > 0 ? { customCategories: nextCustomCategories } : {}),
      hiddenCategories: nextHiddenCategories,
      itemCategories: nextItemCategories,
      itemCategoryLists: nextItemCategoryLists,
      itemDescriptions: nextItemDescriptions,
    },
  };
  const { error: extWriteError } = await db.from("menu_items").upsert(
    {
      id: SYSTEM_SETTINGS_ITEM_ID,
      name: SYSTEM_SETTINGS_ITEM_ID,
      category: "Coffee",
      price: 0,
      image: serializeExtendedCafeSettings(mergedExt),
      online: false,
      sort: -9999,
    },
    { onConflict: "id" },
  );
  if (extWriteError) throw extWriteError;

  return {
    ...item,
    category: cleanCategory,
    categories: cleanCategories,
    description: cleanDescription || undefined,
    recipe: lines,
    drinkOptions: nextDrinkOptions,
  };
}

export async function removeMenuItem(id: string): Promise<void> {
  if (isSystemMenuItemId(id)) {
    throw new Error("Reserved menu item ID");
  }
  if (!hasSupabaseAdminEnv()) return mockDeleteMenuItem(id);
  const db = await admin();
  const { error } = await db.from("menu_items").delete().eq("id", id);
  if (error) throw error;

  const extRes = await db
    .from("menu_items")
    .select("image")
    .eq("id", SYSTEM_SETTINGS_ITEM_ID)
    .maybeSingle();
  if (!extRes.error && extRes.data?.image) {
    const existingExt = parseExtendedCafeSettings(extRes.data.image);
    const hasDrinkOpt = Boolean(existingExt.itemDrinkOptions && id in existingExt.itemDrinkOptions);
    const hasCatOverride = Boolean(
      existingExt.homeContent?.itemCategories && id in existingExt.homeContent.itemCategories,
    );
    const hasCatList = Boolean(
      existingExt.homeContent?.itemCategoryLists && id in existingExt.homeContent.itemCategoryLists,
    );
    const hasDesc = Boolean(
      existingExt.homeContent?.itemDescriptions && id in existingExt.homeContent.itemDescriptions,
    );
    if (hasDrinkOpt || hasCatOverride || hasCatList || hasDesc) {
      const nextMap = { ...(existingExt.itemDrinkOptions ?? {}) };
      delete nextMap[id];
      const prevHome = existingExt.homeContent ?? { ...DEFAULT_HOME_CONTENT };
      const nextItemCategories = { ...(prevHome.itemCategories ?? {}) };
      delete nextItemCategories[id];
      const nextItemCategoryLists = { ...(prevHome.itemCategoryLists ?? {}) };
      delete nextItemCategoryLists[id];
      const nextItemDescriptions = { ...(prevHome.itemDescriptions ?? {}) };
      delete nextItemDescriptions[id];
      await db.from("menu_items").upsert(
        {
          id: SYSTEM_SETTINGS_ITEM_ID,
          name: SYSTEM_SETTINGS_ITEM_ID,
          category: "Coffee",
          price: 0,
          image: serializeExtendedCafeSettings({
            ...existingExt,
            itemDrinkOptions: nextMap,
            homeContent: {
              ...prevHome,
              itemCategories: nextItemCategories,
              itemCategoryLists: nextItemCategoryLists,
              itemDescriptions: nextItemDescriptions,
            },
          }),
          online: false,
          sort: -9999,
        },
        { onConflict: "id" },
      );
    }
  }
}

export async function upsertIngredient(ing: Ingredient): Promise<Ingredient> {
  if (!hasSupabaseAdminEnv()) return mockSaveIngredient(ing);
  const db = await admin();
  const { error } = await db.from("ingredients").upsert({
    id: ing.id,
    name: ing.name,
    unit: ing.unit,
    pack_size: ing.packSize,
    pack_cost: ing.packCost,
    stock: ing.stock,
    low_at: ing.lowAt,
  });
  if (error) throw error;
  return ing;
}

export async function removeIngredient(id: string): Promise<void> {
  if (!hasSupabaseAdminEnv()) return mockDeleteIngredient(id);
  const db = await admin();
  const { error } = await db.from("ingredients").delete().eq("id", id);
  if (error) throw error;
}

export type CafeSettingsPatch = {
  cafeName?: string | undefined;
  shopOpen?: boolean | undefined;
  targetFoodCost?: number | undefined;
  gcashNumber?: string | null | undefined;
  gcashName?: string | null | undefined;
  gcashQrDataUrl?: string | null | undefined;
  gcashPaymentUrl?: string | null | undefined;
  logoDataUrl?: string | null | undefined;
  faviconDataUrl?: string | null | undefined;
  logoSize?: CafeSettings["logoSize"] | undefined;
  menuSize?: CafeSettings["menuSize"] | undefined;
  loyalty?: LoyaltySettings | undefined;
  featuredBanner?: FeaturedBanner | undefined;
  homeContent?: HomeContentSettings | undefined;
  paymentMethods?: PaymentMethodConfig[] | undefined;
  reviewRewards?: ReviewRewardsSettings | undefined;
  ingredientYields?: Record<string, IngredientYield> | undefined;
  promotions?: Promotion[] | undefined;
  delivery?: DeliverySettings | undefined;
};

export async function patchCafeSettings(patch: CafeSettingsPatch): Promise<CafeSettings> {
  const sanitizedGcashUrl =
    patch.gcashPaymentUrl === undefined
      ? undefined
      : patch.gcashPaymentUrl === null || !patch.gcashPaymentUrl.trim()
        ? null
        : sanitizeHttpUrl(patch.gcashPaymentUrl);

  const sanitizedPaymentMethods = patch.paymentMethods
    ? patch.paymentMethods.map((m) => ({
        ...m,
        paymentUrl: m.paymentUrl && m.paymentUrl.trim() ? sanitizeHttpUrl(m.paymentUrl) : null,
      }))
    : undefined;

  const syncedGcashFromMethods = sanitizedPaymentMethods?.find((m) => m.id === "gcash");
  const effectiveGcashNumber =
    patch.gcashNumber !== undefined
      ? patch.gcashNumber
      : syncedGcashFromMethods && syncedGcashFromMethods.accountNumber !== undefined
        ? syncedGcashFromMethods.accountNumber
        : undefined;
  const effectiveGcashName =
    patch.gcashName !== undefined
      ? patch.gcashName
      : syncedGcashFromMethods && syncedGcashFromMethods.accountName !== undefined
        ? syncedGcashFromMethods.accountName
        : undefined;
  const effectiveGcashQr =
    patch.gcashQrDataUrl !== undefined
      ? patch.gcashQrDataUrl
      : syncedGcashFromMethods && syncedGcashFromMethods.qrDataUrl !== undefined
        ? syncedGcashFromMethods.qrDataUrl
        : undefined;
  const effectiveGcashUrl =
    sanitizedGcashUrl !== undefined
      ? sanitizedGcashUrl
      : syncedGcashFromMethods && syncedGcashFromMethods.paymentUrl !== undefined
        ? syncedGcashFromMethods.paymentUrl
        : undefined;

  if (!hasSupabaseAdminEnv()) {
    const clean: Partial<CafeSettings> = {};
    if (patch.cafeName !== undefined) clean.cafeName = patch.cafeName;
    if (patch.shopOpen !== undefined) clean.shopOpen = patch.shopOpen;
    if (patch.targetFoodCost !== undefined) clean.targetFoodCost = patch.targetFoodCost;
    if (effectiveGcashNumber !== undefined) clean.gcashNumber = effectiveGcashNumber;
    if (effectiveGcashName !== undefined) clean.gcashName = effectiveGcashName;
    if (effectiveGcashQr !== undefined) clean.gcashQrDataUrl = effectiveGcashQr;
    if (effectiveGcashUrl !== undefined) clean.gcashPaymentUrl = effectiveGcashUrl;
    if (patch.logoDataUrl !== undefined) clean.logoDataUrl = patch.logoDataUrl;
    if (patch.faviconDataUrl !== undefined) clean.faviconDataUrl = patch.faviconDataUrl;
    if (patch.logoSize !== undefined) clean.logoSize = patch.logoSize;
    if (patch.menuSize !== undefined) clean.menuSize = patch.menuSize;
    if (patch.loyalty !== undefined) clean.loyalty = patch.loyalty;
    if (patch.featuredBanner !== undefined) clean.featuredBanner = patch.featuredBanner;
    if (patch.homeContent !== undefined) clean.homeContent = patch.homeContent;
    if (sanitizedPaymentMethods !== undefined) clean.paymentMethods = sanitizedPaymentMethods;
    if (patch.reviewRewards !== undefined) clean.reviewRewards = patch.reviewRewards;
    if (patch.ingredientYields !== undefined) clean.ingredientYields = patch.ingredientYields;
    if (patch.promotions !== undefined) clean.promotions = patch.promotions;
    if (patch.delivery !== undefined) clean.delivery = resolveDeliverySettings(patch.delivery);
    return mockUpdateSettings(clean);
  }

  const db = await admin();
  const update: {
    id: true;
    cafe_name?: string;
    shop_open?: boolean;
    target_food_cost?: number;
    gcash_number?: string | null;
    gcash_name?: string | null;
    updated_at: string;
  } = { id: true, updated_at: new Date().toISOString() };
  if (patch.cafeName !== undefined) update.cafe_name = patch.cafeName;
  if (patch.shopOpen !== undefined) update.shop_open = patch.shopOpen;
  if (patch.targetFoodCost !== undefined) update.target_food_cost = patch.targetFoodCost;
  if (effectiveGcashNumber !== undefined) update.gcash_number = effectiveGcashNumber;
  if (effectiveGcashName !== undefined) update.gcash_name = effectiveGcashName;

  const hasExtendedPatch =
    patch.logoDataUrl !== undefined ||
    patch.faviconDataUrl !== undefined ||
    patch.logoSize !== undefined ||
    patch.menuSize !== undefined ||
    effectiveGcashQr !== undefined ||
    effectiveGcashUrl !== undefined ||
    patch.loyalty !== undefined ||
    patch.featuredBanner !== undefined ||
    patch.homeContent !== undefined ||
    patch.reviewRewards !== undefined ||
    patch.ingredientYields !== undefined ||
    patch.promotions !== undefined ||
    patch.delivery !== undefined ||
    sanitizedPaymentMethods !== undefined ||
    patch.gcashNumber !== undefined ||
    patch.gcashName !== undefined;

  const [{ data, error }, existingExtRes] = await Promise.all([
    db
      .from("cafe_settings")
      .upsert(update, { onConflict: "id" })
      .select(
        "cafe_name, currency, shop_open, gcash_number, gcash_name, target_food_cost, examples",
      )
      .single(),
    db.from("menu_items").select("image").eq("id", SYSTEM_SETTINGS_ITEM_ID).maybeSingle(),
  ]);
  if (error) throw error;
  if (existingExtRes.error) throw existingExtRes.error;

  const existingExtended = parseExtendedCafeSettings(existingExtRes.data?.image);
  let nextPaymentMethods = sanitizedPaymentMethods ?? existingExtended.paymentMethods;
  if (
    !sanitizedPaymentMethods &&
    nextPaymentMethods &&
    (patch.gcashNumber !== undefined ||
      patch.gcashName !== undefined ||
      patch.gcashQrDataUrl !== undefined ||
      sanitizedGcashUrl !== undefined)
  ) {
    nextPaymentMethods = nextPaymentMethods.map((m) =>
      m.id === "gcash"
        ? {
            ...m,
            accountNumber: patch.gcashNumber !== undefined ? patch.gcashNumber : m.accountNumber,
            accountName: patch.gcashName !== undefined ? patch.gcashName : m.accountName,
            qrDataUrl: patch.gcashQrDataUrl !== undefined ? patch.gcashQrDataUrl : m.qrDataUrl,
            paymentUrl: sanitizedGcashUrl !== undefined ? sanitizedGcashUrl : m.paymentUrl,
          }
        : m,
    );
  }

  const mergedExtended: ExtendedCafeSettings = {
    logoDataUrl:
      patch.logoDataUrl !== undefined ? patch.logoDataUrl : (existingExtended.logoDataUrl ?? null),
    faviconDataUrl:
      patch.faviconDataUrl !== undefined
        ? patch.faviconDataUrl
        : (existingExtended.faviconDataUrl ?? null),
    logoSize: patch.logoSize ?? existingExtended.logoSize ?? "medium",
    menuSize: patch.menuSize ?? existingExtended.menuSize ?? "regular",
    gcashQrDataUrl:
      effectiveGcashQr !== undefined ? effectiveGcashQr : (existingExtended.gcashQrDataUrl ?? null),
    gcashPaymentUrl:
      effectiveGcashUrl !== undefined
        ? effectiveGcashUrl
        : (existingExtended.gcashPaymentUrl ?? null),
    loyalty: patch.loyalty ?? existingExtended.loyalty ?? { ...DEFAULT_LOYALTY_SETTINGS },
    featuredBanner: patch.featuredBanner ??
      existingExtended.featuredBanner ?? { ...DEFAULT_FEATURED_BANNER },
    homeContent: patch.homeContent ?? existingExtended.homeContent ?? { ...DEFAULT_HOME_CONTENT },
    ...(nextPaymentMethods ? { paymentMethods: nextPaymentMethods } : {}),
    ...(existingExtended.itemDrinkOptions
      ? { itemDrinkOptions: existingExtended.itemDrinkOptions }
      : {}),
    reviewRewards: resolveReviewRewardsSettings(
      patch.reviewRewards ?? existingExtended.reviewRewards,
    ),
    ...(existingExtended.reviewRewardClaims
      ? { reviewRewardClaims: existingExtended.reviewRewardClaims }
      : {}),
    ...(existingExtended.reviewRewardLedger
      ? { reviewRewardLedger: existingExtended.reviewRewardLedger }
      : {}),
    ...(patch.ingredientYields !== undefined
      ? { ingredientYields: patch.ingredientYields }
      : existingExtended.ingredientYields
        ? { ingredientYields: existingExtended.ingredientYields }
        : {}),
    ...(patch.promotions !== undefined
      ? { promotions: patch.promotions }
      : existingExtended.promotions
        ? { promotions: existingExtended.promotions }
        : {}),
    delivery: resolveDeliverySettings(patch.delivery ?? existingExtended.delivery),
  };

  if (hasExtendedPatch) {
    const { error: extWriteError } = await db.from("menu_items").upsert(
      {
        id: SYSTEM_SETTINGS_ITEM_ID,
        name: SYSTEM_SETTINGS_ITEM_ID,
        category: "Coffee",
        price: 0,
        image: serializeExtendedCafeSettings(mergedExtended),
        online: false,
        sort: -9999,
      },
      { onConflict: "id" },
    );
    if (extWriteError) throw extWriteError;

    const replacedUrls: Array<string | null | undefined> = [];
    if (patch.featuredBanner && existingExtended.featuredBanner) {
      const prevUrls = new Set<string>();
      const nextUrls = new Set<string>();

      const addIfPresent = (set: Set<string>, url: string | null | undefined) => {
        if (url) set.add(url);
      };

      addIfPresent(prevUrls, existingExtended.featuredBanner.customImageDataUrl);
      addIfPresent(prevUrls, existingExtended.featuredBanner.mobileImageUrl);
      for (const s of existingExtended.featuredBanner.slides ?? []) {
        addIfPresent(prevUrls, s.imageUrl);
      }

      addIfPresent(nextUrls, mergedExtended.featuredBanner?.customImageDataUrl);
      addIfPresent(nextUrls, mergedExtended.featuredBanner?.mobileImageUrl);
      for (const s of mergedExtended.featuredBanner?.slides ?? []) {
        addIfPresent(nextUrls, s.imageUrl);
      }

      for (const url of prevUrls) {
        if (!nextUrls.has(url)) {
          replacedUrls.push(url);
        }
      }
    }
    const prevQrUrls = new Set<string>();
    const nextQrUrls = new Set<string>();
    if (existingExtended.gcashQrDataUrl) prevQrUrls.add(existingExtended.gcashQrDataUrl);
    for (const m of existingExtended.paymentMethods ?? []) {
      if (m.qrDataUrl) prevQrUrls.add(m.qrDataUrl);
    }
    if (mergedExtended.gcashQrDataUrl) nextQrUrls.add(mergedExtended.gcashQrDataUrl);
    for (const m of mergedExtended.paymentMethods ?? []) {
      if (m.qrDataUrl) nextQrUrls.add(m.qrDataUrl);
    }
    for (const url of prevQrUrls) {
      if (!nextQrUrls.has(url)) {
        replacedUrls.push(url);
      }
    }
    if (replacedUrls.length > 0) {
      await deleteHeroBannerStorageUrls(db, replacedUrls);
    }
  }

  const finalGcashNumber = data.gcash_number ?? DEFAULT_GCASH_NUMBER;
  const finalGcashName = data.gcash_name;
  return {
    cafeName: data.cafe_name,
    currency: data.currency,
    shopOpen: data.shop_open,
    gcashNumber: finalGcashNumber,
    gcashName: finalGcashName,
    targetFoodCost: Number(data.target_food_cost),
    examples: data.examples,
    ...buildExtendedValues(mergedExtended, {
      gcashNumber: finalGcashNumber,
      gcashName: finalGcashName,
    }),
  };
}

export async function clearAllOrders(): Promise<void> {
  if (!hasSupabaseAdminEnv()) return mockClearOrders();
  const db = await admin();
  const [orders, loyaltyStore, paymentNotices] = await Promise.all([
    db.from("orders").delete().gte("number", 0),
    readLoyaltyStore(db),
    readPaymentNotices(db),
  ]);
  if (orders.error) throw orders.error;
  if (loyaltyStore.awardedOrderIds.length > 0 || loyaltyStore.redeemedOrderIds.length > 0) {
    loyaltyStore.awardedOrderIds = [];
    loyaltyStore.redeemedOrderIds = [];
    await writeLoyaltyStore(db, loyaltyStore);
  }
  const receiptUrls = Object.values(paymentNotices).map((n) => n.receiptUrl);
  if (Object.keys(paymentNotices).length > 0) {
    await writePaymentNotices(db, {});
    await deleteHeroBannerStorageUrls(db, receiptUrls);
  }
  await writeDeliveryOrders(db, {});
}

export async function clearCafeExamples(): Promise<void> {
  if (!hasSupabaseAdminEnv()) return mockClearExamples();
  const db = await admin();
  const [orders, paymentNotices] = await Promise.all([
    db.from("orders").delete().gte("number", 0),
    readPaymentNotices(db),
  ]);
  if (orders.error) throw orders.error;
  const items = await db
    .from("menu_items")
    .delete()
    .neq("id", "")
    .neq("id", SYSTEM_SETTINGS_ITEM_ID)
    .neq("id", SYSTEM_LOYALTY_ITEM_ID)
    .neq("id", SYSTEM_PAYMENT_NOTICES_ITEM_ID)
    .neq("id", SYSTEM_WEB_ANALYTICS_ITEM_ID)
    .neq("id", SYSTEM_ADMIN_AUTH_ITEM_ID)
    .neq("id", SYSTEM_POS_OPS_ITEM_ID)
    .neq("id", SYSTEM_DELIVERY_ITEM_ID);
  if (items.error) throw items.error;
  const ingredients = await db.from("ingredients").delete().neq("id", "");
  if (ingredients.error) throw ingredients.error;
  const settings = await db
    .from("cafe_settings")
    .upsert(
      { id: true, examples: false, updated_at: new Date().toISOString() },
      { onConflict: "id" },
    );
  if (settings.error) throw settings.error;
  const loyaltyStore = await readLoyaltyStore(db);
  if (loyaltyStore.awardedOrderIds.length > 0 || loyaltyStore.redeemedOrderIds.length > 0) {
    loyaltyStore.awardedOrderIds = [];
    loyaltyStore.redeemedOrderIds = [];
    await writeLoyaltyStore(db, loyaltyStore);
  }
  if (Object.keys(paymentNotices).length > 0) {
    const receiptUrls = Object.values(paymentNotices).map((n) => n.receiptUrl);
    await writePaymentNotices(db, {});
    await deleteHeroBannerStorageUrls(db, receiptUrls);
  }
}

export async function resetCafeExamples(): Promise<CafeSnapshot> {
  if (!hasSupabaseAdminEnv()) return mockResetExamples();
  return readCafe();
}

export async function lookupLoyalty(phone: string): Promise<LoyaltyCustomer | null> {
  if (isUnlinkedMemberKey(phone)) return null;
  if (!hasSupabaseAdminEnv()) return mockLookupLoyalty(phone);
  const cleanPhone = normalizePhoneDigits(phone);
  if (cleanPhone.length < 7) return null;
  try {
    const db = await admin();
    const store = await readLoyaltyStore(db);
    const found = store.customers.find(
      (c) => !isUnlinkedMemberKey(c.phone) && normalizePhoneDigits(c.phone) === cleanPhone,
    );
    return found ? toPublicCustomer(store, found) : null;
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return mockLookupLoyalty(phone);
    }
    throw err;
  }
}

export async function adjustLoyalty(input: {
  phone?: string | undefined;
  name?: string | undefined;
  stampsDelta?: number | undefined;
  pointsDelta?: number | undefined;
  redeemFree?: boolean | undefined;
  verificationCode?: string | undefined;
}): Promise<{ ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string }> {
  if (!hasSupabaseAdminEnv()) return mockAdjustLoyalty(input);
  const db = await admin();
  const [store, loyaltySettings] = await Promise.all([
    readLoyaltyStore(db),
    readEffectiveLoyaltySettings(db),
  ]);

  if (input.redeemFree) {
    const res = redeemInStore(store, loyaltySettings, input.phone ?? "", input.verificationCode);
    if (!res.ok) return res;
    await writeLoyaltyStore(db, store);
    return res;
  }

  const customer = upsertStoreCustomer(store, input.phone ?? "", input.name, true);
  if (!customer) {
    return { ok: false, reason: "Enter a customer name or a valid mobile number (7+ digits)." };
  }
  if (input.name?.trim()) customer.name = input.name.trim();
  if (input.stampsDelta) customer.stamps = Math.max(0, customer.stamps + input.stampsDelta);
  if (input.pointsDelta) customer.points = Math.max(0, customer.points + input.pointsDelta);
  customer.updatedAt = new Date().toISOString();

  await writeLoyaltyStore(db, store);
  return { ok: true, customer: toPublicCustomer(store, customer) };
}

export async function updateLoyaltyMember(input: {
  currentKey: string;
  name: string;
  newPhone?: string | null | undefined;
  stamps: number;
  points: number;
  lifetimeVisits: number;
  rewardsRedeemed: number;
}): Promise<{ ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string }> {
  if (!hasSupabaseAdminEnv()) return mockUpdateLoyaltyMember(input);
  const db = await admin();
  const store = await readLoyaltyStore(db);
  const oldKey = normalizeLoyaltyKey(input.currentKey);
  const customer = store.customers.find((c) => normalizeLoyaltyKey(c.phone) === oldKey);
  if (!customer) return { ok: false, reason: "Reward member not found." };
  const cleanName = input.name.trim();
  if (!cleanName) return { ok: false, reason: "Enter a member name." };

  const rawNewPhone = (input.newPhone ?? "").trim();
  let nextKey: string;
  if (!rawNewPhone) {
    nextKey = isUnlinkedMemberKey(customer.phone)
      ? customer.phone
      : uniqueStoreUnlinkedKey(store.customers, cleanName, oldKey);
  } else {
    const check = validatePhilippineMobile(rawNewPhone);
    if (!check.ok) return { ok: false, reason: check.message };
    nextKey = check.normalized;
    const collision = store.customers.find(
      (c) => c !== customer && normalizeLoyaltyKey(c.phone) === nextKey,
    );
    if (collision) {
      return {
        ok: false,
        reason: `Mobile number already belongs to ${collision.name}.`,
      };
    }
  }

  if (nextKey !== customer.phone) {
    if (isUnlinkedMemberKey(nextKey)) {
      delete store.pinRecords[customer.phone];
    } else if (store.pinRecords[customer.phone]) {
      store.pinRecords[nextKey] = store.pinRecords[customer.phone]!;
      delete store.pinRecords[customer.phone];
    }
    customer.phone = nextKey;
  }

  customer.name = cleanName;
  customer.stamps = Math.max(0, Math.round(input.stamps));
  customer.points = Math.max(0, Math.round(input.points));
  customer.lifetimeVisits = Math.max(0, Math.round(input.lifetimeVisits));
  customer.rewardsRedeemed = Math.max(0, Math.round(input.rewardsRedeemed));
  customer.updatedAt = new Date().toISOString();

  await writeLoyaltyStore(db, store);
  return { ok: true, customer: toPublicCustomer(store, customer) };
}

export async function syncHistoricalLoyaltyMembers(): Promise<{
  imported: number;
  skipped: number;
  total: number;
}> {
  if (!hasSupabaseAdminEnv()) return mockSyncHistoricalLoyaltyMembers();
  const db = await admin();
  const [store, loyaltySettings] = await Promise.all([
    readLoyaltyStore(db),
    readEffectiveLoyaltySettings(db),
  ]);
  const historical = buildHistoricalRewardCustomers(loyaltySettings);
  let imported = 0;
  let skipped = 0;
  for (const member of historical) {
    const key = normalizeLoyaltyKey(member.phone);
    const lowerName = member.name.trim().toLowerCase();
    const existing = store.customers.find(
      (c) => normalizeLoyaltyKey(c.phone) === key || c.name.trim().toLowerCase() === lowerName,
    );
    if (existing) {
      if (needsHistoricalRewardSync(existing, member)) {
        existing.stamps = Math.max(existing.stamps, member.stamps);
        existing.points = Math.max(existing.points, member.points);
        existing.lifetimeVisits = Math.max(existing.lifetimeVisits, member.lifetimeVisits);
        existing.updatedAt = member.updatedAt;
        imported += 1;
      } else {
        skipped += 1;
      }
      continue;
    }
    store.customers.push({ ...member });
    imported += 1;
  }
  if (imported > 0) {
    await writeLoyaltyStore(db, store);
  }
  return { imported, skipped, total: historical.length };
}

export async function setLoyaltyPin(input: {
  phone: string;
  pin: string;
  currentPin?: string | undefined;
}): Promise<{ ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string }> {
  if (!hasSupabaseAdminEnv()) return mockSetLoyaltyPin(input);
  const db = await admin();
  const store = await readLoyaltyStore(db);
  const phone = normalizePhoneDigits(input.phone);
  const customer = store.customers.find((c) => c.phone === phone);
  if (!customer) return { ok: false, reason: "Mobile number not found yet." };
  if (!isValidPin(input.pin)) return { ok: false, reason: "PIN must be exactly 4 digits." };
  const existing = store.pinRecords[phone];
  if (existing?.hash) {
    if (!input.currentPin || !verifyPinMatch(existing, input.currentPin)) {
      return { ok: false, reason: "Current PIN doesn't match." };
    }
  }
  const salt = randomBytes(16).toString("hex");
  store.pinRecords[phone] = {
    salt,
    hash: hashPin(input.pin, salt),
  };
  customer.updatedAt = new Date().toISOString();
  await writeLoyaltyStore(db, store);
  return { ok: true, customer: toPublicCustomer(store, customer) };
}

export async function generateLoyaltyClaimCode(input: {
  phone: string;
  pin: string;
}): Promise<
  | { ok: true; code: string; expiresAt: string; customer: LoyaltyCustomer }
  | { ok: false; reason: string }
> {
  if (!hasSupabaseAdminEnv()) return mockGenerateClaimCode(input);
  const db = await admin();
  const store = await readLoyaltyStore(db);
  const phone = normalizePhoneDigits(input.phone);
  const customer = store.customers.find((c) => c.phone === phone);
  if (!customer) return { ok: false, reason: "Mobile number not found." };
  const rec = store.pinRecords[phone];
  if (!rec?.hash) {
    return { ok: false, reason: "Set a 4-digit PIN first to get a claim code." };
  }
  if (!verifyPinMatch(rec, input.pin)) {
    return { ok: false, reason: "Incorrect 4-digit PIN." };
  }
  const code = String(randomInt(0, 10_000)).padStart(4, "0");
  const expiresAt = new Date(Date.now() + CLAIM_CODE_TTL_MS).toISOString();
  rec.claimCode = code;
  rec.claimCodeExpiresAt = expiresAt;
  await writeLoyaltyStore(db, store);
  return { ok: true, code, expiresAt, customer: toPublicCustomer(store, customer) };
}

export async function resetLoyaltyPin(phone: string): Promise<LoyaltyCustomer | null> {
  if (!hasSupabaseAdminEnv()) return mockResetLoyaltyPin(phone);
  const db = await admin();
  const store = await readLoyaltyStore(db);
  const cleanKey = normalizeLoyaltyKey(phone);
  delete store.pinRecords[cleanKey];
  const found = store.customers.find((c) => normalizeLoyaltyKey(c.phone) === cleanKey);
  await writeLoyaltyStore(db, store);
  return found ? toPublicCustomer(store, found) : null;
}

export async function removeLoyaltyCustomer(phone: string): Promise<void> {
  if (!hasSupabaseAdminEnv()) return mockDeleteLoyaltyCustomer(phone);
  const db = await admin();
  const store = await readLoyaltyStore(db);
  const cleanKey = normalizeLoyaltyKey(phone);
  store.customers = store.customers.filter((c) => normalizeLoyaltyKey(c.phone) !== cleanKey);
  delete store.pinRecords[cleanKey];
  await writeLoyaltyStore(db, store);
}

export async function recordWebVisit(event: WebVisitEvent): Promise<void> {
  if (!hasSupabaseAdminEnv()) return mockRecordWebVisit(event);
  const db = await admin();
  const store = await readWebAnalyticsStore(db);
  store.visits.push(event);
  if (store.visits.length > MAX_STORED_VISITS) {
    store.visits = store.visits.slice(-MAX_STORED_VISITS);
  }
  await writeWebAnalyticsStore(db, store);
}

export async function recordOrderOrigin(event: OrderOriginEvent): Promise<void> {
  if (!hasSupabaseAdminEnv()) return mockRecordOrderOrigin(event);
  const db = await admin();
  const store = await readWebAnalyticsStore(db);
  const existingIdx = store.orderOrigins.findIndex((o) => o.orderId === event.orderId);
  if (existingIdx >= 0) {
    store.orderOrigins[existingIdx] = event;
  } else {
    store.orderOrigins.push(event);
  }
  if (store.orderOrigins.length > MAX_STORED_ORDER_ORIGINS) {
    store.orderOrigins = store.orderOrigins.slice(-MAX_STORED_ORDER_ORIGINS);
  }
  await writeWebAnalyticsStore(db, store);
}

export async function readWebAnalytics(): Promise<StoredWebAnalytics> {
  if (!hasSupabaseAdminEnv()) return mockReadWebAnalytics();
  const db = await admin();
  return readWebAnalyticsStore(db);
}

export async function clearWebAnalytics(): Promise<void> {
  if (!hasSupabaseAdminEnv()) return mockClearWebAnalytics();
  const db = await admin();
  await writeWebAnalyticsStore(db, emptyStoredWebAnalytics());
}

/**
 * Idempotently imports historical sales records into the orders ledger without
 * deducting current inventory stock. Skips any records whose UUID already exists
 * so existing statuses/payment confirmations are never overwritten.
 */
export async function importSalesRecords(
  records: readonly ImportedSaleRecord[],
): Promise<{ imported: number; skipped: number; total: number }> {
  if (records.length === 0) return { imported: 0, skipped: 0, total: 0 };
  if (!hasSupabaseAdminEnv()) return mockImportSalesRecords(records);

  const db = await admin();
  const ids = records.map((r) => r.id);
  const { data: existingRows, error: lookupError } = await db
    .from("orders")
    .select("id")
    .in("id", ids);
  if (lookupError) throw lookupError;

  const existingIds = new Set((existingRows ?? []).map((row) => row.id));
  const missing = records.filter((r) => !existingIds.has(r.id));
  const skipped = records.length - missing.length;
  if (missing.length === 0) {
    return { imported: 0, skipped, total: records.length };
  }

  const rowsToInsert = missing.map((record) => {
    const isoAt = new Date(record.at).toISOString();
    const lines = record.lines.map((l) => ({
      itemId: l.itemId,
      name: l.name,
      qty: l.qty,
      price: l.price,
      ...(l.unitCost !== undefined ? { unitCost: l.unitCost } : {}),
      ...(l.size ? { size: l.size } : {}),
      ...(l.addons && l.addons.length > 0 ? { addons: l.addons } : {}),
    }));
    const total = lines.reduce((sum, l) => sum + l.qty * l.price, 0);
    return {
      id: record.id,
      placed_at: isoAt,
      lines,
      total,
      payment: record.payment,
      source: "counter",
      status: "done",
      customer_name: record.customer.trim(),
      customer_phone: record.phone?.trim() || null,
    };
  });

  const { error: insertError } = await db.from("orders").insert(rowsToInsert);
  if (insertError) throw insertError;

  const notices = await readPaymentNotices(db);
  for (const record of missing) {
    const isoAt = new Date(record.at).toISOString();
    notices[record.id] = record.paid
      ? {
          status: "verified",
          verifiedAt: isoAt,
          ...(record.orderRef ? { referenceNumber: record.orderRef } : {}),
        }
      : {
          status: "unpaid",
          ...(record.orderRef ? { referenceNumber: record.orderRef } : {}),
        };
  }
  await writePaymentNotices(db, notices);

  return { imported: missing.length, skipped, total: records.length };
}

function toStableUuid(rawId: string): string {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)) {
    return rawId;
  }
  const hex = createHash("sha256").update(`roxpresso-backup:${rawId}`).digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export async function restoreCafeBackupData(input: {
  inventory?: Ingredient[] | undefined;
  menuItems?: MenuItem[] | undefined;
  settings?: CafeSettingsPatch | undefined;
  customers?: Array<{
    phone: string;
    name: string;
    stamps: number;
    points: number;
    lifetimeVisits: number;
    rewardsEarned: number;
    rewardsRedeemed: number;
    updatedAt: string;
  }>;
  orders?: Array<{
    id: string;
    number: number;
    at: string;
    lines: Sale["lines"];
    total: number;
    payment: Sale["payment"];
    source: Sale["source"];
    status: Sale["status"];
    customer?: string | undefined;
    phone?: string | undefined;
  }>;
}): Promise<{
  inventoryRestored: number;
  menuRestored: number;
  settingsRestored: boolean;
  customersRestored: number;
  ordersImported: number;
  ordersSkipped: number;
}> {
  if (!hasSupabaseAdminEnv()) return mockRestoreCafeBackup(input);

  let inventoryRestored = 0;
  let menuRestored = 0;
  let settingsRestored = false;
  let customersRestored = 0;
  let ordersImported = 0;
  let ordersSkipped = 0;

  if (input.inventory && input.inventory.length > 0) {
    for (const ing of input.inventory) {
      await upsertIngredient(ing);
      inventoryRestored += 1;
    }
  }

  if (input.menuItems && input.menuItems.length > 0) {
    for (const item of input.menuItems) {
      if (isSystemMenuItemId(item.id)) continue;
      await upsertMenuItem(item);
      menuRestored += 1;
    }
  }

  if (input.settings && Object.keys(input.settings).length > 0) {
    await patchCafeSettings(input.settings);
    settingsRestored = true;
  }

  const db = await admin();

  if (input.customers && input.customers.length > 0) {
    const store = await readLoyaltyStore(db);
    for (const cust of input.customers) {
      const key = normalizeLoyaltyKey(cust.phone);
      const existing = store.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
      if (existing) {
        existing.name = cust.name;
        existing.stamps = cust.stamps;
        existing.points = cust.points;
        existing.lifetimeVisits = cust.lifetimeVisits;
        existing.rewardsEarned = cust.rewardsEarned;
        existing.rewardsRedeemed = cust.rewardsRedeemed;
        existing.updatedAt = cust.updatedAt;
      } else {
        store.customers.push({
          phone: cust.phone,
          name: cust.name,
          stamps: cust.stamps,
          points: cust.points,
          lifetimeVisits: cust.lifetimeVisits,
          rewardsEarned: cust.rewardsEarned,
          rewardsRedeemed: cust.rewardsRedeemed,
          updatedAt: cust.updatedAt,
        });
      }
      customersRestored += 1;
    }
    await writeLoyaltyStore(db, store);
  }

  if (input.orders && input.orders.length > 0) {
    const normalized = input.orders.map((ord) => ({
      ...ord,
      uuid: toStableUuid(ord.id),
    }));
    const existingIds = new Set<string>();
    for (let i = 0; i < normalized.length; i += 200) {
      const batchIds = normalized.slice(i, i + 200).map((o) => o.uuid);
      const { data: existingRows, error: lookupError } = await db
        .from("orders")
        .select("id")
        .in("id", batchIds);
      if (lookupError) throw lookupError;
      for (const row of existingRows ?? []) existingIds.add(row.id);
    }

    const missing = normalized.filter((ord) => !existingIds.has(ord.uuid));
    ordersSkipped = normalized.length - missing.length;

    for (let i = 0; i < missing.length; i += 100) {
      const batch = missing.slice(i, i + 100);
      const { error: insertError } = await db.from("orders").insert(
        batch.map((ord) => ({
          id: ord.uuid,
          placed_at: new Date(ord.at).toISOString(),
          lines: ord.lines,
          total: ord.total,
          payment: ord.payment,
          source: ord.source,
          status: ord.status,
          customer_name: ord.customer?.trim() || null,
          customer_phone: ord.phone?.trim() || null,
        })),
      );
      if (insertError) throw insertError;
      ordersImported += batch.length;
    }
  }

  return {
    inventoryRestored,
    menuRestored,
    settingsRestored,
    customersRestored,
    ordersImported,
    ordersSkipped,
  };
}

const storedAdminPasskeysSchema = z.object({
  passkeys: z
    .array(
      z.object({
        credentialId: z.string().min(1).max(512),
        publicKeySpki: z.string().min(1).max(4096),
        algorithm: z.number().int(),
        label: z.string().min(1).max(80),
        signCount: z.number().int().min(0),
        createdAt: z.string(),
        lastUsedAt: z.string().optional(),
      }),
    )
    .max(20)
    .default([]),
});

export async function readStoredAdminPasskeys(): Promise<
  import("./admin-auth.server").AdminPasskeyRecord[]
> {
  const { getInMemoryPasskeys, hydratePasskeysInMemory } = await import("./admin-auth.server");
  if (!hasSupabaseAdminEnv()) return getInMemoryPasskeys();
  try {
    const db = await admin();
    const { data, error } = await db
      .from("menu_items")
      .select("image")
      .eq("id", SYSTEM_ADMIN_AUTH_ITEM_ID)
      .maybeSingle();
    if (error) return getInMemoryPasskeys();
    if (!data?.image) return getInMemoryPasskeys();
    const parsed = storedAdminPasskeysSchema.safeParse(JSON.parse(data.image));
    if (!parsed.success) return getInMemoryPasskeys();
    hydratePasskeysInMemory(parsed.data.passkeys);
    return parsed.data.passkeys;
  } catch {
    return getInMemoryPasskeys();
  }
}

export async function writeStoredAdminPasskeys(
  passkeys: import("./admin-auth.server").AdminPasskeyRecord[],
): Promise<void> {
  const { hydratePasskeysInMemory } = await import("./admin-auth.server");
  hydratePasskeysInMemory(passkeys);
  if (!hasSupabaseAdminEnv()) return;
  try {
    const db = await admin();
    await db.from("menu_items").upsert(
      {
        id: SYSTEM_ADMIN_AUTH_ITEM_ID,
        name: SYSTEM_ADMIN_AUTH_ITEM_ID,
        category: "Coffee",
        price: 0,
        image: JSON.stringify({ passkeys }),
        online: false,
        sort: -9995,
      },
      { onConflict: "id" },
    );
  } catch {
    // Keep in-memory copy if tables aren't initialized yet
  }
}

async function loadEffectivePosOpsStore(): Promise<{
  store: StoredPosOpsData;
  db: SupabaseClient<Database> | null;
}> {
  if (!hasSupabaseAdminEnv()) {
    return { store: getInMemoryPosOpsStore(), db: null };
  }
  try {
    const db = await admin();
    const store = await readPosOpsStore(db);
    return { store, db };
  } catch {
    return { store: getInMemoryPosOpsStore(), db: null };
  }
}

async function persistEffectivePosOpsStore(
  store: StoredPosOpsData,
  db: SupabaseClient<Database> | null,
): Promise<void> {
  hydrateInMemoryPosOpsStore(store);
  if (db) {
    await writePosOpsStore(db, store);
  }
}

export async function readPublicPosOpsState(): Promise<{
  managerPins: PublicManagerPin[];
  auditLogs: PosAuditLogEntry[];
}> {
  const { store } = await loadEffectivePosOpsStore();
  return {
    managerPins: store.managerPins.map(toPublicManagerPin),
    auditLogs: store.auditLogs.map((entry) => ({ ...entry })),
  };
}

export async function savePosManagerPin(input: {
  name: string;
  pin: string;
  id?: string | undefined;
}): Promise<{ ok: true; managerPin: PublicManagerPin } | { ok: false; reason: string }> {
  const created = createManagerPinRecord(input);
  if (!created.ok) return created;
  const { store, db } = await loadEffectivePosOpsStore();
  const idx = store.managerPins.findIndex((p) => p.id === created.record.id);
  if (idx >= 0) {
    store.managerPins[idx] = created.record;
  } else {
    store.managerPins.push(created.record);
  }
  await persistEffectivePosOpsStore(store, db);
  return { ok: true, managerPin: toPublicManagerPin(created.record) };
}

export async function deletePosManagerPin(id: string): Promise<{ ok: true }> {
  const { store, db } = await loadEffectivePosOpsStore();
  store.managerPins = store.managerPins.filter((p) => p.id !== id);
  await persistEffectivePosOpsStore(store, db);
  return { ok: true };
}

export async function authorizePosPinOverride(input: {
  pin: string;
  action: PosRestrictedAction;
  reason: string;
  cashierOnDuty: string;
  orderId?: string | undefined;
  orderNumber?: number | undefined;
  amount?: number | undefined;
  details?: string | undefined;
}): Promise<
  | { ok: true; approvingManager: string; log: PosAuditLogEntry }
  | { ok: false; needsPinSetup?: boolean; reason: string }
> {
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    return { ok: false, reason: "Select or enter a reason for this restricted action." };
  }
  const { store, db } = await loadEffectivePosOpsStore();
  const checked = verifyManagerPinAgainstStore(store, input.pin);
  if (!checked.ok) {
    return checked;
  }
  const log = appendPosAuditLog(store, {
    action: input.action,
    actionLabel: buildAuditActionLabel({
      action: input.action,
      orderNumber: input.orderNumber,
      amount: input.amount,
      details: input.details,
    }),
    cashierOnDuty: input.cashierOnDuty.trim() || "Cashier",
    approvingManager: checked.manager.name,
    reason: cleanReason,
    orderId: input.orderId,
    orderNumber: input.orderNumber,
    amount: input.amount,
  });
  await persistEffectivePosOpsStore(store, db);
  return {
    ok: true,
    approvingManager: checked.manager.name,
    log,
  };
}

export async function recordOwnerPosAuditLog(input: {
  action: PosRestrictedAction;
  reason: string;
  approvingManager?: string | undefined;
  cashierOnDuty?: string | undefined;
  orderId?: string | undefined;
  orderNumber?: number | undefined;
  amount?: number | undefined;
  details?: string | undefined;
}): Promise<PosAuditLogEntry> {
  const { store, db } = await loadEffectivePosOpsStore();
  const log = appendPosAuditLog(store, {
    action: input.action,
    actionLabel: buildAuditActionLabel({
      action: input.action,
      orderNumber: input.orderNumber,
      amount: input.amount,
      details: input.details,
    }),
    cashierOnDuty: input.cashierOnDuty?.trim() || "Manager / Owner",
    approvingManager: input.approvingManager?.trim() || "Manager / Owner",
    reason: input.reason.trim() || "Owner action",
    orderId: input.orderId,
    orderNumber: input.orderNumber,
    amount: input.amount,
  });
  await persistEffectivePosOpsStore(store, db);
  return log;
}

export async function submitReviewClaim(
  input: SubmitReviewClaimInput,
): Promise<{ ok: true; claim: ReviewRewardClaim } | { ok: false; reason: string }> {
  if (!hasSupabaseAdminEnv()) return mockSubmitReviewRewardClaim(input);
  try {
    const db = await admin();
    const { data: extRow, error: readErr } = await db
      .from("menu_items")
      .select("image")
      .eq("id", SYSTEM_SETTINGS_ITEM_ID)
      .maybeSingle();
    if (readErr) throw readErr;

    const existingExt = parseExtendedCafeSettings(extRow?.image);
    const rules = resolveReviewRewardsSettings(existingExt.reviewRewards);
    const effectiveRules =
      rules.requireExistingCustomer || rules.requireOrderOrPin
        ? { ...rules, requirePhone: true }
        : rules;
    const existingClaims = existingExt.reviewRewardClaims ?? [];
    const existingLedger = existingExt.reviewRewardLedger ?? [];
    const eligibility = checkReviewClaimEligibility({
      kind: input.kind,
      customerName: input.customerName,
      customerPhone: input.customerPhone,
      handle: input.handle,
      rules: effectiveRules,
      claims: existingClaims,
      ledger: existingLedger,
    });
    if (!eligibility.ok) {
      return eligibility;
    }

    const normalizedPhone = eligibility.normalizedPhone;
    let verifiedCustomer = false;
    let matchedCustomerName: string | undefined;
    let verifiedOrderNumber: number | undefined;
    let verificationMethod: "order_number" | "pin" | "record" | undefined;

    const shouldVerifyDb =
      Boolean(normalizedPhone) &&
      (rules.requireExistingCustomer ||
        rules.requireOrderOrPin ||
        input.orderNumber !== undefined ||
        Boolean(input.pin?.trim()));

    if (shouldVerifyDb && normalizedPhone) {
      const phoneDigitsMatch = (raw?: string | null) => {
        if (!raw) return false;
        const norm = normalizePhilippineMobile(raw);
        return norm === normalizedPhone || normalizePhoneDigits(raw) === normalizedPhone;
      };

      const [loyaltyStore, orderRowsRes] = await Promise.all([
        readLoyaltyStore(db),
        db
          .from("orders")
          .select("number, status, customer_name, customer_phone")
          .not("customer_phone", "is", null)
          .order("placed_at", { ascending: false })
          .limit(500),
      ]);
      if (orderRowsRes.error) throw orderRowsRes.error;

      const member = loyaltyStore.customers.find(
        (c) => !isUnlinkedMemberKey(c.phone) && phoneDigitsMatch(c.phone),
      );
      const validOrders = (orderRowsRes.data ?? []).filter(
        (row) => !isExcludedStatus(row.status) && phoneDigitsMatch(row.customer_phone),
      );

      if (member) {
        verifiedCustomer = true;
        matchedCustomerName = member.name;
      } else if (validOrders.length > 0) {
        verifiedCustomer = true;
        matchedCustomerName = validOrders[0]?.customer_name ?? undefined;
      }

      let verifiedByOrder = false;
      let verifiedByPin = false;

      if (input.orderNumber !== undefined) {
        let matchedOrder = validOrders.find((row) => row.number === input.orderNumber);
        if (!matchedOrder) {
          const { data: specificOrder, error: specificErr } = await db
            .from("orders")
            .select("number, status, customer_name, customer_phone")
            .eq("number", input.orderNumber)
            .maybeSingle();
          if (specificErr) throw specificErr;
          if (
            specificOrder &&
            !isExcludedStatus(specificOrder.status) &&
            phoneDigitsMatch(specificOrder.customer_phone)
          ) {
            matchedOrder = specificOrder;
          }
        }
        if (!matchedOrder) {
          return {
            ok: false,
            reason:
              "Order number was not found for this mobile number. Check your receipt and try again.",
          };
        }
        verifiedByOrder = true;
        verifiedOrderNumber = matchedOrder.number;
        verifiedCustomer = true;
        if (!matchedCustomerName && matchedOrder.customer_name) {
          matchedCustomerName = matchedOrder.customer_name;
        }
      }

      if (input.pin !== undefined && input.pin.trim() !== "") {
        const rec =
          loyaltyStore.pinRecords[normalizedPhone] ??
          (member ? loyaltyStore.pinRecords[normalizeLoyaltyKey(member.phone)] : undefined);
        if (!rec?.hash) {
          return {
            ok: false,
            reason:
              "No rewards PIN is set for this mobile number yet. Enter a recent order number instead.",
          };
        }
        if (!verifyPinMatch(rec, input.pin.trim())) {
          return { ok: false, reason: "Incorrect rewards PIN. Please try again." };
        }
        verifiedByPin = true;
        verifiedCustomer = true;
      }

      if (rules.requireOrderOrPin && !verifiedByOrder && !verifiedByPin) {
        return {
          ok: false,
          reason: "Enter a matching order number or your 4-digit rewards PIN to verify your claim.",
        };
      }

      if (rules.requireExistingCustomer && !verifiedCustomer) {
        return {
          ok: false,
          reason:
            "Only existing customers with a previous order or rewards record for this mobile number can submit claims.",
        };
      }

      if (verifiedByPin) verificationMethod = "pin";
      else if (verifiedByOrder) verificationMethod = "order_number";
      else if (verifiedCustomer) verificationMethod = "record";
    }

    const points = calcReviewRewardPoints(input.kind, rules, {
      completedFollow: input.completedFollow,
      completedLike: input.completedLike,
    });
    const claim: ReviewRewardClaim = {
      id: `${input.kind}-${randomBytes(4).toString("hex")}`,
      kind: input.kind,
      customerName: input.customerName.trim(),
      ...(normalizedPhone ? { customerPhone: normalizedPhone } : {}),
      createdAt: new Date().toISOString(),
      status: "pending",
      points,
      pointsCredited: false,
      ...(input.rating !== undefined ? { rating: input.rating } : {}),
      ...(input.itemName ? { itemName: input.itemName } : {}),
      ...(input.comment ? { comment: input.comment } : {}),
      ...(input.tags && input.tags.length > 0 ? { tags: input.tags } : {}),
      ...(input.handle ? { handle: input.handle } : {}),
      ...(input.completedFollow !== undefined ? { completedFollow: input.completedFollow } : {}),
      ...(input.completedLike !== undefined ? { completedLike: input.completedLike } : {}),
      ...(input.screenshotDataUrl ? { screenshotDataUrl: input.screenshotDataUrl } : {}),
      ...(input.screenshotName ? { screenshotName: input.screenshotName } : {}),
      ...(verifiedCustomer ? { verifiedCustomer: true } : {}),
      ...(matchedCustomerName ? { matchedCustomerName } : {}),
      ...(verifiedOrderNumber !== undefined ? { verifiedOrderNumber } : {}),
      ...(verificationMethod ? { verificationMethod } : {}),
    };

    const nextExt: ExtendedCafeSettings = {
      ...existingExt,
      reviewRewards: rules,
      reviewRewardClaims: [claim, ...existingClaims].slice(0, 200),
      ...(existingLedger.length > 0 ? { reviewRewardLedger: existingLedger } : {}),
    };
    const { error: writeErr } = await db.from("menu_items").upsert(
      {
        id: SYSTEM_SETTINGS_ITEM_ID,
        name: SYSTEM_SETTINGS_ITEM_ID,
        category: "Coffee",
        price: 0,
        image: serializeExtendedCafeSettings(nextExt),
        online: false,
        sort: -9999,
      },
      { onConflict: "id" },
    );
    if (writeErr) throw writeErr;
    return { ok: true, claim };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return mockSubmitReviewRewardClaim(input);
    }
    throw err;
  }
}

export async function moderateReviewClaim(input: {
  id: string;
  action: "approve" | "reject" | "delete";
  staffNote?: string | undefined;
}): Promise<
  | {
      ok: true;
      claims: ReviewRewardClaim[];
      creditedCustomer: LoyaltyCustomer | null;
    }
  | { ok: false; reason: string }
> {
  if (!hasSupabaseAdminEnv()) return mockModerateReviewRewardClaim(input);
  try {
    const db = await admin();
    const { data: extRow, error: readErr } = await db
      .from("menu_items")
      .select("image")
      .eq("id", SYSTEM_SETTINGS_ITEM_ID)
      .maybeSingle();
    if (readErr) throw readErr;

    const existingExt = parseExtendedCafeSettings(extRow?.image);
    const rules = resolveReviewRewardsSettings(existingExt.reviewRewards);
    const existing = existingExt.reviewRewardClaims ?? [];
    let ledger = existingExt.reviewRewardLedger ?? [];
    const target = existing.find((c) => c.id === input.id);
    if (!target) {
      return { ok: false, reason: "Claim not found." };
    }

    if (input.action === "delete") {
      const nextClaims = existing.filter((c) => c.id !== input.id);
      const { error: writeErr } = await db.from("menu_items").upsert(
        {
          id: SYSTEM_SETTINGS_ITEM_ID,
          name: SYSTEM_SETTINGS_ITEM_ID,
          category: "Coffee",
          price: 0,
          image: serializeExtendedCafeSettings({
            ...existingExt,
            reviewRewardClaims: nextClaims,
            ...(ledger.length > 0 ? { reviewRewardLedger: ledger } : {}),
          }),
          online: false,
          sort: -9999,
        },
        { onConflict: "id" },
      );
      if (writeErr) throw writeErr;
      return { ok: true, claims: nextClaims, creditedCustomer: null };
    }

    let approvedIdentityKeys: string[] = [];
    if (input.action === "approve" && !target.pointsCredited) {
      const check = checkReviewClaimEligibility({
        kind: target.kind,
        customerName: target.customerName,
        customerPhone: target.customerPhone,
        handle: target.handle,
        rules: { ...rules, enabled: true, requirePhone: false },
        claims: existing,
        ledger,
        excludeClaimId: target.id,
        ignorePending: true,
      });
      if (!check.ok) {
        return check;
      }
      approvedIdentityKeys = check.identityKeys;
    }

    let creditedCustomer: LoyaltyCustomer | null = null;
    const shouldCredit = input.action === "approve" && !target.pointsCredited && target.points > 0;
    if (shouldCredit) {
      const res = await adjustLoyalty({
        phone: target.customerPhone,
        name: target.customerName,
        pointsDelta: target.points,
      });
      if (res.ok) creditedCustomer = res.customer;
    }

    const nowIso = new Date().toISOString();
    if (input.action === "approve" && approvedIdentityKeys.length > 0) {
      const newEntries = approvedIdentityKeys.map((key) => ({
        key,
        kind: target.kind,
        at: nowIso,
      }));
      ledger = [...newEntries, ...ledger].slice(0, 2000);
    }

    const nextClaims: ReviewRewardClaim[] = existing.map((c) => {
      if (c.id !== input.id) return c;
      if (input.action === "approve") {
        const { staffNote: _removed, ...rest } = c;
        return {
          ...rest,
          status: "approved",
          pointsCredited: c.pointsCredited || shouldCredit || c.points === 0,
          reviewedAt: nowIso,
        };
      }
      const cleanNote = input.staffNote?.trim();
      return {
        ...c,
        status: "rejected",
        reviewedAt: nowIso,
        ...(cleanNote ? { staffNote: cleanNote } : {}),
      };
    });

    const { error: writeErr } = await db.from("menu_items").upsert(
      {
        id: SYSTEM_SETTINGS_ITEM_ID,
        name: SYSTEM_SETTINGS_ITEM_ID,
        category: "Coffee",
        price: 0,
        image: serializeExtendedCafeSettings({
          ...existingExt,
          reviewRewards: existingExt.reviewRewards ?? { ...DEFAULT_REVIEW_REWARDS_SETTINGS },
          reviewRewardClaims: nextClaims,
          ...(ledger.length > 0 ? { reviewRewardLedger: ledger } : {}),
        }),
        online: false,
        sort: -9999,
      },
      { onConflict: "id" },
    );
    if (writeErr) throw writeErr;
    return { ok: true, claims: nextClaims, creditedCustomer };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return mockModerateReviewRewardClaim(input);
    }
    throw err;
  }
}

export async function estimateDeliveryQuote(input: {
  address: string;
  lat?: number | undefined;
  lng?: number | undefined;
  itemsSubtotal: number;
  vehicleType?: LalamoveVehicleType | undefined;
}): Promise<{
  ok: true;
  fee: number;
  freeApplied: boolean;
  paidToRider: boolean;
  source: "lalamove_api" | "store_flat" | "customer_pays_rider";
  vehicleType: LalamoveVehicleType;
  quotationId?: string | undefined;
}> {
  const shop = await readShop();
  const settings = resolveDeliverySettings(shop.delivery);
  const vehicleType = input.vehicleType ?? settings.vehicleType;
  const apiStatus = getLalamoveConfigStatus();

  if (
    settings.feeMode === "lalamove_api" &&
    apiStatus.configured &&
    settings.pickupLat != null &&
    settings.pickupLng != null &&
    input.lat != null &&
    input.lng != null
  ) {
    const quoteRes = await requestLalamoveQuotation({
      vehicleType,
      pickup: {
        address: settings.pickupAddress || shop.cafeName,
        lat: settings.pickupLat,
        lng: settings.pickupLng,
      },
      dropoff: {
        address: input.address.trim(),
        lat: input.lat,
        lng: input.lng,
      },
    });
    if (quoteRes.ok) {
      const resolved = resolveOrderDeliveryFee({
        settings,
        itemsSubtotal: input.itemsSubtotal,
        quotedFee: quoteRes.quote.fee,
      });
      return {
        ok: true,
        fee: resolved.fee,
        freeApplied: resolved.freeApplied,
        paidToRider: resolved.paidToRider,
        source: "lalamove_api",
        vehicleType,
        quotationId: quoteRes.quote.quotationId,
      };
    }
  }

  const resolved = resolveOrderDeliveryFee({
    settings,
    itemsSubtotal: input.itemsSubtotal,
  });
  return {
    ok: true,
    fee: resolved.fee,
    freeApplied: resolved.freeApplied,
    paidToRider: resolved.paidToRider,
    source: resolved.paidToRider ? "customer_pays_rider" : "store_flat",
    vehicleType,
  };
}

export async function updateOrderDeliveryRecord(input: {
  orderId: string;
  status?: DeliveryDispatchStatus | undefined;
  shareLink?: string | null | undefined;
  driverName?: string | null | undefined;
  driverPhone?: string | null | undefined;
  driverPlate?: string | null | undefined;
  lalamoveOrderId?: string | null | undefined;
  quotationId?: string | null | undefined;
  fee?: number | undefined;
}): Promise<{ ok: true; delivery: OrderDeliveryInfo } | { ok: false; reason: string }> {
  if (!hasSupabaseAdminEnv()) {
    return mockUpdateOrderDelivery(input);
  }
  try {
    const db = await admin();
    const deliveryMap = await readDeliveryOrders(db);
    const existing = deliveryMap[input.orderId];
    if (!existing) {
      return { ok: false, reason: "Delivery details were not found for this order." };
    }
    const safeLink =
      input.shareLink === undefined
        ? existing.shareLink
        : input.shareLink === null || !input.shareLink.trim()
          ? undefined
          : (sanitizeHttpUrl(input.shareLink) ?? undefined);

    const nowIso = new Date().toISOString();
    const nextStatus = input.status ?? existing.status;
    const next: OrderDeliveryInfo = {
      ...existing,
      status: nextStatus,
      shareLink: safeLink,
      driverName:
        input.driverName === undefined
          ? existing.driverName
          : input.driverName?.trim() || undefined,
      driverPhone:
        input.driverPhone === undefined
          ? existing.driverPhone
          : input.driverPhone?.trim() || undefined,
      driverPlate:
        input.driverPlate === undefined
          ? existing.driverPlate
          : input.driverPlate?.trim() || undefined,
      lalamoveOrderId:
        input.lalamoveOrderId === undefined
          ? existing.lalamoveOrderId
          : input.lalamoveOrderId?.trim() || undefined,
      quotationId:
        input.quotationId === undefined
          ? existing.quotationId
          : input.quotationId?.trim() || undefined,
      fee:
        typeof input.fee === "number" && Number.isFinite(input.fee) && input.fee >= 0
          ? Math.round(input.fee)
          : existing.fee,
      bookedAt: existing.bookedAt ?? (nextStatus !== "pending_booking" ? nowIso : undefined),
      updatedAt: nowIso,
    };
    deliveryMap[input.orderId] = next;
    await writeDeliveryOrders(db, deliveryMap);
    return { ok: true, delivery: next };
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return mockUpdateOrderDelivery(input);
    }
    throw err;
  }
}

export async function dispatchOrderWithLalamove(input: {
  orderId: string;
  vehicleType?: LalamoveVehicleType | undefined;
}): Promise<{ ok: true; delivery: OrderDeliveryInfo } | { ok: false; reason: string }> {
  const cafe = await readCafe();
  const sale = cafe.sales.find((s) => s.id === input.orderId);
  if (!sale) return { ok: false, reason: "Order not found." };
  if (!sale.delivery) return { ok: false, reason: "This order is a counter pickup order." };

  const settings = resolveDeliverySettings(cafe.settings.delivery);
  if (!getLalamoveConfigStatus().configured) {
    return {
      ok: false,
      reason:
        "Lalamove API keys are not configured on the server yet. Copy the booking details to book in Lalamove directly, or add LALAMOVE_API_KEY and LALAMOVE_API_SECRET.",
    };
  }
  if (settings.pickupLat == null || settings.pickupLng == null) {
    return {
      ok: false,
      reason:
        "Add your store pickup latitude and longitude in Settings → Delivery Partner before booking via Lalamove API.",
    };
  }
  if (sale.delivery.lat == null || sale.delivery.lng == null) {
    return {
      ok: false,
      reason:
        "This order doesn't have pinned GPS coordinates from the customer. Copy the booking details and book in the Lalamove app/web instead.",
    };
  }

  const vehicleType = input.vehicleType ?? sale.delivery.vehicleType ?? settings.vehicleType;
  const quoteRes = await requestLalamoveQuotation({
    vehicleType,
    pickup: {
      address: settings.pickupAddress || cafe.settings.cafeName,
      lat: settings.pickupLat,
      lng: settings.pickupLng,
    },
    dropoff: {
      address: sale.delivery.address,
      lat: sale.delivery.lat,
      lng: sale.delivery.lng,
    },
  });
  if (!quoteRes.ok) return quoteRes;

  const bookRes = await createLalamoveOrder({
    quotationId: quoteRes.quote.quotationId,
    pickupStopId: quoteRes.quote.pickupStopId,
    dropoffStopId: quoteRes.quote.dropoffStopId,
    senderName: settings.pickupContactName || cafe.settings.cafeName,
    senderPhone: settings.pickupContactPhone || cafe.settings.gcashNumber || "",
    recipientName: sale.customer || "Customer",
    recipientPhone: sale.phone || "",
    dropoffRemarks: [sale.delivery.landmark, sale.delivery.notes].filter(Boolean).join(" · "),
    orderNumber: sale.number,
  });
  if (!bookRes.ok) return bookRes;

  return updateOrderDeliveryRecord({
    orderId: sale.id,
    status: bookRes.status,
    lalamoveOrderId: bookRes.orderId,
    quotationId: quoteRes.quote.quotationId,
    shareLink: bookRes.shareLink ?? null,
    fee: bookRes.fee ?? quoteRes.quote.fee,
  });
}

export async function refreshOrderLalamoveStatus(
  orderId: string,
): Promise<{ ok: true; delivery: OrderDeliveryInfo } | { ok: false; reason: string }> {
  const cafe = await readCafe();
  const sale = cafe.sales.find((s) => s.id === orderId);
  if (!sale?.delivery?.lalamoveOrderId) {
    return { ok: false, reason: "No Lalamove API order ID is linked to this order yet." };
  }
  const statusRes = await getLalamoveOrderStatus(sale.delivery.lalamoveOrderId);
  if (!statusRes.ok) return statusRes;

  return updateOrderDeliveryRecord({
    orderId,
    status: statusRes.status,
    shareLink: statusRes.shareLink ?? sale.delivery.shareLink ?? null,
    driverName: statusRes.driverName ?? sale.delivery.driverName ?? null,
    driverPhone: statusRes.driverPhone ?? sale.delivery.driverPhone ?? null,
    driverPlate: statusRes.driverPlate ?? sale.delivery.driverPlate ?? null,
  });
}
