// In-memory seeded cafe store used when Supabase env vars are not configured (e.g. local/AI Studio preview).
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";

import {
  resolveDeliverySettings,
  resolveOrderDeliveryFee,
  type DeliveryDispatchStatus,
  type DeliveryOrderRequestInput,
  type OrderDeliveryInfo,
} from "./delivery";
import {
  DEFAULT_FEATURED_BANNER,
  DEFAULT_GCASH_NUMBER,
  DEFAULT_HOME_CONTENT,
  DEFAULT_LOYALTY_SETTINGS,
  DEFAULT_PRESET_PROMOS,
  DEFAULT_REVIEW_REWARDS_SETTINGS,
  MAX_STORED_ORDER_ORIGINS,
  MAX_STORED_VISITS,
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
  isUnlinkedMemberKey,
  isValidPin,
  makeUnlinkedMemberKey,
  normalizeLoyaltyKey,
  normalizePhilippineMobile,
  normalizePhoneDigits,
  normalizePromoCode,
  resolveItemCategories,
  resolveItemDescription,
  resolveMenuCategories,
  resolveOrderLineUnitPrice,
  resolvePaymentMethods,
  resolveReviewRewardsSettings,
  rewardsAvailable,
  sanitizeHttpUrl,
  toPublicCustomerReviews,
  validatePhilippineMobile,
  type CafeSettings,
  type CafeSnapshot,
  type GcashPaymentNotice,
  type Ingredient,
  type LoyaltyCustomer,
  type MenuItem,
  type OrderInput,
  type OrderOriginEvent,
  type OrderStatus,
  type Payment,
  type PlacedOrder,
  type PreviousOrder,
  type Promotion,
  type ReviewRewardClaim,
  type ReviewRewardTaskKind,
  type Sale,
  type SaleLine,
  type Shop,
  type StoredWebAnalytics,
  type WebVisitEvent,
} from "./shop";
import {
  buildDefaultHistoricalSales,
  buildHistoricalRewardCustomers,
  buildImportedSale,
  needsHistoricalRewardSync,
  type ImportedSaleRecord,
} from "./historical-sales";

interface PinRecord {
  salt: string;
  hash: string;
  claimCode?: string | undefined;
  claimCodeExpiresAt?: string | undefined;
}

interface MockCafeState {
  settings: CafeSettings;
  ingredients: Ingredient[];
  items: MenuItem[];
  sales: Sale[];
  customers: LoyaltyCustomer[];
  pinRecords: Record<string, PinRecord>;
  webAnalytics: StoredWebAnalytics;
  nextNumber: number;
}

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

function verifyPinMatch(record: PinRecord, candidate: string): boolean {
  if (!isValidPin(candidate)) return false;
  const hashed = hashPin(candidate, record.salt);
  return safeHexEqual(record.hash, hashed);
}

function activeClaimCode(record: PinRecord | undefined, now = Date.now()): string | null {
  if (!record?.claimCode || !record.claimCodeExpiresAt) return null;
  if (Date.parse(record.claimCodeExpiresAt) <= now) return null;
  return record.claimCode;
}

function toPublicCustomer(state: MockCafeState, c: LoyaltyCustomer): LoyaltyCustomer {
  const rec = state.pinRecords[c.phone];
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

const GLOBAL_KEY = "__roxpresso_mock_store__";

function seedIngredients(): Ingredient[] {
  return [
    {
      id: "beans",
      name: "Espresso beans",
      unit: "g",
      packSize: 1000,
      packCost: 850,
      stock: 2400,
      lowAt: 500,
    },
    {
      id: "milk",
      name: "Fresh milk",
      unit: "ml",
      packSize: 1000,
      packCost: 98,
      stock: 9000,
      lowAt: 3000,
    },
    {
      id: "condensed",
      name: "Condensed milk",
      unit: "ml",
      packSize: 300,
      packCost: 62,
      stock: 1500,
      lowAt: 600,
    },
    {
      id: "ube",
      name: "Ube syrup",
      unit: "ml",
      packSize: 750,
      packCost: 320,
      stock: 440,
      lowAt: 500,
    },
    {
      id: "caramel",
      name: "Caramel sauce",
      unit: "ml",
      packSize: 1000,
      packCost: 410,
      stock: 1800,
      lowAt: 400,
    },
    {
      id: "matcha",
      name: "Matcha powder",
      unit: "g",
      packSize: 100,
      packCost: 480,
      stock: 64,
      lowAt: 30,
    },
    {
      id: "hotcup",
      name: "Hot cups, 12 oz",
      unit: "pc",
      packSize: 50,
      packCost: 175,
      stock: 140,
      lowAt: 50,
    },
    {
      id: "coldcup",
      name: "Cold cups, 16 oz",
      unit: "pc",
      packSize: 50,
      packCost: 160,
      stock: 35,
      lowAt: 50,
    },
    {
      id: "ensaymada",
      name: "Ensaymada",
      unit: "pc",
      packSize: 12,
      packCost: 420,
      stock: 9,
      lowAt: 4,
    },
    {
      id: "bananabread",
      name: "Banana bread slices",
      unit: "pc",
      packSize: 10,
      packCost: 380,
      stock: 6,
      lowAt: 3,
    },
    {
      id: "cookie",
      name: "Chocolate cookies",
      unit: "pc",
      packSize: 12,
      packCost: 360,
      stock: 2,
      lowAt: 4,
    },
  ];
}

function seedItems(): MenuItem[] {
  return [
    {
      id: "spanish-latte",
      name: "Spanish Latte",
      category: "Coffee",
      price: 150,
      image: "spanish-latte",
      online: true,
      recipe: [
        { ingredientId: "beans", qty: 18 },
        { ingredientId: "milk", qty: 180 },
        { ingredientId: "condensed", qty: 30 },
        { ingredientId: "hotcup", qty: 1 },
      ],
    },
    {
      id: "americano",
      name: "Americano",
      category: "Coffee",
      price: 110,
      image: "americano",
      online: true,
      recipe: [
        { ingredientId: "beans", qty: 18 },
        { ingredientId: "hotcup", qty: 1 },
      ],
    },
    {
      id: "caramel-macchiato",
      name: "Iced Caramel Macchiato",
      category: "Coffee",
      price: 170,
      image: "caramel-macchiato",
      online: true,
      recipe: [
        { ingredientId: "beans", qty: 18 },
        { ingredientId: "milk", qty: 200 },
        { ingredientId: "caramel", qty: 25 },
        { ingredientId: "coldcup", qty: 1 },
      ],
    },
    {
      id: "ube-latte",
      name: "Iced Ube Latte",
      category: "Not coffee",
      price: 125,
      image: "ube-latte",
      online: true,
      recipe: [
        { ingredientId: "milk", qty: 200 },
        { ingredientId: "ube", qty: 40 },
        { ingredientId: "coldcup", qty: 1 },
      ],
    },
    {
      id: "matcha-latte",
      name: "Iced Matcha Latte",
      category: "Not coffee",
      price: 180,
      image: "matcha-latte",
      online: true,
      recipe: [
        { ingredientId: "matcha", qty: 4 },
        { ingredientId: "milk", qty: 220 },
        { ingredientId: "coldcup", qty: 1 },
      ],
    },
    {
      id: "ensaymada",
      name: "Ensaymada",
      category: "Pastry",
      price: 85,
      image: "ensaymada",
      online: true,
      recipe: [{ ingredientId: "ensaymada", qty: 1 }],
    },
    {
      id: "banana-bread",
      name: "Banana Bread",
      category: "Pastry",
      price: 95,
      image: "banana-bread",
      online: false,
      recipe: [{ ingredientId: "bananabread", qty: 1 }],
    },
    {
      id: "choc-cookie",
      name: "Chocolate Cookie",
      category: "Pastry",
      price: 75,
      image: "choc-cookie",
      online: true,
      recipe: [{ ingredientId: "cookie", qty: 1 }],
    },
  ];
}

function createSeededState(now = Date.now(), includeInitialSales = true): MockCafeState {
  const ingredients = seedIngredients();
  const items = seedItems();
  const initialSales = includeInitialSales ? buildDefaultHistoricalSales(1001) : [];

  const sampleCustomers: LoyaltyCustomer[] = [
    {
      phone: "09171234567",
      name: "Bea Santos",
      stamps: 6,
      points: 85,
      lifetimeVisits: 6,
      rewardsEarned: 0,
      rewardsRedeemed: 0,
      updatedAt: new Date(now - 3_600_000).toISOString(),
    },
    {
      phone: "09185550199",
      name: "Migs Dela Cruz",
      stamps: 8,
      points: 120,
      lifetimeVisits: 9,
      rewardsEarned: 1,
      rewardsRedeemed: 0,
      updatedAt: new Date(now - 7_200_000).toISOString(),
    },
    {
      phone: "09207778899",
      name: "Carla Reyes",
      stamps: 3,
      points: 45,
      lifetimeVisits: 3,
      rewardsEarned: 0,
      rewardsRedeemed: 0,
      updatedAt: new Date(now - 86_400_000).toISOString(),
    },
  ];
  const initialCustomers = includeInitialSales
    ? [...buildHistoricalRewardCustomers(DEFAULT_LOYALTY_SETTINGS), ...sampleCustomers]
    : sampleCustomers;

  return {
    settings: {
      cafeName: "Roxpresso",
      currency: "₱",
      shopOpen: true,
      gcashNumber: DEFAULT_GCASH_NUMBER,
      gcashName: "Roxpresso",
      gcashQrDataUrl: null,
      gcashPaymentUrl: null,
      targetFoodCost: 0.3,
      examples: true,
      logoDataUrl: null,
      faviconDataUrl: null,
      logoSize: "medium",
      menuSize: "regular",
      loyalty: { ...DEFAULT_LOYALTY_SETTINGS },
      featuredBanner: { ...DEFAULT_FEATURED_BANNER },
      homeContent: { ...DEFAULT_HOME_CONTENT },
    },
    ingredients,
    items,
    sales: initialSales,
    customers: initialCustomers,
    pinRecords: {},
    webAnalytics: emptyStoredWebAnalytics(),
    nextNumber: 1001 + initialSales.length,
  };
}

function getStore(): MockCafeState {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = createSeededState();
  }
  const store = g[GLOBAL_KEY] as MockCafeState;
  if (!Array.isArray(store.customers)) store.customers = [];
  if (!store.pinRecords || typeof store.pinRecords !== "object") store.pinRecords = {};
  if (!store.webAnalytics || !Array.isArray(store.webAnalytics.visits)) {
    store.webAnalytics = emptyStoredWebAnalytics();
  }
  if (!store.settings.loyalty) store.settings.loyalty = { ...DEFAULT_LOYALTY_SETTINGS };
  if (!store.settings.featuredBanner) {
    store.settings.featuredBanner = { ...DEFAULT_FEATURED_BANNER };
  }
  if (!store.settings.homeContent) {
    store.settings.homeContent = { ...DEFAULT_HOME_CONTENT };
  }
  return store;
}

