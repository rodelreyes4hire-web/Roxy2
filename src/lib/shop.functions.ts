import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { ADMIN_AUTH_REQUIRED_CODE } from "./admin-token";
import { DELIVERY_DISPATCH_STATUSES, LALAMOVE_VEHICLES, deliverySettingsSchema } from "./delivery";
import {
  ORDER_STATUSES,
  PAYMENTS,
  POS_RESTRICTED_ACTIONS,
  UNITS,
  clientAnalyticsMetaSchema,
  drinkOptionsSchema,
  featuredBannerSchema,
  homeContentSchema,
  isSafeRasterImageDataUrl,
  normalizeLoyaltyKey,
  normalizePhilippineMobile,
  normalizePhoneDigits,
  orderInput,
  paymentMethodConfigSchema,
  ingredientYieldSchema,
  promotionSchema,
  reviewRewardsSettingsSchema,
  sanitizeHttpUrl,
  type CafeSettings,
  type ClientAnalyticsMeta,
  type Ingredient,
  type MenuItem,
  type OrderInput,
  type OrderStatus,
  type Payment,
  type PosRestrictedAction,
} from "./shop";
import { importSalesBatchInput, type ImportSalesBatchInput } from "./historical-sales";
import {
  adjustLoyalty,
  authorizePosPinOverride,
  clearAllOrders,
  clearCafeExamples,
  clearWebAnalytics,
  createCounterSale,
  deletePosManagerPin,
  dispatchOrderWithLalamove,
  estimateDeliveryQuote,
  generateLoyaltyClaimCode,
  getSupabaseAdminClient,
  importSalesRecords,
  lookupLoyalty,
  moderateReviewClaim,
  notifyOrderGcashPayment,
  patchCafeSettings,
  placeOrder,
  readCafe,
  readGuestPreviousOrders,
  readOrder,
  readPublicPosOpsState,
  readShop,
  readStoredAdminPasskeys,
  readWebAnalytics,
  recordOrderOrigin,
  recordOwnerPosAuditLog,
  recordWebVisit,
  refreshOrderLalamoveStatus,
  removeIngredient,
  removeLoyaltyCustomer,
  restoreCafeBackupData,
  removeMenuItem,
  removeOrder,
  resetCafeExamples,
  resetLoyaltyPin,
  savePosManagerPin,
  setLoyaltyPin,
  submitReviewClaim,
  syncHistoricalLoyaltyMembers,
  updateLoyaltyMember,
  updateOrderDeliveryRecord,
  updateOrderStatus,
  upsertIngredient,
  upsertMenuItem,
  verifyOrderGcashPayment,
  writeStoredAdminPasskeys,
} from "./shop.server";

class AdminAuthError extends Error {
  readonly statusCode = 401;
  constructor(message = ADMIN_AUTH_REQUIRED_CODE) {
    super(message);
    this.name = "AdminAuthError";
  }
}

async function requireAdmin(): Promise<void> {
  const [
    { getRequest, setResponseHeader },
    { extractBearerFromRequest, verifyAdminMutationOrigin },
  ] = await Promise.all([import("@tanstack/react-start/server"), import("./admin-auth.server")]);
  setResponseHeader("Cache-Control", "private, no-store");
  const request = getRequest();
  if (!extractBearerFromRequest(request) || !verifyAdminMutationOrigin(request)) {
    throw new AdminAuthError(ADMIN_AUTH_REQUIRED_CODE);
  }
}

export interface AdminSessionStatus {
  configured: boolean;
  managedByEnv: boolean;
  authenticated: boolean;
  serverlessConfigMissing: boolean;
  passcodeEphemeral: boolean;
  databaseEphemeral: boolean;
  databaseTablesMissing?: boolean;
  hasPasskeys: boolean;
  passkeysCount: number;
  cafeName: string;
  logoDataUrl: string | null;
  logoSize: CafeSettings["logoSize"];
}

export const getAdminSessionStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<AdminSessionStatus> => {
    const [
      { getRequest, setResponseHeader },
      { extractBearerFromRequest, getAdminConfigState, isServerlessRuntime },
      { checkDatabaseHealth, hasSupabaseAdminEnv },
    ] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./admin-auth.server"),
      import("./shop.server"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const request = getRequest();
    const config = getAdminConfigState();
    const authenticated = Boolean(extractBearerFromRequest(request));
    const [shop, health, passkeys] = await Promise.all([
      readShop(),
      checkDatabaseHealth(),
      readStoredAdminPasskeys(),
    ]);
    return {
      configured: config.configured,
      managedByEnv: config.managedByEnv,
      authenticated,
      serverlessConfigMissing: config.serverlessConfigMissing,
      passcodeEphemeral: config.passcodeEphemeral,
      databaseEphemeral: isServerlessRuntime() && !hasSupabaseAdminEnv(),
      databaseTablesMissing: health.tablesMissing,
      hasPasskeys: passkeys.length > 0,
      passkeysCount: passkeys.length,
      cafeName: shop.cafeName,
      logoDataUrl: shop.logoDataUrl ?? null,
      logoSize: shop.logoSize,
    };
  },
);

const passcodeInput = z.object({
  passcode: z.string().min(1).max(128),
});

export const setupAdminPasscode = createServerFn({ method: "POST" })
  .inputValidator((d: { passcode: string }) => passcodeInput.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { buildAdminCookieHeader, claimFirstRunPasscode }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./admin-auth.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const result = claimFirstRunPasscode(data.passcode);
    if (result.ok) {
      setResponseHeader("Set-Cookie", buildAdminCookieHeader(result.token, getRequest()));
    }
    return result;
  });

export const loginAdmin = createServerFn({ method: "POST" })
  .inputValidator((d: { passcode: string }) => passcodeInput.parse(d))
  .handler(async ({ data }) => {
    const [
      { getRequest, setResponseHeader },
      { buildAdminCookieHeader, verifyAdminLogin },
      { checkRateLimit, extractClientIp },
    ] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./admin-auth.server"),
      import("./rate-limit.server"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const request = getRequest();
    const ip = extractClientIp(request);
    const rate = checkRateLimit({
      bucket: "admin-login",
      key: ip,
      maxRequests: 15,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many sign-in attempts. Please wait ${rate.retryAfterSec}s and try again.`,
      };
    }
    const result = verifyAdminLogin(data.passcode);
    if (result.ok) {
      setResponseHeader("Set-Cookie", buildAdminCookieHeader(result.token, request));
    }
    return result;
  });

const googleLoginInput = z.object({
  idToken: z.string().min(40).max(8192),
});

export const loginAdminWithGoogle = createServerFn({ method: "POST" })
  .inputValidator((d: { idToken: string }) => googleLoginInput.parse(d))
  .handler(async ({ data }) => {
    const [
      { getRequest, setResponseHeader },
      { buildAdminCookieHeader, issueAdminToken },
      { verifyGoogleAdminIdToken },
      { checkRateLimit, extractClientIp },
    ] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./admin-auth.server"),
      import("./firebase-token-verify.server"),
      import("./rate-limit.server"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const request = getRequest();
    const rate = checkRateLimit({
      bucket: "admin-google-login",
      key: extractClientIp(request),
      maxRequests: 15,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many sign-in attempts. Please wait ${rate.retryAfterSec}s and try again.`,
      };
    }
    const verified = await verifyGoogleAdminIdToken(data.idToken);
    if (!verified.ok) {
      return verified;
    }
    const token = issueAdminToken();
    setResponseHeader("Set-Cookie", buildAdminCookieHeader(token, request));
    return {
      ok: true as const,
      token,
      email: verified.admin.email,
      name: verified.admin.name,
    };
  });

export const logoutAdmin = createServerFn({ method: "POST" }).handler(async () => {
  const [{ getRequest, setResponseHeader }, { buildClearAdminCookieHeader }] = await Promise.all([
    import("@tanstack/react-start/server"),
    import("./admin-auth.server"),
  ]);
  setResponseHeader("Cache-Control", "private, no-store");
  setResponseHeader("Set-Cookie", buildClearAdminCookieHeader(getRequest()));
  return { ok: true };
});

const changePasscodeInput = z.object({
  currentPasscode: z.string().min(1).max(128),
  newPasscode: z.string().min(1).max(128),
});

export const changeAdminPasscode = createServerFn({ method: "POST" })
  .inputValidator((d: { currentPasscode: string; newPasscode: string }) =>
    changePasscodeInput.parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const [{ getRequest, setResponseHeader }, { buildAdminCookieHeader, updateClaimedPasscode }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./admin-auth.server")]);
    const result = updateClaimedPasscode(data.currentPasscode, data.newPasscode);
    if (result.ok) {
      setResponseHeader("Set-Cookie", buildAdminCookieHeader(result.token, getRequest()));
    }
    return result;
  });

export const listAdminPasskeys = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const { toPublicPasskey } = await import("./admin-auth.server");
  const passkeys = await readStoredAdminPasskeys();
  return passkeys.map(toPublicPasskey);
});

export const beginAdminPasskeyRegistration = createServerFn({ method: "POST" }).handler(
  async () => {
    await requireAdmin();
    const [{ setResponseHeader }, { issuePasskeyChallenge }] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./admin-auth.server"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const [shop, passkeys] = await Promise.all([readShop(), readStoredAdminPasskeys()]);
    const challenge = issuePasskeyChallenge("register");
    return {
      challenge,
      rpName: `${shop.cafeName || "Roxpresso"} Admin`,
      userName: "Admin",
      userId: "roxpresso-admin",
      excludeCredentialIds: passkeys.map((p) => p.credentialId),
    };
  },
);

const finishPasskeyRegInput = z.object({
  challenge: z.string().min(16).max(256),
  credentialId: z.string().min(8).max(512),
  publicKeySpki: z.string().min(32).max(4096),
  algorithm: z.number().int(),
  label: z.string().trim().min(1).max(60),
});

export const finishAdminPasskeyRegistration = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof finishPasskeyRegInput>) => finishPasskeyRegInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const [{ setResponseHeader }, { registerAdminPasskeyRecord, toPublicPasskey }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./admin-auth.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const existing = await readStoredAdminPasskeys();
    const res = registerAdminPasskeyRecord(data, existing);
    if (!res.ok) return res;
    await writeStoredAdminPasskeys(res.passkeys);
    return { ok: true as const, passkey: toPublicPasskey(res.record) };
  });