function uniqueUnlinkedKey(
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

function upsertCustomer(
  state: MockCafeState,
  rawPhone: string,
  name?: string,
  allowUnlinked = false,
): LoyaltyCustomer | null {
  const trimmedPhone = rawPhone.trim();
  const cleanName = name?.trim() ?? "";

  if (allowUnlinked && (!trimmedPhone || isUnlinkedMemberKey(trimmedPhone))) {
    if (isUnlinkedMemberKey(trimmedPhone)) {
      const key = normalizeLoyaltyKey(trimmedPhone);
      const existing = state.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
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
      state.customers.push(created);
      return created;
    }
    if (!cleanName) return null;
    const lowerName = cleanName.toLowerCase();
    const existingByName = state.customers.find(
      (c) => isUnlinkedMemberKey(c.phone) && c.name.trim().toLowerCase() === lowerName,
    );
    if (existingByName) return existingByName;
    const key = uniqueUnlinkedKey(state.customers, cleanName);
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
    state.customers.push(created);
    return created;
  }

  const phone = normalizePhoneDigits(rawPhone);
  if (phone.length < 7) return null;
  let customer = state.customers.find((c) => normalizePhoneDigits(c.phone) === phone);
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
    state.customers.push(customer);
  } else {
    if (customer.phone !== phone) {
      if (state.pinRecords[customer.phone] && !state.pinRecords[phone]) {
        state.pinRecords[phone] = state.pinRecords[customer.phone]!;
        delete state.pinRecords[customer.phone];
      }
      customer.phone = phone;
    }
    if (cleanName && (!customer.name || customer.name === "Customer")) {
      customer.name = cleanName;
    }
  }
  return customer;
}

function awardLoyaltyForSale(state: MockCafeState, sale: Sale): void {
  const loyalty = state.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS;
  if (sale.source !== "online") return;
  if (!loyalty.enabled || !sale.phone || sale.rewardAwarded || sale.rewardRedeemed) return;
  if (isExcludedStatus(sale.status)) return;
  const customer = upsertCustomer(state, sale.phone, sale.customer);
  if (!customer) return;
  const earnedStamps = calcStampsEarned(sale.lines, loyalty.stampRule);
  const earnedPoints = calcPointsEarned(sale.total, loyalty.pointsPerPeso);
  customer.stamps += earnedStamps;
  customer.points += earnedPoints;
  customer.lifetimeVisits += 1;
  customer.updatedAt = new Date().toISOString();
  sale.rewardAwarded = true;
  sale.rewardCustomerKey = customer.phone;
  sale.rewardEarnedStamps = earnedStamps;
  sale.rewardEarnedPoints = earnedPoints;
}

function reverseLoyaltyForExcludedSale(state: MockCafeState, sale: Sale): void {
  if (sale.rewardReversed) return;
  const hasRedeemed =
    Boolean(sale.rewardRedeemed) ||
    (sale.rewardStampsDeducted ?? 0) > 0 ||
    (sale.rewardPointsDeducted ?? 0) > 0;
  const hasEarned =
    Boolean(sale.rewardAwarded) ||
    (sale.rewardEarnedStamps ?? 0) > 0 ||
    (sale.rewardEarnedPoints ?? 0) > 0;
  if (!hasRedeemed && !hasEarned) return;

  const lookupKey = sale.rewardCustomerKey || sale.phone || "";
  if (!lookupKey) return;
  const key = normalizeLoyaltyKey(lookupKey);
  const customer = state.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
  if (!customer) return;

  const loyalty = state.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS;
  if (hasRedeemed) {
    const refundStamps =
      sale.rewardStampsDeducted ?? (loyalty.mode === "stamps" ? loyalty.stampsNeeded : 0);
    const refundPoints =
      sale.rewardPointsDeducted ?? (loyalty.mode === "points" ? loyalty.pointsToRedeem : 0);
    customer.stamps += refundStamps;
    customer.points += refundPoints;
    customer.rewardsRedeemed = Math.max(0, customer.rewardsRedeemed - 1);
  }
  if (hasEarned) {
    const revStamps = sale.rewardEarnedStamps ?? calcStampsEarned(sale.lines, loyalty.stampRule);
    const revPoints =
      sale.rewardEarnedPoints ?? calcPointsEarned(sale.total, loyalty.pointsPerPeso);
    customer.stamps = Math.max(0, customer.stamps - revStamps);
    customer.points = Math.max(0, customer.points - revPoints);
    customer.lifetimeVisits = Math.max(0, customer.lifetimeVisits - 1);
  }
  customer.updatedAt = new Date().toISOString();
  sale.rewardReversed = true;
}

function redeemLoyaltyReward(
  state: MockCafeState,
  rawPhone: string,
  verificationCode?: string,
): { ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string } {
  const loyalty = state.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS;
  if (!loyalty.enabled) return { ok: false, reason: "Loyalty rewards are currently turned off." };
  const key = normalizeLoyaltyKey(rawPhone);
  const customer = state.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
  if (!customer) return { ok: false, reason: "Customer not found." };
  if (rewardsAvailable(customer, loyalty) <= 0) {
    return { ok: false, reason: "Not enough stamps or points for a free reward yet." };
  }
  const requireCheck = loyalty.requireVerification !== false;
  const rec = state.pinRecords[key];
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
  return { ok: true, customer: toPublicCustomer(state, customer) };
}

function adjustStock(state: MockCafeState, lines: SaleLine[], direction: -1 | 1): void {
  const delta = new Map<string, number>();
  for (const line of lines) {
    const item = state.items.find((i) => i.id === line.itemId);
    if (!item) continue;
    for (const r of item.recipe) {
      delta.set(r.ingredientId, (delta.get(r.ingredientId) ?? 0) + r.qty * line.qty * direction);
    }
  }
  state.ingredients = state.ingredients.map((ing) => {
    const d = delta.get(ing.id);
    if (d === undefined) return ing;
    return { ...ing, stock: Math.max(0, Math.round((ing.stock + d) * 100) / 100) };
  });
}