const removePasskeyInput = z.object({
  credentialId: z.string().min(1).max(512),
});

export const removeAdminPasskey = createServerFn({ method: "POST" })
  .inputValidator((d: { credentialId: string }) => removePasskeyInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const existing = await readStoredAdminPasskeys();
    const next = existing.filter((p) => p.credentialId !== data.credentialId);
    await writeStoredAdminPasskeys(next);
    return { ok: true as const };
  });

export const beginAdminPasskeyLogin = createServerFn({ method: "POST" }).handler(async () => {
  const [{ setResponseHeader }, { issuePasskeyChallenge }] = await Promise.all([
    import("@tanstack/react-start/server"),
    import("./admin-auth.server"),
  ]);
  setResponseHeader("Cache-Control", "private, no-store");
  const passkeys = await readStoredAdminPasskeys();
  if (passkeys.length === 0) {
    return {
      ok: false as const,
      reason: "No fingerprint passkey is enrolled yet. Sign in with your passcode first.",
    };
  }
  const challenge = issuePasskeyChallenge("authenticate");
  return {
    ok: true as const,
    challenge,
    allowCredentialIds: passkeys.map((p) => p.credentialId),
  };
});

const finishPasskeyLoginInput = z.object({
  credentialId: z.string().min(8).max(512),
  authenticatorData: z.string().min(32).max(4096),
  clientDataJSON: z.string().min(16).max(4096),
  signature: z.string().min(32).max(4096),
});

export const finishAdminPasskeyLogin = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof finishPasskeyLoginInput>) => finishPasskeyLoginInput.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { buildAdminCookieHeader, verifyAdminPasskeyLogin }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./admin-auth.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const request = getRequest();
    const passkeys = await readStoredAdminPasskeys();
    const result = verifyAdminPasskeyLogin(data, passkeys, request);
    if (!result.ok) return result;
    await writeStoredAdminPasskeys(result.updatedPasskeys);
    setResponseHeader("Set-Cookie", buildAdminCookieHeader(result.token, request));
    return { ok: true as const, token: result.token, usedLabel: result.usedLabel };
  });

export const getShop = createServerFn({ method: "GET" }).handler(async () => {
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "no-store");
  return readShop();
});

const submitOrderWithAnalyticsInput = orderInput.extend({
  analyticsMeta: clientAnalyticsMetaSchema.optional(),
});

export const submitOrder = createServerFn({ method: "POST" })
  .inputValidator((d: OrderInput & { analyticsMeta?: ClientAnalyticsMeta | undefined }) =>
    submitOrderWithAnalyticsInput.parse(d),
  )
  .handler(async ({ data }) => {
    const [
      { getRequest, setResponseHeader },
      { buildGuestHistoryCookieHeader, readGuestCookieOrderIds, signGuestOrderToken },
      { extractRequestAnalyticsContext },
      { checkRateLimit, extractClientIp },
    ] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./guest-history.server"),
      import("./web-analytics.server"),
      import("./rate-limit.server"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const request = getRequest();
    const rate = checkRateLimit({
      bucket: "submit-order",
      key: extractClientIp(request),
      maxRequests: 12,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many orders submitted quickly. Please wait ${rate.retryAfterSec}s before ordering again.`,
      };
    }
    const result = await placeOrder(data);
    if (!result.ok) {
      return result;
    }
    try {
      const ctx = extractRequestAnalyticsContext(request, data.analyticsMeta);
      await recordOrderOrigin({
        orderId: result.order.id,
        orderNumber: result.order.number,
        at: result.order.at ?? new Date().toISOString(),
        total: result.order.total,
        visitorId: data.analyticsMeta?.visitorId,
        city: ctx.city,
        region: ctx.region,
        country: ctx.country,
        locationLabel: ctx.locationLabel,
        locationSource: ctx.locationSource,
        device: ctx.device,
        browser: ctx.browser,
        source: ctx.source,
        referrerHost: ctx.referrerHost,
      });
    } catch {
      // Analytics tracking should never block a customer's order.
    }
    const existingIds = readGuestCookieOrderIds(request);
    const nextIds = [result.order.id, ...existingIds.filter((id) => id !== result.order.id)];
    setResponseHeader("Set-Cookie", buildGuestHistoryCookieHeader(nextIds, request));
    const orderToken = signGuestOrderToken(result.order.id);
    return { ...result, orderToken };
  });

const guestPreviousOrdersInput = z.object({
  proofs: z
    .array(
      z.object({
        id: z.string().uuid(),
        token: z.string().min(16).max(128),
      }),
    )
    .max(15)
    .optional(),
});

export const getGuestPreviousOrders = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof guestPreviousOrdersInput>) =>
    guestPreviousOrdersInput.parse(d ?? {}),
  )
  .handler(async ({ data }) => {
    const [
      { getRequest, setResponseHeader },
      { mergeVerifiedGuestOrderIds, readGuestCookieOrderIds },
    ] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./guest-history.server"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const cookieIds = readGuestCookieOrderIds(getRequest());
    const verifiedIds = mergeVerifiedGuestOrderIds(cookieIds, data.proofs);
    if (verifiedIds.length === 0) return [];
    return readGuestPreviousOrders(verifiedIds);
  });

export const clearGuestOrderSession = createServerFn({ method: "POST" }).handler(async () => {
  const [{ getRequest, setResponseHeader }, { buildClearGuestHistoryCookieHeader }] =
    await Promise.all([import("@tanstack/react-start/server"), import("./guest-history.server")]);
  setResponseHeader("Cache-Control", "private, no-store");
  setResponseHeader("Set-Cookie", buildClearGuestHistoryCookieHeader(getRequest()));
  return { ok: true };
});

export const getOrder = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    return readOrder(data.id);
  });

const notifyGcashPaymentInput = z.object({
  orderId: z.string().uuid(),
  referenceNumber: z.string().trim().max(40).optional(),
  senderName: z.string().trim().max(60).optional(),
  receiptDataUrl: z
    .string()
    .max(4_500_000)
    .refine(
      (v) => isSafeRasterImageDataUrl(v),
      "Invalid receipt image (please upload a PNG, JPG, or WEBP screenshot)",
    )
    .nullable()
    .optional(),
});

export const notifyGcashPayment = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof notifyGcashPaymentInput>) => notifyGcashPaymentInput.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "notify-payment",
      key: `${extractClientIp(getRequest())}:${data.orderId}`,
      maxRequests: 8,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many payment submissions. Please wait ${rate.retryAfterSec}s and try again.`,
      };
    }
    return notifyOrderGcashPayment(data);
  });

const verifyGcashPaymentInput = z.object({
  orderId: z.string().uuid(),
  verified: z.boolean(),
});

export const verifyGcashPayment = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof verifyGcashPaymentInput>) => verifyGcashPaymentInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return verifyOrderGcashPayment(data);
  });