export function mockReadShop(): Shop {
  const s = getStore();
  const stock = new Map(s.ingredients.map((i) => [i.id, i.stock]));
  return {
    cafeName: s.settings.cafeName,
    currency: s.settings.currency,
    open: s.settings.shopOpen,
    gcashNumber: s.settings.gcashNumber ?? DEFAULT_GCASH_NUMBER,
    gcashName: s.settings.gcashName,
    gcashQrDataUrl: s.settings.gcashQrDataUrl ?? null,
    gcashPaymentUrl: s.settings.gcashPaymentUrl ?? null,
    logoDataUrl: s.settings.logoDataUrl ?? null,
    faviconDataUrl: s.settings.faviconDataUrl ?? null,
    logoSize: s.settings.logoSize ?? "medium",
    menuSize: s.settings.menuSize ?? "regular",
    loyalty: s.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS,
    featuredBanner: s.settings.featuredBanner ?? DEFAULT_FEATURED_BANNER,
    homeContent: s.settings.homeContent ?? DEFAULT_HOME_CONTENT,
    paymentMethods: resolvePaymentMethods(s.settings),
    reviewRewards: resolveReviewRewardsSettings(s.settings.reviewRewards),
    publicReviews: toPublicCustomerReviews(s.settings.reviewRewardClaims),
    delivery: resolveDeliverySettings(s.settings.delivery),
    items: s.items
      .filter((m) => m.online)
      .map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        categories: resolveItemCategories(m, s.settings.homeContent),
        description: resolveItemDescription(m, s.settings.homeContent),
        price: m.price,
        image: m.image ?? null,
        soldOut: m.recipe.some((r) => r.qty > 0 && (stock.get(r.ingredientId) ?? 0) < r.qty),
        drinkOptions: m.drinkOptions,
      })),
  };
}

export function mockPlaceOrder(input: {
  name: string;
  phone: string;
  payment: OrderInput["payment"];
  paymentMethodId?: string | undefined;
  paymentMethod?: string | undefined;
  fulfillment?: "pickup" | "delivery" | undefined;
  delivery?: DeliveryOrderRequestInput | undefined;
  quotedDeliveryFee?: number | undefined;
  lines: OrderInput["lines"];
}): { ok: true; order: PlacedOrder } | { ok: false; reason: string } {
  const s = getStore();
  if (!s.settings.shopOpen) {
    return { ok: false, reason: "We're not taking online orders right now." };
  }
  const deliverySettings = resolveDeliverySettings(s.settings.delivery);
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
  const lines: SaleLine[] = [];
  for (const l of input.lines) {
    const item = s.items.find((m) => m.online && m.id === l.itemId);
    if (!item) {
      return {
        ok: false,
        reason: "Something in your basket is no longer on the menu. Please check it and try again.",
      };
    }
    const unitPrice = resolveOrderLineUnitPrice(item, l.size, l.addons);
    lines.push({
      itemId: item.id,
      name: item.name,
      qty: l.qty,
      price: unitPrice,
      ...(l.size ? { size: l.size } : {}),
      ...(l.addons && l.addons.length > 0 ? { addons: l.addons } : {}),
    });
  }
  const itemsSubtotal = lines.reduce((sum, l) => sum + l.qty * l.price, 0);
  if (
    isDelivery &&
    deliverySettings.minimumOrderAmount > 0 &&
    itemsSubtotal < deliverySettings.minimumOrderAmount
  ) {
    return {
      ok: false,
      reason: `Minimum order for Lalamove delivery is ${s.settings.currency}${deliverySettings.minimumOrderAmount}.`,
    };
  }
  const nowIso = new Date().toISOString();
  const feeBreakdown = isDelivery
    ? resolveOrderDeliveryFee({
        settings: deliverySettings,
        itemsSubtotal,
        quotedFee: input.quotedDeliveryFee,
      })
    : { fee: 0, freeApplied: false, paidToRider: false };
  const total = itemsSubtotal + feeBreakdown.fee;
  const deliveryInfo: OrderDeliveryInfo | undefined =
    isDelivery && input.delivery
      ? {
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
          updatedAt: nowIso,
        }
      : undefined;
  const normalizedPhone = normalizePhilippineMobile(input.phone);
  if (!normalizedPhone) {
    return {
      ok: false,
      reason: "Enter a valid 11-digit Philippine mobile number (e.g. 09171234567).",
    };
  }
  const methodId = input.paymentMethodId?.trim() || undefined;
  const methodName = input.paymentMethod?.trim() || undefined;
  const initialNotice: GcashPaymentNotice | undefined =
    input.payment === "GCash" && (methodId || methodName)
      ? { status: "unpaid", methodId, methodName }
      : undefined;
  const sale: Sale = {
    id: randomUUID(),
    number: s.nextNumber++,
    at: nowIso,
    lines,
    total,
    payment: input.payment,
    paymentMethodId: methodId,
    paymentMethod: methodName,
    source: "online",
    status: "new",
    customer: input.name,
    phone: normalizedPhone,
    statusUpdatedAt: nowIso,
    statusHistory: [{ status: "new", at: nowIso }],
    gcashPayment: initialNotice,
    delivery: deliveryInfo,
  };
  s.sales.push(sale);
  adjustStock(s, lines, -1);
  return {
    ok: true,
    order: {
      id: sale.id,
      number: sale.number,
      at: sale.at,
      total: sale.total,
      payment: sale.payment,
      paymentMethodId: sale.paymentMethodId,
      paymentMethod: sale.paymentMethod,
      status: sale.status,
      statusUpdatedAt: sale.statusUpdatedAt,
      statusHistory: sale.statusHistory,
      gcashPayment: initialNotice,
      delivery: deliveryInfo,
      lines: lines.map((l) => ({
        itemId: l.itemId,
        name: l.name,
        qty: l.qty,
        price: l.price,
        size: l.size,
        addons: l.addons,
      })),
    },
  };
}

export function mockReadOrder(id: string): PlacedOrder | null {
  const s = getStore();
  const sale = s.sales.find((o) => o.id === id && o.source === "online");
  if (!sale) return null;
  const phone = sale.phone ? normalizePhoneDigits(sale.phone) : "";
  const loyaltyCustomer = phone ? (s.customers.find((c) => c.phone === phone) ?? null) : null;
  return {
    id: sale.id,
    number: sale.number,
    at: sale.at,
    total: sale.total,
    payment: sale.payment,
    paymentMethodId: sale.paymentMethodId ?? sale.gcashPayment?.methodId,
    paymentMethod: sale.paymentMethod ?? sale.gcashPayment?.methodName,
    status: sale.status,
    statusNote: sale.statusNote,
    statusUpdatedAt: sale.statusUpdatedAt ?? sale.at,
    statusHistory: sale.statusHistory ?? [{ status: sale.status, at: sale.at }],
    phone: sale.phone,
    rewardAwarded: sale.rewardAwarded,
    rewardRedeemed: sale.rewardRedeemed,
    loyaltyCustomer: loyaltyCustomer ? toPublicCustomer(s, loyaltyCustomer) : null,
    gcashPayment: sale.gcashPayment ? { ...sale.gcashPayment } : undefined,
    delivery: sale.delivery ? { ...sale.delivery } : undefined,
    lines: sale.lines.map((l) => ({
      itemId: l.itemId,
      name: l.name,
      qty: l.qty,
      price: l.price,
      size: l.size,
      addons: l.addons,
    })),
  };
}

export function mockReadGuestPreviousOrders(orderIds: string[]): PreviousOrder[] {
  if (orderIds.length === 0) return [];
  const s = getStore();
  const allowed = new Set(orderIds.map((id) => id.toLowerCase()));
  const shop = mockReadShop();
  return s.sales
    .filter((o) => o.source === "online" && allowed.has(o.id.toLowerCase()))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 10)
    .map((o) =>
      buildPreviousOrderSummary(
        {
          id: o.id,
          number: o.number,
          at: o.at,
          status: o.status,
          payment: o.payment,
          total: o.total,
          lines: o.lines.map((l) => ({
            itemId: l.itemId,
            name: l.name,
            qty: l.qty,
            price: l.price,
            size: l.size,
            addons: l.addons,
          })),
        },
        shop.items,
      ),
    );
}