export const getCafe = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  return readCafe();
});

const createSaleInput = z.object({
  lines: z
    .array(
      z.object({
        itemId: z.string().min(1).max(80),
        qty: z.number().int().min(1).max(99),
        size: z.string().trim().min(1).max(60).optional(),
        addons: z.array(z.string().trim().min(1).max(80)).max(24).optional(),
      }),
    )
    .min(1)
    .max(50),
  payment: z.enum(PAYMENTS),
  paymentMethodId: z.string().trim().min(1).max(60).optional(),
  paymentMethod: z.string().trim().min(1).max(60).optional(),
  customer: z.string().trim().max(60).optional(),
  phone: z.string().trim().max(64).optional(),
  redeemFree: z.boolean().optional(),
  verificationCode: z.string().trim().max(10).optional(),
  promoId: z.string().trim().max(40).optional(),
  promoCode: z.string().trim().max(32).optional(),
  manualDiscount: z.number().min(0).max(100_000).optional(),
  manualDiscountReason: z.string().trim().max(240).optional(),
  clientOrderId: z
    .string()
    .trim()
    .max(80)
    .regex(/^[A-Za-z0-9_-]+$/, "Invalid offline order ID")
    .optional(),
  syncedOffline: z.boolean().optional(),
  at: z.string().trim().max(40).optional(),
});

export const createSale = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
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
    }) => createSaleInput.parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    return createCounterSale(data);
  });

const setStatusInput = z.object({
  id: z.string().uuid(),
  status: z.enum(ORDER_STATUSES),
  note: z.string().trim().max(240).optional(),
});

export const setOrderStatus = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string; status: OrderStatus; note?: string | undefined }) =>
    setStatusInput.parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    return updateOrderStatus(data);
  });

export const deleteOrder = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return removeOrder(data.id);
  });

export const importSales = createServerFn({ method: "POST" })
  .inputValidator((d: ImportSalesBatchInput) => importSalesBatchInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return importSalesRecords(data.records);
  });

const menuItemInput = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(32),
  categories: z.array(z.string().trim().min(1).max(32)).max(20).optional(),
  description: z.string().trim().max(240).optional(),
  price: z.number().min(0),
  image: z.string().max(1_500_000).optional(),
  recipe: z
    .array(z.object({ ingredientId: z.string().min(1).max(80), qty: z.number().min(0) }))
    .max(40),
  online: z.boolean(),
  drinkOptions: drinkOptionsSchema.optional(),
});

export const saveMenuItem = createServerFn({ method: "POST" })
  .inputValidator((d: MenuItem) => menuItemInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return upsertMenuItem(data);
  });

export const deleteMenuItem = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return removeMenuItem(data.id);
  });

const ingredientInput = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  unit: z.enum(UNITS),
  packSize: z.number().min(0),
  packCost: z.number().min(0),
  stock: z.number().min(0),
  lowAt: z.number().min(0),
});

export const saveIngredient = createServerFn({ method: "POST" })
  .inputValidator((d: Ingredient) => ingredientInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return upsertIngredient(data);
  });

export const deleteIngredient = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string().min(1).max(80) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return removeIngredient(data.id);
  });

const loyaltySchema = z.object({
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

const uploadHeroBannerInput = z.object({
  variant: z.enum(["desktop", "mobile", "gcash-qr", "payment-qr"]),
  dataUrl: z.string().min(1).max(4_500_000),
});

export const uploadHeroBannerAsset = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof uploadHeroBannerInput>) => uploadHeroBannerInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const [{ uploadHeroBannerImage }, client] = await Promise.all([
      import("./banner-storage.server"),
      getSupabaseAdminClient(),
    ]);
    return uploadHeroBannerImage({
      variant: data.variant,
      dataUrl: data.dataUrl,
      client,
    });
  });

const deleteHeroBannerInput = z.object({
  url: z.string().min(1).max(2000),
});

export const deleteHeroBannerAsset = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof deleteHeroBannerInput>) => deleteHeroBannerInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    const [{ deleteHeroBannerStorageUrls }, client] = await Promise.all([
      import("./banner-storage.server"),
      getSupabaseAdminClient(),
    ]);
    await deleteHeroBannerStorageUrls(client, [data.url]);
    return { ok: true };
  });

const settingsPatchInput = z.object({
  cafeName: z.string().trim().min(1).max(60).optional(),
  shopOpen: z.boolean().optional(),
  targetFoodCost: z.number().min(0.05).max(0.95).optional(),
  gcashNumber: z
    .string()
    .transform((v) => normalizePhilippineMobile(v) ?? v.replace(/\D/g, ""))
    .refine((v) => /^\d{10,13}$/.test(v), "Enter a valid Philippine mobile number (09XXXXXXXXX)")
    .nullable()
    .optional(),
  gcashName: z.string().trim().max(80).nullable().optional(),
  gcashQrDataUrl: z
    .string()
    .max(1_500_000)
    .refine(
      (v) => isSafeRasterImageDataUrl(v) || v.startsWith("https://") || v.startsWith("http://"),
      "Invalid QR image URL",
    )
    .nullable()
    .optional(),
  gcashPaymentUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || sanitizeHttpUrl(v) !== null, "Enter a valid https:// or http:// link")
    .nullable()
    .optional(),
  logoDataUrl: z
    .string()
    .max(1_500_000)
    .refine(
      (v) => isSafeRasterImageDataUrl(v) || v.startsWith("https://") || v.startsWith("http://"),
      "Invalid image URL",
    )
    .nullable()
    .optional(),
  faviconDataUrl: z
    .string()
    .max(500_000)
    .refine(
      (v) => v.startsWith("data:image/") || v.startsWith("https://") || v.startsWith("http://"),
      "Invalid favicon image URL",
    )
    .nullable()
    .optional(),
  logoSize: z.enum(["small", "medium", "large"]).optional(),
  menuSize: z.enum(["compact", "regular", "large"]).optional(),
  loyalty: loyaltySchema.optional(),
  featuredBanner: featuredBannerSchema.optional(),
  homeContent: homeContentSchema.optional(),
  paymentMethods: z.array(paymentMethodConfigSchema).max(20).optional(),
  reviewRewards: reviewRewardsSettingsSchema.optional(),
  ingredientYields: z.record(z.string().min(1).max(80), ingredientYieldSchema).optional(),
  promotions: z.array(promotionSchema).max(200).optional(),
  delivery: deliverySettingsSchema.optional(),
});

export const updateCafeSettings = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof settingsPatchInput>) => settingsPatchInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return patchCafeSettings(data);
  });

const restoreBackupInput = z.object({
  settings: settingsPatchInput.optional(),
  inventory: z.array(ingredientInput).max(500).optional(),
  menuItems: z.array(menuItemInput).max(500).optional(),
  customers: z
    .array(
      z.object({
        phone: z.string().trim().min(1).max(64),
        name: z.string().trim().min(1).max(80),
        stamps: z.number().int().min(0).max(10_000),
        points: z.number().int().min(0).max(1_000_000),
        lifetimeVisits: z.number().int().min(0).max(100_000),
        rewardsEarned: z.number().int().min(0).max(10_000),
        rewardsRedeemed: z.number().int().min(0).max(10_000),
        updatedAt: z.string().min(1).max(60),
      }),
    )
    .max(5000)
    .optional(),
  orders: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(80),
        number: z.number().int().min(1).max(10_000_000),
        at: z.string().min(1).max(60),
        lines: z
          .array(
            z.object({
              itemId: z.string().trim().min(1).max(80),
              name: z.string().trim().min(1).max(120),
              qty: z.number().int().min(1).max(999),
              price: z.number().min(0).max(1_000_000),
              unitCost: z.number().min(0).max(1_000_000).optional(),
              size: z.string().trim().max(60).optional(),
              addons: z.array(z.string().trim().max(80)).max(12).optional(),
            }),
          )
          .min(1)
          .max(100),
        total: z.number().min(0).max(10_000_000),
        payment: z.enum(PAYMENTS),
        source: z.enum(["counter", "online"]),
        status: z.enum(ORDER_STATUSES),
        customer: z.string().trim().max(80).optional(),
        phone: z.string().trim().max(24).optional(),
      }),
    )
    .max(5000)
    .optional(),
});

export const restoreCafeBackup = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof restoreBackupInput>) => restoreBackupInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return restoreCafeBackupData(data);
  });