export function mockReadCafe(): CafeSnapshot {
  const s = getStore();
  return {
    settings: {
      ...s.settings,
      loyalty: s.settings.loyalty ? { ...s.settings.loyalty } : { ...DEFAULT_LOYALTY_SETTINGS },
      featuredBanner: s.settings.featuredBanner
        ? { ...s.settings.featuredBanner }
        : { ...DEFAULT_FEATURED_BANNER },
      paymentMethods: resolvePaymentMethods(s.settings),
      ingredientYields: s.settings.ingredientYields ?? {},
      delivery: resolveDeliverySettings(s.settings.delivery),
      promotions: (s.settings.promotions ?? []).map((p) => ({
        ...p,
        categoryNames: p.categoryNames ? [...p.categoryNames] : undefined,
        itemIds: p.itemIds ? [...p.itemIds] : undefined,
        usedByCustomer: p.usedByCustomer ? { ...p.usedByCustomer } : undefined,
      })),
    },
    ingredients: s.ingredients.map((i) => ({ ...i })),
    items: s.items.map((m) => ({
      ...m,
      categories: resolveItemCategories(m, s.settings.homeContent),
      description: resolveItemDescription(m, s.settings.homeContent),
      recipe: m.recipe.map((r) => ({ ...r })),
    })),
    sales: s.sales.map((o) => ({
      ...o,
      paymentMethodId: o.paymentMethodId ?? o.gcashPayment?.methodId,
      paymentMethod: o.paymentMethod ?? o.gcashPayment?.methodName,
      lines: o.lines.map((l) => ({ ...l })),
      gcashPayment: o.gcashPayment ? { ...o.gcashPayment } : undefined,
      delivery: o.delivery ? { ...o.delivery } : undefined,
    })),
    customers: s.customers
      .map((c) => toPublicCustomer(s, c))
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
  };
}