export const clearSalesHistory = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdmin();
  return clearAllOrders();
});

export const clearExamples = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdmin();
  return clearCafeExamples();
});

export const resetExamples = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdmin();
  return resetCafeExamples();
});

export const lookupCustomerLoyalty = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        phone: z
          .string()
          .min(1)
          .max(24)
          .transform((v) => normalizePhoneDigits(v)),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "loyalty-lookup",
      key: extractClientIp(getRequest()),
      maxRequests: 30,
      windowMs: 60 * 1000,
    });
    if (!rate.allowed) {
      return null;
    }
    return lookupLoyalty(data.phone);
  });

const adjustLoyaltyInput = z
  .object({
    phone: z
      .string()
      .trim()
      .max(64)
      .transform((v) => (v ? normalizeLoyaltyKey(v) : ""))
      .optional(),
    name: z.string().trim().max(60).optional(),
    stampsDelta: z.number().int().min(-500).max(500).optional(),
    pointsDelta: z.number().int().min(-10_000).max(10_000).optional(),
    redeemFree: z.boolean().optional(),
    verificationCode: z.string().trim().max(10).optional(),
  })
  .refine((v) => Boolean((v.phone && v.phone.length >= 3) || (v.name && v.name.length >= 1)), {
    message: "Enter a customer name or mobile number.",
  });

export const adjustCustomerLoyalty = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof adjustLoyaltyInput>) => adjustLoyaltyInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return adjustLoyalty(data);
  });

const updateLoyaltyMemberInput = z.object({
  currentKey: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .transform((v) => normalizeLoyaltyKey(v)),
  name: z.string().trim().min(1, "Enter a customer name").max(60),
  newPhone: z.string().trim().max(24).nullable().optional(),
  stamps: z.number().int().min(0).max(10_000),
  points: z.number().int().min(0).max(1_000_000),
  lifetimeVisits: z.number().int().min(0).max(100_000),
  rewardsRedeemed: z.number().int().min(0).max(10_000),
});

export const updateCustomerLoyalty = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof updateLoyaltyMemberInput>) =>
    updateLoyaltyMemberInput.parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    return updateLoyaltyMember(data);
  });

export const syncHistoricalRewards = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdmin();
  return syncHistoricalLoyaltyMembers();
});

const setPinInput = z.object({
  phone: z
    .string()
    .trim()
    .min(7)
    .max(24)
    .transform((v) => normalizePhoneDigits(v)),
  pin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "PIN must be 4 digits"),
  currentPin: z.string().trim().max(10).optional(),
});

export const setCustomerLoyaltyPin = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof setPinInput>) => setPinInput.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "loyalty-pin",
      key: `${extractClientIp(getRequest())}:${data.phone}`,
      maxRequests: 6,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many PIN attempts. Please wait ${rate.retryAfterSec}s and try again.`,
      };
    }
    return setLoyaltyPin(data);
  });

const claimCodeInput = z.object({
  phone: z
    .string()
    .trim()
    .min(7)
    .max(24)
    .transform((v) => normalizePhoneDigits(v)),
  pin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "PIN must be 4 digits"),
});

export const createLoyaltyClaimCode = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof claimCodeInput>) => claimCodeInput.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "loyalty-claim",
      key: `${extractClientIp(getRequest())}:${data.phone}`,
      maxRequests: 6,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many PIN verification attempts. Please wait ${rate.retryAfterSec}s and try again.`,
      };
    }
    return generateLoyaltyClaimCode(data);
  });

export const resetCustomerLoyaltyPin = createServerFn({ method: "POST" })
  .inputValidator((d: { phone: string }) =>
    z
      .object({
        phone: z
          .string()
          .trim()
          .min(3)
          .max(64)
          .transform((v) => normalizeLoyaltyKey(v)),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    return resetLoyaltyPin(data.phone);
  });

export const deleteCustomerLoyalty = createServerFn({ method: "POST" })
  .inputValidator((d: { phone: string }) =>
    z
      .object({
        phone: z
          .string()
          .trim()
          .min(3)
          .max(64)
          .transform((v) => normalizeLoyaltyKey(v)),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    return removeLoyaltyCustomer(data.phone);
  });

export const recordSiteVisit = createServerFn({ method: "POST" })
  .inputValidator((d: ClientAnalyticsMeta) => clientAnalyticsMetaSchema.parse(d ?? {}))
  .handler(async ({ data }) => {
    const [
      { getRequest, setResponseHeader },
      { allowVisitEvent, extractRequestAnalyticsContext },
      { randomUUID },
    ] = await Promise.all([
      import("@tanstack/react-start/server"),
      import("./web-analytics.server"),
      import("node:crypto"),
    ]);
    setResponseHeader("Cache-Control", "private, no-store");
    const request = getRequest();
    const visitorId = data.visitorId ?? `v_${randomUUID().replace(/-/g, "").slice(0, 16)}`;
    if (!allowVisitEvent(visitorId)) {
      return { ok: true, recorded: false };
    }
    const ctx = extractRequestAnalyticsContext(request, data);
    await recordWebVisit({
      id: randomUUID(),
      at: new Date().toISOString(),
      visitorId,
      path: ctx.path,
      city: ctx.city,
      region: ctx.region,
      country: ctx.country,
      locationLabel: ctx.locationLabel,
      locationSource: ctx.locationSource,
      device: ctx.device,
      browser: ctx.browser,
      source: ctx.source,
      referrerHost: ctx.referrerHost,
    });
    return { ok: true, recorded: true };
  });

export const getWebAnalytics = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "private, no-store");
  return readWebAnalytics();
});