export function mockCreateSale(input: {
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
}): Sale {
  const s = getStore();
  const cleanClientOrderId = input.clientOrderId?.trim() || undefined;
  if (cleanClientOrderId) {
    const existing = s.sales.find((o) => o.clientOrderId === cleanClientOrderId);
    if (existing) {
      return {
        ...existing,
        lines: existing.lines.map((l) => ({ ...l })),
      };
    }
  }

  const lines: SaleLine[] = input.lines.map((l) => {
    const item = s.items.find((m) => m.id === l.itemId);
    if (!item) throw new Error("A menu item on this order no longer exists");
    const unitPrice = resolveOrderLineUnitPrice(item, l.size, l.addons);
    return {
      itemId: item.id,
      name: item.name,
      qty: l.qty,
      price: unitPrice,
      ...(l.size ? { size: l.size } : {}),
      ...(l.addons && l.addons.length > 0 ? { addons: l.addons } : {}),
    };
  });

  const loyalty = s.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS;
  const rawLoyaltyInput = input.phone?.trim() ?? "";
  const loyaltyKey = rawLoyaltyInput ? normalizeLoyaltyKey(rawLoyaltyInput) : "";
  const hasUnlinkedKey = Boolean(loyaltyKey && isUnlinkedMemberKey(loyaltyKey));
  const cleanPhone =
    !hasUnlinkedKey && rawLoyaltyInput ? normalizePhoneDigits(rawLoyaltyInput) : "";
  const hasCustomerKey = hasUnlinkedKey || cleanPhone.length >= 7;

  const matchedCustomer = hasCustomerKey
    ? (s.customers.find((c) => normalizeLoyaltyKey(c.phone) === loyaltyKey) ?? null)
    : null;

  const rawCouponCode = input.promoCode?.trim() ? normalizePromoCode(input.promoCode) : "";
  let matchedCouponPromo: Promotion | null = null;
  let evaluatedCouponDiscount = 0;
  let evaluatedCouponLabel: string | undefined;

  if (rawCouponCode) {
    const storedPromos = s.settings.promotions ?? [];
    matchedCouponPromo =
      storedPromos.find((p) => normalizePromoCode(p.code) === rawCouponCode) ?? null;
    if (!matchedCouponPromo) {
      throw new Error(`Coupon code "${rawCouponCode}" was not found.`);
    }
    const evalResult = evaluateCouponPromotion({
      promo: matchedCouponPromo,
      lines,
      items: s.items,
      homeContent: s.settings.homeContent,
      customerKey: hasCustomerKey ? loyaltyKey : null,
      currency: s.settings.currency,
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
    if (!loyalty.enabled) {
      throw new Error("Loyalty rewards are currently turned off.");
    }
    if (!hasCustomerKey || !matchedCustomer) {
      throw new Error("Select a registered rewards customer to redeem.");
    }
    if (rewardsAvailable(matchedCustomer, loyalty) <= 0) {
      throw new Error("Not enough stamps or points for a reward yet.");
    }
  }

  const pricing = computeCounterTicketPricing({
    lines,
    loyalty,
    customer: matchedCustomer,
    redeemReward: Boolean(input.redeemFree),
    promo,
    promoDiscountOverride: evaluatedCouponDiscount > 0 ? evaluatedCouponDiscount : undefined,
    manualDiscount: input.manualDiscount,
  });

  let rewardRedeemed = false;
  let rewardStampsDeducted = 0;
  let rewardPointsDeducted = 0;
  if (input.redeemFree && hasCustomerKey) {
    if (pricing.rewardDiscount <= 0) {
      throw new Error("Cannot apply a reward to a zero-balance order.");
    }
    const redeemed = redeemLoyaltyReward(s, loyaltyKey, input.verificationCode);
    if (!redeemed.ok) {
      throw new Error(redeemed.reason);
    }
    rewardRedeemed = true;
    rewardStampsDeducted = pricing.stampsToDeduct;
    rewardPointsDeducted = pricing.pointsToDeduct;
  }

  let rewardAwarded = false;
  let rewardEarnedStamps = 0;
  let rewardEarnedPoints = 0;
  let resolvedCustomerKey: string | undefined = matchedCustomer?.phone ?? (cleanPhone || undefined);

  if (loyalty.enabled && hasCustomerKey && (pricing.earnedStamps > 0 || pricing.earnedPoints > 0)) {
    const cust = hasUnlinkedKey ? matchedCustomer : upsertCustomer(s, cleanPhone, input.customer);
    if (cust) {
      cust.stamps += pricing.earnedStamps;
      cust.points += pricing.earnedPoints;
      cust.lifetimeVisits += 1;
      cust.updatedAt = new Date().toISOString();
      rewardAwarded = true;
      rewardEarnedStamps = pricing.earnedStamps;
      rewardEarnedPoints = pricing.earnedPoints;
      resolvedCustomerKey = cust.phone;
    }
  }

  const parsedAt = input.at ? Date.parse(input.at) : Number.NaN;
  const isHistoricalOrSynced = Number.isFinite(parsedAt) || Boolean(input.syncedOffline);
  const saleAt = Number.isFinite(parsedAt)
    ? new Date(parsedAt).toISOString()
    : new Date().toISOString();
  const methodId = input.paymentMethodId?.trim() || undefined;
  const methodName = input.paymentMethod?.trim() || undefined;
  const initialStatus: OrderStatus = isHistoricalOrSynced ? "done" : "new";
  const sale: Sale = {
    id: randomUUID(),
    number: s.nextNumber++,
    at: saleAt,
    lines,
    subtotal: pricing.subtotal,
    total: pricing.netTotal,
    payment: input.payment,
    paymentMethodId: methodId,
    paymentMethod: methodName,
    source: "counter",
    status: initialStatus,
    customer: input.customer?.trim() || matchedCustomer?.name || undefined,
    phone: cleanPhone || undefined,
    statusUpdatedAt: saleAt,
    statusHistory: [{ status: initialStatus, at: saleAt }],
    rewardAwarded: rewardAwarded || undefined,
    rewardRedeemed: rewardRedeemed || undefined,
    rewardDiscount: pricing.rewardDiscount > 0 ? pricing.rewardDiscount : undefined,
    rewardLabel: pricing.rewardDiscount > 0 ? loyalty.rewardLabel : undefined,
    rewardCustomerKey: resolvedCustomerKey,
    rewardPointsDeducted: rewardRedeemed ? rewardPointsDeducted : undefined,
    rewardStampsDeducted: rewardRedeemed ? rewardStampsDeducted : undefined,
    rewardEarnedPoints: rewardAwarded || rewardRedeemed ? rewardEarnedPoints : undefined,
    rewardEarnedStamps: rewardAwarded || rewardRedeemed ? rewardEarnedStamps : undefined,
    promoLabel: pricing.promoDiscount > 0 ? (evaluatedCouponLabel ?? promo?.label) : undefined,
    promoCode:
      pricing.promoDiscount > 0 && matchedCouponPromo ? matchedCouponPromo.code : undefined,
    promoDiscount: pricing.promoDiscount > 0 ? pricing.promoDiscount : undefined,
    manualDiscount: pricing.manualDiscount > 0 ? pricing.manualDiscount : undefined,
    manualDiscountReason:
      pricing.manualDiscount > 0 ? input.manualDiscountReason?.trim() || undefined : undefined,
    clientOrderId: cleanClientOrderId,
    syncedOffline: input.syncedOffline || undefined,
  };
  s.sales.push(sale);
  if (matchedCouponPromo && pricing.promoDiscount > 0) {
    const nowIso = new Date().toISOString();
    s.settings.promotions = (s.settings.promotions ?? []).map((p) => {
      if (p.id !== matchedCouponPromo.id) return p;
      const nextUsedByCustomer = { ...(p.usedByCustomer ?? {}) };
      if (hasCustomerKey && loyaltyKey) {
        nextUsedByCustomer[loyaltyKey] = (nextUsedByCustomer[loyaltyKey] ?? 0) + 1;
      }
      return {
        ...p,
        usedCount: (p.usedCount ?? 0) + 1,
        usedByCustomer: Object.keys(nextUsedByCustomer).length > 0 ? nextUsedByCustomer : undefined,
        updatedAt: nowIso,
      };
    });
  }
  adjustStock(s, lines, -1);
  return sale;
}

export function mockSetOrderStatus(input: {
  id: string;
  status: OrderStatus;
  note?: string | undefined;
}): Sale | null {
  const s = getStore();
  const sale = s.sales.find((o) => o.id === input.id);
  if (!sale) return null;
  const wasExcluded = isExcludedStatus(sale.status);
  const willExclude = isExcludedStatus(input.status);
  if (!wasExcluded && willExclude) {
    adjustStock(s, sale.lines, 1);
    reverseLoyaltyForExcludedSale(s, sale);
  } else if (wasExcluded && !willExclude) {
    adjustStock(s, sale.lines, -1);
  }
  const nowIso = new Date().toISOString();
  const cleanNote = input.note?.trim() || undefined;
  sale.status = input.status;
  sale.statusUpdatedAt = nowIso;
  sale.statusNote = cleanNote;
  if (input.status === "done") {
    awardLoyaltyForSale(s, sale);
  }
  const history = sale.statusHistory
    ? [...sale.statusHistory]
    : [{ status: "new" as OrderStatus, at: sale.at }];
  history.push({ status: input.status, at: nowIso, note: cleanNote });
  sale.statusHistory = history;
  return {
    ...sale,
    lines: sale.lines.map((l) => ({ ...l })),
    statusHistory: history.map((h) => ({ ...h })),
  };
}

export function mockDeleteOrder(id: string): boolean {
  const s = getStore();
  const idx = s.sales.findIndex((o) => o.id === id);
  if (idx === -1) return false;
  const sale = s.sales[idx]!;
  if (!isExcludedStatus(sale.status)) {
    adjustStock(s, sale.lines, 1);
  }
  s.sales.splice(idx, 1);
  return true;
}

export function mockNotifyOrderGcashPayment(input: {
  orderId: string;
  referenceNumber?: string | undefined;
  senderName?: string | undefined;
  receiptUrl?: string | null | undefined;
}): { ok: true; notice: GcashPaymentNotice } | { ok: false; reason: string } {
  const s = getStore();
  const sale = s.sales.find((o) => o.id === input.orderId && o.source === "online");
  if (!sale) return { ok: false, reason: "Order not found." };
  if (sale.payment !== "GCash") {
    return { ok: false, reason: "This order is not set to pay with GCash." };
  }
  if (isExcludedStatus(sale.status) || sale.status === "done") {
    return { ok: false, reason: "This order is already closed." };
  }
  const existing = sale.gcashPayment;
  if (existing?.status === "verified") {
    return { ok: true, notice: { ...existing } };
  }
  const cleanRef = input.referenceNumber?.trim() || undefined;
  const cleanSender = input.senderName?.trim() || undefined;
  const nextNotice: GcashPaymentNotice = {
    status: "sent",
    notifiedAt: new Date().toISOString(),
    referenceNumber: cleanRef ?? existing?.referenceNumber,
    senderName: cleanSender ?? existing?.senderName,
    receiptUrl: input.receiptUrl !== undefined ? input.receiptUrl : (existing?.receiptUrl ?? null),
    methodId: existing?.methodId ?? sale.paymentMethodId,
    methodName: existing?.methodName ?? sale.paymentMethod,
  };
  sale.gcashPayment = nextNotice;
  return { ok: true, notice: { ...nextNotice } };
}

export function mockVerifyOrderGcashPayment(input: {
  orderId: string;
  verified: boolean;
}): { ok: true; notice: GcashPaymentNotice } | { ok: false; reason: string } {
  const s = getStore();
  const sale = s.sales.find((o) => o.id === input.orderId);
  if (!sale) return { ok: false, reason: "Order not found." };
  const existing = sale.gcashPayment;
  const nowIso = new Date().toISOString();
  const nextNotice: GcashPaymentNotice = input.verified
    ? {
        status: "verified",
        notifiedAt: existing?.notifiedAt ?? nowIso,
        verifiedAt: nowIso,
        referenceNumber: existing?.referenceNumber,
        senderName: existing?.senderName,
        receiptUrl: existing?.receiptUrl ?? null,
        methodId: existing?.methodId ?? sale.paymentMethodId,
        methodName: existing?.methodName ?? sale.paymentMethod,
      }
    : {
        status: sale.payment === "GCash" && existing?.notifiedAt ? "sent" : "unpaid",
        notifiedAt: sale.payment === "GCash" ? existing?.notifiedAt : undefined,
        referenceNumber: existing?.referenceNumber,
        senderName: existing?.senderName,
        receiptUrl: existing?.receiptUrl ?? null,
        methodId: existing?.methodId ?? sale.paymentMethodId,
        methodName: existing?.methodName ?? sale.paymentMethod,
      };
  sale.gcashPayment = nextNotice;
  return { ok: true, notice: { ...nextNotice } };
}

export function mockSaveMenuItem(item: MenuItem): MenuItem {
  const s = getStore();
  const cleanCategory = item.category.trim() || "Coffee";
  const cleanCategories = resolveItemCategories({
    category: cleanCategory,
    categories: item.categories,
  });
  const cleanDescription = item.description?.trim() ?? "";
  const pastryCustomGroups = item.drinkOptions?.customGroups?.filter((g) => g.options.length > 0);
  const cleaned: MenuItem = {
    ...item,
    category: cleanCategory,
    categories: cleanCategories,
    description: cleanDescription || undefined,
    recipe: item.recipe.filter((r) => r.qty > 0),
    drinkOptions:
      cleanCategory === "Pastry"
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
        : item.drinkOptions,
  };
  const idx = s.items.findIndex((m) => m.id === cleaned.id);
  if (idx >= 0) s.items[idx] = cleaned;
  else s.items.push(cleaned);

  const prevHome = s.settings.homeContent ?? { ...DEFAULT_HOME_CONTENT };
  const nextCustom = [...(prevHome.customCategories ?? [])];
  const nextHidden = [...(prevHome.hiddenCategories ?? [])].filter(
    (c) => !cleanCategories.some((cc) => cc.toLowerCase() === c.toLowerCase()),
  );
  const nextItemCategories = { ...(prevHome.itemCategories ?? {}) };
  const nextItemCategoryLists = { ...(prevHome.itemCategoryLists ?? {}) };
  const nextItemDescriptions = { ...(prevHome.itemDescriptions ?? {}) };
  if (isBuiltInCategory(cleanCategory) && nextHidden.length === 0) {
    delete nextItemCategories[cleaned.id];
  } else {
    nextItemCategories[cleaned.id] = cleanCategory;
  }
  if (cleanCategories.length > 1) {
    nextItemCategoryLists[cleaned.id] = cleanCategories;
  } else {
    delete nextItemCategoryLists[cleaned.id];
  }
  if (cleanDescription) {
    nextItemDescriptions[cleaned.id] = cleanDescription;
  } else {
    delete nextItemDescriptions[cleaned.id];
  }
  for (const cat of cleanCategories) {
    if (!isBuiltInCategory(cat) && !nextCustom.some((c) => c.toLowerCase() === cat.toLowerCase())) {
      nextCustom.push(cat);
    }
  }
  s.settings.homeContent = {
    ...prevHome,
    ...(nextCustom.length > 0 ? { customCategories: nextCustom } : {}),
    hiddenCategories: nextHidden,
    itemCategories: nextItemCategories,
    itemCategoryLists: nextItemCategoryLists,
    itemDescriptions: nextItemDescriptions,
  };
  return cleaned;
}

export function mockDeleteMenuItem(id: string): void {
  const s = getStore();
  s.items = s.items.filter((m) => m.id !== id);
  const prevHome = s.settings.homeContent;
  if (
    prevHome?.itemCategories?.[id] ||
    prevHome?.itemCategoryLists?.[id] ||
    prevHome?.itemDescriptions?.[id]
  ) {
    const nextItemCategories = { ...(prevHome.itemCategories ?? {}) };
    const nextItemCategoryLists = { ...(prevHome.itemCategoryLists ?? {}) };
    const nextItemDescriptions = { ...(prevHome.itemDescriptions ?? {}) };
    delete nextItemCategories[id];
    delete nextItemCategoryLists[id];
    delete nextItemDescriptions[id];
    s.settings.homeContent = {
      ...prevHome,
      itemCategories: nextItemCategories,
      itemCategoryLists: nextItemCategoryLists,
      itemDescriptions: nextItemDescriptions,
    };
  }
}

export function mockSaveIngredient(ing: Ingredient): Ingredient {
  const s = getStore();
  const idx = s.ingredients.findIndex((i) => i.id === ing.id);
  if (idx >= 0) s.ingredients[idx] = ing;
  else s.ingredients.push(ing);
  return ing;
}

export function mockDeleteIngredient(id: string): void {
  const s = getStore();
  s.ingredients = s.ingredients.filter((i) => i.id !== id);
  s.items = s.items.map((m) => ({
    ...m,
    recipe: m.recipe.filter((r) => r.ingredientId !== id),
  }));
}

export function mockUpdateSettings(patch: Partial<CafeSettings>): CafeSettings {
  const s = getStore();
  const nextSettings: CafeSettings = {
    ...s.settings,
    ...patch,
  };
  if (patch.paymentMethods) {
    const gcashEntry = patch.paymentMethods.find((m) => m.id === "gcash");
    if (gcashEntry) {
      if (patch.gcashNumber === undefined && gcashEntry.accountNumber !== undefined) {
        nextSettings.gcashNumber = gcashEntry.accountNumber;
      }
      if (patch.gcashName === undefined && gcashEntry.accountName !== undefined) {
        nextSettings.gcashName = gcashEntry.accountName;
      }
      if (patch.gcashQrDataUrl === undefined && gcashEntry.qrDataUrl !== undefined) {
        nextSettings.gcashQrDataUrl = gcashEntry.qrDataUrl;
      }
      if (patch.gcashPaymentUrl === undefined && gcashEntry.paymentUrl !== undefined) {
        nextSettings.gcashPaymentUrl = gcashEntry.paymentUrl;
      }
    }
  } else if (
    nextSettings.paymentMethods &&
    (patch.gcashNumber !== undefined ||
      patch.gcashName !== undefined ||
      patch.gcashQrDataUrl !== undefined ||
      patch.gcashPaymentUrl !== undefined)
  ) {
    nextSettings.paymentMethods = nextSettings.paymentMethods.map((m) =>
      m.id === "gcash"
        ? {
            ...m,
            accountNumber: patch.gcashNumber !== undefined ? patch.gcashNumber : m.accountNumber,
            accountName: patch.gcashName !== undefined ? patch.gcashName : m.accountName,
            qrDataUrl: patch.gcashQrDataUrl !== undefined ? patch.gcashQrDataUrl : m.qrDataUrl,
            paymentUrl: patch.gcashPaymentUrl !== undefined ? patch.gcashPaymentUrl : m.paymentUrl,
          }
        : m,
    );
  }
  if (
    patch.homeContent?.customCategories !== undefined ||
    patch.homeContent?.hiddenCategories !== undefined ||
    patch.homeContent?.categoryOrder !== undefined
  ) {
    const customList =
      patch.homeContent.customCategories ?? nextSettings.homeContent?.customCategories ?? [];
    const hiddenList =
      patch.homeContent.hiddenCategories ?? nextSettings.homeContent?.hiddenCategories ?? [];
    const allowedCustom = new Set(customList.map((c) => c.toLowerCase()));
    const hiddenSet = new Set(hiddenList.map((c) => c.toLowerCase()));
    const isAllowed = (cat: string) => {
      const lower = cat.toLowerCase();
      if (hiddenSet.has(lower)) return false;
      return isBuiltInCategory(cat) || allowedCustom.has(lower);
    };
    const visibleCategories = resolveMenuCategories(
      {
        ...nextSettings.homeContent,
        customCategories: customList,
        hiddenCategories: hiddenList,
      },
      [],
    );
    const fallbackCat = visibleCategories[0] ?? "Coffee";
    const overrides = patch.homeContent.itemCategories ?? {};
    const listOverrides = patch.homeContent.itemCategoryLists ?? {};
    const nextOverrides: Record<string, string> = {};
    for (const [itemId, cat] of Object.entries(overrides)) {
      if (isAllowed(cat)) {
        nextOverrides[itemId] = cat;
      }
    }
    const nextListOverrides: Record<string, string[]> = {};
    s.items = s.items.map((item) => {
      const override = nextOverrides[item.id];
      const nextPrimary = override
        ? override
        : isAllowed(item.category)
          ? item.category
          : fallbackCat;
      const rawExtras = listOverrides[item.id] ?? item.categories ?? [];
      const filteredExtras = rawExtras.filter((c) => isAllowed(c));
      const nextCats = resolveItemCategories({
        category: nextPrimary,
        categories: filteredExtras,
      });
      if (nextCats.length > 1) {
        nextListOverrides[item.id] = nextCats;
      }
      return { ...item, category: nextPrimary, categories: nextCats };
    });
    if (nextSettings.homeContent) {
      nextSettings.homeContent = {
        ...nextSettings.homeContent,
        itemCategories: nextOverrides,
        itemCategoryLists: nextListOverrides,
      };
    }
  }
  s.settings = nextSettings;
  return {
    ...s.settings,
    paymentMethods: resolvePaymentMethods(s.settings),
  };
}

export function mockClearOrders(): void {
  const s = getStore();
  s.sales = [];
  s.nextNumber = 1001;
}

export function mockClearExamples(): void {
  const s = getStore();
  s.ingredients = [];
  s.items = [];
  s.sales = [];
  s.nextNumber = 1001;
  s.settings = { ...s.settings, examples: false };
}

export function mockResetExamples(): CafeSnapshot {
  const g = globalThis as Record<string, unknown>;
  g[GLOBAL_KEY] = createSeededState(Date.now(), false);
  return mockReadCafe();
}

export function mockImportSalesRecords(records: readonly ImportedSaleRecord[]): {
  imported: number;
  skipped: number;
  total: number;
} {
  const s = getStore();
  const existingIds = new Set(s.sales.map((sale) => sale.id));
  let imported = 0;
  let skipped = 0;
  for (const record of records) {
    if (existingIds.has(record.id)) {
      skipped += 1;
      continue;
    }
    const sale = buildImportedSale(record, s.nextNumber++);
    s.sales.push(sale);
    existingIds.add(record.id);
    imported += 1;
  }
  s.sales.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { imported, skipped, total: records.length };
}

export function mockRestoreCafeBackup(input: {
  inventory?: Ingredient[] | undefined;
  menuItems?: MenuItem[] | undefined;
  settings?: Partial<CafeSettings> | undefined;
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
}): {
  inventoryRestored: number;
  menuRestored: number;
  settingsRestored: boolean;
  customersRestored: number;
  ordersImported: number;
  ordersSkipped: number;
} {
  const s = getStore();
  let inventoryRestored = 0;
  let menuRestored = 0;
  let settingsRestored = false;
  let customersRestored = 0;
  let ordersImported = 0;
  let ordersSkipped = 0;

  if (input.inventory && input.inventory.length > 0) {
    for (const ing of input.inventory) {
      mockSaveIngredient(ing);
      inventoryRestored += 1;
    }
  }

  if (input.menuItems && input.menuItems.length > 0) {
    for (const item of input.menuItems) {
      mockSaveMenuItem(item);
      menuRestored += 1;
    }
  }

  if (input.settings) {
    mockUpdateSettings(input.settings);
    settingsRestored = true;
  }

  if (input.customers && input.customers.length > 0) {
    for (const cust of input.customers) {
      const key = normalizeLoyaltyKey(cust.phone);
      const existing = s.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
      if (existing) {
        existing.name = cust.name;
        existing.stamps = cust.stamps;
        existing.points = cust.points;
        existing.lifetimeVisits = cust.lifetimeVisits;
        existing.rewardsEarned = cust.rewardsEarned;
        existing.rewardsRedeemed = cust.rewardsRedeemed;
        existing.updatedAt = cust.updatedAt;
      } else {
        s.customers.push({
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
  }

  if (input.orders && input.orders.length > 0) {
    const existingIds = new Set(s.sales.map((sale) => sale.id));
    for (const ord of input.orders) {
      if (existingIds.has(ord.id)) {
        ordersSkipped += 1;
        continue;
      }
      s.sales.push({
        id: ord.id,
        number: ord.number || s.nextNumber++,
        at: ord.at,
        lines: ord.lines,
        total: ord.total,
        payment: ord.payment,
        source: ord.source,
        status: ord.status,
        ...(ord.customer ? { customer: ord.customer } : {}),
        ...(ord.phone ? { phone: ord.phone } : {}),
      });
      existingIds.add(ord.id);
      if (ord.number >= s.nextNumber) {
        s.nextNumber = ord.number + 1;
      }
      ordersImported += 1;
    }
    s.sales.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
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

export function mockLookupLoyalty(rawPhone: string): LoyaltyCustomer | null {
  if (isUnlinkedMemberKey(rawPhone)) return null;
  const s = getStore();
  const phone = normalizePhoneDigits(rawPhone);
  if (phone.length < 7) return null;
  const found = s.customers.find(
    (c) => !isUnlinkedMemberKey(c.phone) && normalizePhoneDigits(c.phone) === phone,
  );
  return found ? toPublicCustomer(s, found) : null;
}

export function mockAdjustLoyalty(input: {
  phone?: string | undefined;
  name?: string | undefined;
  stampsDelta?: number | undefined;
  pointsDelta?: number | undefined;
  redeemFree?: boolean | undefined;
  verificationCode?: string | undefined;
}): { ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string } {
  const s = getStore();
  if (input.redeemFree) {
    return redeemLoyaltyReward(s, input.phone ?? "", input.verificationCode);
  }
  const customer = upsertCustomer(s, input.phone ?? "", input.name, true);
  if (!customer) {
    return { ok: false, reason: "Enter a customer name or a valid mobile number (7+ digits)." };
  }
  if (input.name?.trim()) customer.name = input.name.trim();
  if (input.stampsDelta) customer.stamps = Math.max(0, customer.stamps + input.stampsDelta);
  if (input.pointsDelta) customer.points = Math.max(0, customer.points + input.pointsDelta);
  customer.updatedAt = new Date().toISOString();
  return { ok: true, customer: toPublicCustomer(s, customer) };
}

export function mockUpdateLoyaltyMember(input: {
  currentKey: string;
  name: string;
  newPhone?: string | null | undefined;
  stamps: number;
  points: number;
  lifetimeVisits: number;
  rewardsRedeemed: number;
}): { ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string } {
  const s = getStore();
  const oldKey = normalizeLoyaltyKey(input.currentKey);
  const customer = s.customers.find((c) => normalizeLoyaltyKey(c.phone) === oldKey);
  if (!customer) return { ok: false, reason: "Reward member not found." };
  const cleanName = input.name.trim();
  if (!cleanName) return { ok: false, reason: "Enter a member name." };

  const rawNewPhone = (input.newPhone ?? "").trim();
  let nextKey: string;
  if (!rawNewPhone) {
    nextKey = isUnlinkedMemberKey(customer.phone)
      ? customer.phone
      : uniqueUnlinkedKey(s.customers, cleanName, oldKey);
  } else {
    const check = validatePhilippineMobile(rawNewPhone);
    if (!check.ok) return { ok: false, reason: check.message };
    nextKey = check.normalized;
    const collision = s.customers.find(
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
      delete s.pinRecords[customer.phone];
    } else if (s.pinRecords[customer.phone]) {
      s.pinRecords[nextKey] = s.pinRecords[customer.phone]!;
      delete s.pinRecords[customer.phone];
    }
    customer.phone = nextKey;
  }

  customer.name = cleanName;
  customer.stamps = Math.max(0, Math.round(input.stamps));
  customer.points = Math.max(0, Math.round(input.points));
  customer.lifetimeVisits = Math.max(0, Math.round(input.lifetimeVisits));
  customer.rewardsRedeemed = Math.max(0, Math.round(input.rewardsRedeemed));
  customer.updatedAt = new Date().toISOString();
  return { ok: true, customer: toPublicCustomer(s, customer) };
}

export function mockSyncHistoricalLoyaltyMembers(): {
  imported: number;
  skipped: number;
  total: number;
} {
  const s = getStore();
  const loyalty = s.settings.loyalty ?? DEFAULT_LOYALTY_SETTINGS;
  const historical = buildHistoricalRewardCustomers(loyalty);
  let imported = 0;
  let skipped = 0;
  for (const member of historical) {
    const key = normalizeLoyaltyKey(member.phone);
    const lowerName = member.name.trim().toLowerCase();
    const existing = s.customers.find(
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
    s.customers.push({ ...member });
    imported += 1;
  }
  return { imported, skipped, total: historical.length };
}

export function mockSetLoyaltyPin(input: {
  phone: string;
  pin: string;
  currentPin?: string | undefined;
}): { ok: true; customer: LoyaltyCustomer } | { ok: false; reason: string } {
  const s = getStore();
  const phone = normalizePhoneDigits(input.phone);
  const customer = s.customers.find((c) => c.phone === phone);
  if (!customer) return { ok: false, reason: "Mobile number not found yet." };
  if (!isValidPin(input.pin)) return { ok: false, reason: "PIN must be exactly 4 digits." };
  const existing = s.pinRecords[phone];
  if (existing?.hash) {
    if (!input.currentPin || !verifyPinMatch(existing, input.currentPin)) {
      return { ok: false, reason: "Current PIN doesn't match." };
    }
  }
  const salt = randomBytes(16).toString("hex");
  s.pinRecords[phone] = {
    salt,
    hash: hashPin(input.pin, salt),
  };
  customer.updatedAt = new Date().toISOString();
  return { ok: true, customer: toPublicCustomer(s, customer) };
}

export function mockGenerateClaimCode(input: {
  phone: string;
  pin: string;
}):
  | { ok: true; code: string; expiresAt: string; customer: LoyaltyCustomer }
  | { ok: false; reason: string } {
  const s = getStore();
  const phone = normalizePhoneDigits(input.phone);
  const customer = s.customers.find((c) => c.phone === phone);
  if (!customer) return { ok: false, reason: "Mobile number not found." };
  const rec = s.pinRecords[phone];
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
  return { ok: true, code, expiresAt, customer: toPublicCustomer(s, customer) };
}

export function mockResetLoyaltyPin(rawPhone: string): LoyaltyCustomer | null {
  const s = getStore();
  const key = normalizeLoyaltyKey(rawPhone);
  delete s.pinRecords[key];
  const found = s.customers.find((c) => normalizeLoyaltyKey(c.phone) === key);
  return found ? toPublicCustomer(s, found) : null;
}

export function mockDeleteLoyaltyCustomer(rawPhone: string): void {
  const s = getStore();
  const key = normalizeLoyaltyKey(rawPhone);
  s.customers = s.customers.filter((c) => normalizeLoyaltyKey(c.phone) !== key);
  delete s.pinRecords[key];
}

export function mockRecordWebVisit(event: WebVisitEvent): void {
  const s = getStore();
  s.webAnalytics.visits.push(event);
  if (s.webAnalytics.visits.length > MAX_STORED_VISITS) {
    s.webAnalytics.visits = s.webAnalytics.visits.slice(-MAX_STORED_VISITS);
  }
}

export function mockRecordOrderOrigin(event: OrderOriginEvent): void {
  const s = getStore();
  const existingIdx = s.webAnalytics.orderOrigins.findIndex((o) => o.orderId === event.orderId);
  if (existingIdx >= 0) {
    s.webAnalytics.orderOrigins[existingIdx] = event;
  } else {
    s.webAnalytics.orderOrigins.push(event);
  }
  if (s.webAnalytics.orderOrigins.length > MAX_STORED_ORDER_ORIGINS) {
    s.webAnalytics.orderOrigins = s.webAnalytics.orderOrigins.slice(-MAX_STORED_ORDER_ORIGINS);
  }
}

export function mockReadWebAnalytics(): StoredWebAnalytics {
  const s = getStore();
  return {
    visits: s.webAnalytics.visits.map((v) => ({ ...v })),
    orderOrigins: s.webAnalytics.orderOrigins.map((o) => ({ ...o })),
  };
}

export function mockClearWebAnalytics(): void {
  const s = getStore();
  s.webAnalytics = emptyStoredWebAnalytics();
}

export interface SubmitReviewClaimInput {
  kind: ReviewRewardTaskKind;
  customerName: string;
  customerPhone?: string | undefined;
  rating?: number | undefined;
  itemName?: string | undefined;
  comment?: string | undefined;
  tags?: string[] | undefined;
  handle?: string | undefined;
  completedFollow?: boolean | undefined;
  completedLike?: boolean | undefined;
  screenshotDataUrl?: string | undefined;
  screenshotName?: string | undefined;
  orderNumber?: number | undefined;
  pin?: string | undefined;
}

export function mockSubmitReviewRewardClaim(
  input: SubmitReviewClaimInput,
): { ok: true; claim: ReviewRewardClaim } | { ok: false; reason: string } {
  const s = getStore();
  const rules = resolveReviewRewardsSettings(s.settings.reviewRewards);
  const effectiveRules =
    rules.requireExistingCustomer || rules.requireOrderOrPin
      ? { ...rules, requirePhone: true }
      : rules;
  const existing = s.settings.reviewRewardClaims ?? [];
  const ledger = s.settings.reviewRewardLedger ?? [];
  const eligibility = checkReviewClaimEligibility({
    kind: input.kind,
    customerName: input.customerName,
    customerPhone: input.customerPhone,
    handle: input.handle,
    rules: effectiveRules,
    claims: existing,
    ledger,
  });
  if (!eligibility.ok) {
    return eligibility;
  }

  const normalizedPhone = eligibility.normalizedPhone;
  let verifiedCustomer = false;
  let matchedCustomerName: string | undefined;
  let verifiedOrderNumber: number | undefined;
  let verificationMethod: "order_number" | "pin" | "record" | undefined;

  const phoneDigitsMatch = (raw?: string | null) => {
    if (!normalizedPhone || !raw) return false;
    const norm = normalizePhilippineMobile(raw);
    return norm === normalizedPhone || normalizePhoneDigits(raw) === normalizedPhone;
  };

  if (normalizedPhone) {
    const member = s.customers.find(
      (c) => !isUnlinkedMemberKey(c.phone) && phoneDigitsMatch(c.phone),
    );
    const validOrders = s.sales.filter(
      (sale) => !isExcludedStatus(sale.status) && phoneDigitsMatch(sale.phone),
    );
    if (member) {
      verifiedCustomer = true;
      matchedCustomerName = member.name;
    } else if (validOrders.length > 0) {
      verifiedCustomer = true;
      matchedCustomerName = validOrders[0]?.customer;
    }

    let verifiedByOrder = false;
    let verifiedByPin = false;

    if (input.orderNumber !== undefined) {
      const order = validOrders.find((sale) => sale.number === input.orderNumber);
      if (!order) {
        return {
          ok: false,
          reason:
            "Order number was not found for this mobile number. Check your receipt and try again.",
        };
      }
      verifiedByOrder = true;
      verifiedOrderNumber = order.number;
      verifiedCustomer = true;
      if (!matchedCustomerName && order.customer) matchedCustomerName = order.customer;
    }

    if (input.pin !== undefined && input.pin.trim() !== "") {
      const rec =
        s.pinRecords[normalizedPhone] ??
        (member ? s.pinRecords[normalizeLoyaltyKey(member.phone)] : undefined);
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
    id: `${input.kind}-${randomUUID().slice(0, 8)}`,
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
  s.settings = {
    ...s.settings,
    reviewRewards: rules,
    reviewRewardClaims: [claim, ...existing].slice(0, 200),
    reviewRewardLedger: ledger,
  };
  return { ok: true, claim };
}

export function mockModerateReviewRewardClaim(input: {
  id: string;
  action: "approve" | "reject" | "delete";
  staffNote?: string | undefined;
}):
  | {
      ok: true;
      claims: ReviewRewardClaim[];
      creditedCustomer: LoyaltyCustomer | null;
    }
  | { ok: false; reason: string } {
  const s = getStore();
  const rules = resolveReviewRewardsSettings(s.settings.reviewRewards);
  const existing = s.settings.reviewRewardClaims ?? [];
  let ledger = s.settings.reviewRewardLedger ?? [];
  const target = existing.find((c) => c.id === input.id);
  if (!target) {
    return { ok: false, reason: "Claim not found." };
  }
  if (input.action === "delete") {
    const next = existing.filter((c) => c.id !== input.id);
    s.settings = { ...s.settings, reviewRewardClaims: next, reviewRewardLedger: ledger };
    return { ok: true, claims: next, creditedCustomer: null };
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
    const res = mockAdjustLoyalty({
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

  const next: ReviewRewardClaim[] = existing.map((c) => {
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

  s.settings = {
    ...s.settings,
    reviewRewards: s.settings.reviewRewards ?? { ...DEFAULT_REVIEW_REWARDS_SETTINGS },
    reviewRewardClaims: next,
    reviewRewardLedger: ledger,
  };
  return { ok: true, claims: next, creditedCustomer };
}

export function mockUpdateOrderDelivery(input: {
  orderId: string;
  status?: DeliveryDispatchStatus | undefined;
  shareLink?: string | null | undefined;
  driverName?: string | null | undefined;
  driverPhone?: string | null | undefined;
  driverPlate?: string | null | undefined;
  lalamoveOrderId?: string | null | undefined;
  quotationId?: string | null | undefined;
  fee?: number | undefined;
}): { ok: true; delivery: OrderDeliveryInfo } | { ok: false; reason: string } {
  const s = getStore();
  const sale = s.sales.find((o) => o.id === input.orderId);
  if (!sale) return { ok: false, reason: "Order not found." };
  if (!sale.delivery) return { ok: false, reason: "This order is a counter pickup order." };

  const safeLink =
    input.shareLink === undefined
      ? sale.delivery.shareLink
      : input.shareLink === null || !input.shareLink.trim()
        ? undefined
        : (sanitizeHttpUrl(input.shareLink) ?? undefined);

  const nowIso = new Date().toISOString();
  const nextStatus = input.status ?? sale.delivery.status;
  const nextDelivery: OrderDeliveryInfo = {
    ...sale.delivery,
    status: nextStatus,
    shareLink: safeLink,
    driverName:
      input.driverName === undefined
        ? sale.delivery.driverName
        : input.driverName?.trim() || undefined,
    driverPhone:
      input.driverPhone === undefined
        ? sale.delivery.driverPhone
        : input.driverPhone?.trim() || undefined,
    driverPlate:
      input.driverPlate === undefined
        ? sale.delivery.driverPlate
        : input.driverPlate?.trim() || undefined,
    lalamoveOrderId:
      input.lalamoveOrderId === undefined
        ? sale.delivery.lalamoveOrderId
        : input.lalamoveOrderId?.trim() || undefined,
    quotationId:
      input.quotationId === undefined
        ? sale.delivery.quotationId
        : input.quotationId?.trim() || undefined,
    fee:
      typeof input.fee === "number" && Number.isFinite(input.fee) && input.fee >= 0
        ? Math.round(input.fee)
        : sale.delivery.fee,
    bookedAt: sale.delivery.bookedAt ?? (nextStatus !== "pending_booking" ? nowIso : undefined),
    updatedAt: nowIso,
  };
  sale.delivery = nextDelivery;
  return { ok: true, delivery: { ...nextDelivery } };
}