export const resetWebAnalytics = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdmin();
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "private, no-store");
  await clearWebAnalytics();
  return { ok: true };
});

export const getPosOpsState = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const { setResponseHeader } = await import("@tanstack/react-start/server");
  setResponseHeader("Cache-Control", "private, no-store");
  return readPublicPosOpsState();
});

const saveManagerPinInput = z.object({
  id: z.string().trim().max(64).optional(),
  name: z.string().trim().min(1, "Enter a manager name").max(60),
  pin: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, "Manager PIN must be 4 to 6 digits"),
});

export const saveManagerPin = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof saveManagerPinInput>) => saveManagerPinInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return savePosManagerPin(data);
  });

export const deleteManagerPin = createServerFn({ method: "POST" })
  .inputValidator((d: { id: string }) => z.object({ id: z.string().min(1).max(64) }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return deletePosManagerPin(data.id);
  });

const authorizePosOverrideInput = z.object({
  pin: z.string().trim().min(4).max(6),
  action: z.enum(POS_RESTRICTED_ACTIONS),
  reason: z.string().trim().min(1, "Select or enter a reason").max(240),
  cashierOnDuty: z.string().trim().min(1).max(60),
  orderId: z.string().trim().max(80).optional(),
  orderNumber: z.number().int().optional(),
  amount: z.number().min(0).max(1_000_000).optional(),
  details: z.string().trim().max(160).optional(),
});

export const authorizePosOverride = createServerFn({ method: "POST" })
  .inputValidator(
    (d: {
      pin: string;
      action: PosRestrictedAction;
      reason: string;
      cashierOnDuty: string;
      orderId?: string | undefined;
      orderNumber?: number | undefined;
      amount?: number | undefined;
      details?: string | undefined;
    }) => authorizePosOverrideInput.parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "manager-pin-override",
      key: extractClientIp(getRequest()),
      maxRequests: 12,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many PIN attempts. Please wait ${rate.retryAfterSec}s and try again.`,
      };
    }
    return authorizePosPinOverride(data);
  });

const logOwnerPosActionInput = z.object({
  action: z.enum(POS_RESTRICTED_ACTIONS),
  reason: z.string().trim().min(1).max(240),
  approvingManager: z.string().trim().max(60).optional(),
  cashierOnDuty: z.string().trim().max(60).optional(),
  orderId: z.string().trim().max(80).optional(),
  orderNumber: z.number().int().optional(),
  amount: z.number().min(0).max(1_000_000).optional(),
  details: z.string().trim().max(160).optional(),
});

export const logOwnerPosAction = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof logOwnerPosActionInput>) => logOwnerPosActionInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return recordOwnerPosAuditLog(data);
  });

const submitReviewRewardClaimInput = z
  .object({
    kind: z.enum(["review", "instagram", "facebook"]),
    customerName: z.string().trim().min(1, "Enter your name").max(80),
    customerPhone: z
      .string()
      .trim()
      .max(24)
      .transform((v) => (v ? (normalizePhilippineMobile(v) ?? v.replace(/\D/g, "")) : ""))
      .optional(),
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
    orderNumber: z.number().int().positive().max(9_999_999).optional(),
    pin: z
      .string()
      .trim()
      .regex(/^\d{4,6}$/, "Enter your 4-digit rewards PIN.")
      .optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === "review" && (!v.comment || v.comment.trim().length < 6)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Write at least 6 characters for your review.",
        path: ["comment"],
      });
    }
    if (v.kind !== "review") {
      if (!v.completedFollow && !v.completedLike) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Select follow or like before submitting your claim.",
          path: ["completedFollow"],
        });
      }
      if (!v.handle || !v.handle.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Enter your social handle or profile name.",
          path: ["handle"],
        });
      }
    }
  });

export const submitReviewRewardClaim = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof submitReviewRewardClaimInput>) =>
    submitReviewRewardClaimInput.parse(d),
  )
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "review-reward-claim",
      key: extractClientIp(getRequest()),
      maxRequests: 10,
      windowMs: 10 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many submissions right now. Please wait ${rate.retryAfterSec}s and try again.`,
      };
    }
    return submitReviewClaim({
      ...data,
      customerPhone: data.customerPhone || undefined,
    });
  });

const moderateReviewRewardClaimInput = z.object({
  id: z.string().trim().min(1).max(80),
  action: z.enum(["approve", "reject", "delete"]),
  staffNote: z.string().trim().max(240).optional(),
});

export const moderateReviewRewardClaim = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof moderateReviewRewardClaimInput>) =>
    moderateReviewRewardClaimInput.parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    return moderateReviewClaim(data);
  });

export const getLalamoveStatus = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const { getLalamoveConfigStatus } = await import("./lalamove.server");
  return getLalamoveConfigStatus();
});

const deliveryQuoteInput = z.object({
  address: z.string().trim().min(3).max(260),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  itemsSubtotal: z.number().min(0).max(1_000_000),
  vehicleType: z.enum(LALAMOVE_VEHICLES).optional(),
});

export const getDeliveryQuote = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof deliveryQuoteInput>) => deliveryQuoteInput.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "delivery-quote",
      key: extractClientIp(getRequest()),
      maxRequests: 25,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many quote requests. Please wait ${rate.retryAfterSec}s.`,
      };
    }
    return estimateDeliveryQuote(data);
  });

const updateOrderDeliveryInput = z.object({
  orderId: z.string().uuid(),
  status: z.enum(DELIVERY_DISPATCH_STATUSES).optional(),
  shareLink: z
    .string()
    .trim()
    .max(600)
    .refine((v) => !v || sanitizeHttpUrl(v) !== null, "Enter a valid https:// Lalamove link")
    .nullable()
    .optional(),
  driverName: z.string().trim().max(80).nullable().optional(),
  driverPhone: z.string().trim().max(32).nullable().optional(),
  driverPlate: z.string().trim().max(32).nullable().optional(),
  lalamoveOrderId: z.string().trim().max(120).nullable().optional(),
  fee: z.number().min(0).max(50_000).optional(),
});

export const updateOrderDelivery = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof updateOrderDeliveryInput>) =>
    updateOrderDeliveryInput.parse(d),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    return updateOrderDeliveryRecord(data);
  });

const dispatchLalamoveInput = z.object({
  orderId: z.string().uuid(),
  vehicleType: z.enum(LALAMOVE_VEHICLES).optional(),
});

export const dispatchOrderLalamove = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof dispatchLalamoveInput>) => dispatchLalamoveInput.parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return dispatchOrderWithLalamove(data);
  });

export const refreshOrderLalamove = createServerFn({ method: "POST" })
  .inputValidator((d: { orderId: string }) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    await requireAdmin();
    return refreshOrderLalamoveStatus(data.orderId);
  });

const geocodeDeliveryInput = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("reverse"),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  z.object({
    mode: z.literal("forward"),
    address: z.string().trim().min(3).max(240),
  }),
]);

export const geocodeDeliveryLocation = createServerFn({ method: "POST" })
  .inputValidator((d: z.input<typeof geocodeDeliveryInput>) => geocodeDeliveryInput.parse(d))
  .handler(async ({ data }) => {
    const [{ getRequest, setResponseHeader }, { checkRateLimit, extractClientIp }] =
      await Promise.all([import("@tanstack/react-start/server"), import("./rate-limit.server")]);
    setResponseHeader("Cache-Control", "private, no-store");
    const rate = checkRateLimit({
      bucket: "delivery-geocode",
      key: extractClientIp(getRequest()),
      maxRequests: 30,
      windowMs: 5 * 60 * 1000,
    });
    if (!rate.allowed) {
      return {
        ok: false as const,
        reason: `Too many location lookups. Please wait ${rate.retryAfterSec}s.`,
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const headers = {
        Accept: "application/json",
        "Accept-Language": "en-PH,en;q=0.9",
        "User-Agent": "RoxpressoCafeDelivery/1.0",
      };

      if (data.mode === "reverse") {
        const url = new URL("https://nominatim.openstreetmap.org/reverse");
        url.searchParams.set("format", "jsonv2");
        url.searchParams.set("lat", String(data.lat));
        url.searchParams.set("lon", String(data.lng));
        url.searchParams.set("zoom", "18");
        const res = await fetch(url.toString(), { headers, signal: controller.signal });
        if (!res.ok) return { ok: false as const, reason: "Could not look up street address." };
        const payload = (await res.json()) as { display_name?: unknown };
        const address =
          typeof payload.display_name === "string" ? payload.display_name.trim().slice(0, 240) : "";
        if (!address) return { ok: false as const, reason: "No street address found for pin." };
        return {
          ok: true as const,
          lat: Number(data.lat.toFixed(6)),
          lng: Number(data.lng.toFixed(6)),
          address,
        };
      }

      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("q", data.address);
      url.searchParams.set("countrycodes", "ph");
      url.searchParams.set("limit", "1");
      const res = await fetch(url.toString(), { headers, signal: controller.signal });
      if (!res.ok) return { ok: false as const, reason: "Could not locate that address." };
      const rows = (await res.json()) as Array<{
        lat?: unknown;
        lon?: unknown;
        display_name?: unknown;
      }>;
      const first = Array.isArray(rows) ? rows[0] : undefined;
      const lat = Number(first?.lat);
      const lng = Number(first?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return {
          ok: false as const,
          reason: "Address not found on map. Try adding city/barangay.",
        };
      }
      const address =
        typeof first?.display_name === "string"
          ? first.display_name.trim().slice(0, 240)
          : data.address;
      return {
        ok: true as const,
        lat: Number(lat.toFixed(6)),
        lng: Number(lng.toFixed(6)),
        address,
      };
    } catch {
      return { ok: false as const, reason: "Location lookup timed out." };
    } finally {
      clearTimeout(timeout);
    }
  });
