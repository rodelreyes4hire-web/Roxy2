import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import {
  HERO_BANNER_BUCKET,
  extractHeroBannerObjectPath,
  parseValidatedBannerDataUrl,
  resetHeroBannerBucketCacheForTest,
  uploadHeroBannerImage,
} from "@/lib/banner-storage.server";
import {
  mockClearOrders,
  mockCreateSale,
  mockReadCafe,
  mockResetExamples,
} from "@/lib/cafe-mock.server";
import {
  DEFAULT_FEATURED_BANNER,
  DEFAULT_LOYALTY_SETTINGS,
  DEFAULT_PAYMENT_METHODS,
  SYSTEM_LOYALTY_ITEM_ID,
  SYSTEM_PAYMENT_NOTICES_ITEM_ID,
  SYSTEM_SETTINGS_ITEM_ID,
  buildDefaultBannerSlides,
  featuredBannerSchema,
  isSystemMenuItemId,
  parseExtendedCafeSettings,
  salePaymentLabel,
  sanitizeBannerUrl,
  serializeExtendedCafeSettings,
} from "@/lib/shop";
import {
  adjustLoyalty,
  clearAllOrders,
  clearCafeExamples,
  createCounterSale,
  generateLoyaltyClaimCode,
  getSupabaseAdminClient,
  hasSupabaseAdminEnv,
  lookupLoyalty,
  notifyOrderGcashPayment,
  patchCafeSettings,
  placeOrder,
  readCafe,
  readOrder,
  readShop,
  removeLoyaltyCustomer,
  removeMenuItem,
  resetLoyaltyPin,
  setLoyaltyPin,
  updateOrderStatus,
  upsertMenuItem,
  verifyOrderGcashPayment,
} from "@/lib/shop.server";

type CafeSettingsTableRow = {
  id: boolean;
  cafe_name: string;
  currency: string;
  shop_open: boolean;
  gcash_number: string | null;
  gcash_name: string | null;
  target_food_cost: number;
  examples: boolean;
  updated_at: string;
};

type MenuItemTableRow = {
  id: string;
  name: string;
  category: string;
  price: number;
  image: string | null;
  online: boolean;
  sort: number;
  created_at: string;
};

const fakeDb = vi.hoisted(() => ({
  cafe_settings: [] as CafeSettingsTableRow[],
  menu_items: [] as MenuItemTableRow[],
  ingredients: [] as Array<{
    id: string;
    name: string;
    unit: string;
    pack_size: number;
    pack_cost: number;
    stock: number;
    low_at: number;
  }>,
  recipe_lines: [] as Array<{ menu_item_id: string; ingredient_id: string; qty: number }>,
  orders: [] as Array<{
    id: string;
    number: number;
    placed_at: string;
    lines: unknown;
    total: number;
    payment: string;
    source: string;
    status: string;
    customer_name: string | null;
    customer_phone: string | null;
  }>,
  buckets: [] as Array<{ id: string; name: string }>,
  storageObjects: new Map<string, { contentType: string; size: number }>(),
}));

vi.mock("@/integrations/supabase/client.server", () => {
  type FilterOp =
    | { type: "eq"; col: string; val: unknown }
    | { type: "neq"; col: string; val: unknown }
    | { type: "gte"; col: string; val: unknown }
    | { type: "in"; col: string; vals: unknown[] };

  function makeBuilder(tableName: keyof typeof fakeDb) {
    let op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    let payload: Record<string, unknown> | undefined;
    const filters: FilterOp[] = [];
    let singleMode: "none" | "single" | "maybeSingle" = "none";

    function applyFilters<T extends Record<string, unknown>>(rows: T[]): T[] {
      return rows.filter((row) =>
        filters.every((f) => {
          const v = row[f.col];
          if (f.type === "eq") return v === f.val;
          if (f.type === "neq") return v !== f.val;
          if (f.type === "gte") return Number(v) >= Number(f.val);
          return f.vals.includes(v);
        }),
      );
    }

    function execute(): { data: unknown; error: null } {
      const table = fakeDb[tableName] as Array<Record<string, unknown>>;

      if (op === "upsert" && payload) {
        if (tableName === "cafe_settings") {
          const existing = table.find((r) => r["id"] === payload!["id"]);
          if (existing) {
            Object.assign(existing, payload);
          } else {
            table.push({
              id: true,
              cafe_name: "Roxpresso",
              currency: "₱",
              shop_open: true,
              gcash_number: null,
              gcash_name: null,
              target_food_cost: 0.3,
              examples: true,
              updated_at: new Date().toISOString(),
              ...payload,
            });
          }
          const row = table.find((r) => r["id"] === payload!["id"]) ?? null;
          return { data: singleMode === "none" ? [row] : row, error: null };
        }

        const existing = table.find((r) => r["id"] === payload!["id"]);
        if (existing) {
          Object.assign(existing, payload);
        } else {
          table.push({
            sort: 0,
            created_at: new Date().toISOString(),
            ...payload,
          });
        }
        const row = table.find((r) => r["id"] === payload!["id"]) ?? null;
        return { data: singleMode === "none" ? [row] : row, error: null };
      }

      if (op === "insert" && payload) {
        const nextRow =
          tableName === "orders"
            ? {
                id: `00000000-0000-4000-8000-${String(table.length + 1).padStart(12, "0")}`,
                number: 1001 + table.length,
                placed_at: new Date().toISOString(),
                customer_name: null,
                customer_phone: null,
                ...payload,
              }
            : { ...payload };
        table.push(nextRow);
        return { data: singleMode === "none" ? [nextRow] : nextRow, error: null };
      }

      if (op === "update" && payload) {
        const matched = applyFilters(table);
        for (const row of matched) {
          Object.assign(row, payload);
        }
        if (singleMode === "single") {
          if (matched.length !== 1) {
            throw new Error(`Expected single row from ${tableName}, got ${matched.length}`);
          }
          return { data: matched[0], error: null };
        }
        if (singleMode === "maybeSingle") {
          return { data: matched[0] ?? null, error: null };
        }
        return { data: matched, error: null };
      }

      if (op === "delete") {
        const matched = applyFilters(table);
        const keep = table.filter((row) => !matched.includes(row));
        fakeDb[tableName].splice(0, fakeDb[tableName].length, ...(keep as never[]));
        return { data: matched, error: null };
      }

      const matched = applyFilters(table);
      if (singleMode === "single") {
        if (matched.length !== 1) {
          throw new Error(`Expected single row from ${tableName}, got ${matched.length}`);
        }
        return { data: matched[0], error: null };
      }
      if (singleMode === "maybeSingle") {
        return { data: matched[0] ?? null, error: null };
      }
      return { data: matched, error: null };
    }

    const builder = {
      select() {
        return builder;
      },
      insert(values: Record<string, unknown>) {
        op = "insert";
        payload = values;
        return builder;
      },
      upsert(values: Record<string, unknown>) {
        op = "upsert";
        payload = values;
        return builder;
      },
      update(values: Record<string, unknown>) {
        op = "update";
        payload = values;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push({ type: "eq", col, val });
        return builder;
      },
      neq(col: string, val: unknown) {
        filters.push({ type: "neq", col, val });
        return builder;
      },
      gte(col: string, val: unknown) {
        filters.push({ type: "gte", col, val });
        return builder;
      },
      in(col: string, vals: unknown[]) {
        filters.push({ type: "in", col, vals });
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      single() {
        singleMode = "single";
        return Promise.resolve(execute());
      },
      maybeSingle() {
        singleMode = "maybeSingle";
        return Promise.resolve(execute());
      },
      then<TResult1 = { data: unknown; error: null }, TResult2 = never>(
        onfulfilled?:
          ((value: { data: unknown; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return Promise.resolve(execute()).then(onfulfilled, onrejected);
      },
    };

    return builder;
  }

  return {
    supabaseAdmin: {
      from: (tableName: keyof typeof fakeDb) => makeBuilder(tableName),
      rpc: () => Promise.resolve({ data: null, error: null }),
      storage: {
        listBuckets: () => Promise.resolve({ data: fakeDb.buckets, error: null }),
        createBucket: (name: string) => {
          fakeDb.buckets.push({ id: name, name });
          return Promise.resolve({ data: { name }, error: null });
        },
        from: (bucket: string) => ({
          upload: (objectPath: string, buf: Buffer, opts?: { contentType?: string }) => {
            fakeDb.storageObjects.set(`${bucket}/${objectPath}`, {
              contentType: opts?.contentType ?? "application/octet-stream",
              size: buf.byteLength,
            });
            return Promise.resolve({ data: { path: objectPath }, error: null });
          },
          getPublicUrl: (objectPath: string) => ({
            data: {
              publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${objectPath}`,
            },
          }),
          remove: (paths: string[]) => {
            for (const p of paths) {
              fakeDb.storageObjects.delete(`${bucket}/${p}`);
            }
            return Promise.resolve({ data: [], error: null });
          },
        }),
      },
    },
  };
});

describe("Supabase settings persistence", () => {
  const prevUrl = process.env["SUPABASE_URL"];
  const prevKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];

  beforeEach(() => {
    process.env["SUPABASE_URL"] = "https://example.supabase.co";
    process.env["SUPABASE_SERVICE_ROLE_KEY"] = "service-role-test-key";
    fakeDb.cafe_settings = [
      {
        id: true,
        cafe_name: "Roxpresso",
        currency: "₱",
        shop_open: true,
        gcash_number: "09089289389",
        gcash_name: "Roxpresso",
        target_food_cost: 0.3,
        examples: true,
        updated_at: new Date().toISOString(),
      },
    ];
    fakeDb.menu_items = [
      {
        id: "spanish-latte",
        name: "Spanish Latte",
        category: "Coffee",
        price: 150,
        image: "spanish-latte",
        online: true,
        sort: 1,
        created_at: new Date().toISOString(),
      },
    ];
    fakeDb.ingredients = [];
    fakeDb.recipe_lines = [];
    fakeDb.orders = [];
    fakeDb.buckets = [];
    fakeDb.storageObjects.clear();
    resetHeroBannerBucketCacheForTest();
  });

  afterEach(() => {
    if (prevUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = prevUrl;
    if (prevKey === undefined) delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    else process.env["SUPABASE_SERVICE_ROLE_KEY"] = prevKey;
  });

  test("serializes and parses extended cafe settings safely", () => {
    const serialized = serializeExtendedCafeSettings({
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      logoSize: "large",
      menuSize: "compact",
    });
    expect(parseExtendedCafeSettings(serialized)).toEqual({
      logoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
      logoSize: "large",
      menuSize: "compact",
    });
    expect(parseExtendedCafeSettings("not-json")).toEqual({});
    expect(
      parseExtendedCafeSettings(JSON.stringify({ logoDataUrl: "javascript:alert(1)" })),
    ).toEqual({});
    expect(isSystemMenuItemId(SYSTEM_SETTINGS_ITEM_ID)).toBe(true);
  });

  test("persists cafeName, logoDataUrl, logoSize, menuSize, and featuredBanner in Supabase and hides system row", async () => {
    const logo = "data:image/png;base64,AAAA";
    const savedLogo = await patchCafeSettings({
      logoDataUrl: logo,
      logoSize: "large",
      menuSize: "compact",
      featuredBanner: {
        ...DEFAULT_FEATURED_BANNER,
        badge: "Barista Pick",
      },
    });

    expect(savedLogo.logoDataUrl).toBe(logo);
    expect(savedLogo.logoSize).toBe("large");
    expect(savedLogo.menuSize).toBe("compact");
    expect(savedLogo.featuredBanner?.badge).toBe("Barista Pick");

    const savedName = await patchCafeSettings({
      cafeName: "Brew Lab PH",
      gcashNumber: "09171234567",
      gcashName: "Brew Lab",
    });
    expect(savedName.cafeName).toBe("Brew Lab PH");
    expect(savedName.logoDataUrl).toBe(logo);
    expect(savedName.logoSize).toBe("large");
    expect(savedName.menuSize).toBe("compact");

    const shop = await readShop();
    expect(shop.cafeName).toBe("Brew Lab PH");
    expect(shop.logoDataUrl).toBe(logo);
    expect(shop.logoSize).toBe("large");
    expect(shop.menuSize).toBe("compact");
    expect(shop.featuredBanner?.badge).toBe("Barista Pick");
    expect(shop.items.map((i) => i.id)).toEqual(["spanish-latte"]);

    const cafe = await readCafe();
    expect(cafe.settings.cafeName).toBe("Brew Lab PH");
    expect(cafe.settings.logoDataUrl).toBe(logo);
    expect(cafe.items.map((i) => i.id)).toEqual(["spanish-latte"]);

    // Clearing examples keeps saved logo and branding settings intact
    await clearCafeExamples();
    const afterClear = await readCafe();
    expect(afterClear.items).toEqual([]);
    expect(afterClear.settings.logoDataUrl).toBe(logo);
    expect(afterClear.settings.cafeName).toBe("Brew Lab PH");

    // Reserved settings row cannot be overwritten or deleted via menu helpers
    await expect(
      upsertMenuItem({
        id: SYSTEM_SETTINGS_ITEM_ID,
        name: "Hack",
        category: "Coffee",
        price: 1,
        online: true,
        recipe: [],
      }),
    ).rejects.toThrow("Reserved menu item ID");
    await expect(removeMenuItem(SYSTEM_SETTINGS_ITEM_ID)).rejects.toThrow("Reserved menu item ID");
  });

  test("patchCafeSettings upserts cafe_settings even when row does not exist yet", async () => {
    fakeDb.cafe_settings = [];
    const saved = await patchCafeSettings({
      cafeName: "Fresh Start Cafe",
      logoDataUrl: "data:image/png;base64,BBBB",
    });
    expect(saved.cafeName).toBe("Fresh Start Cafe");
    expect(saved.logoDataUrl).toBe("data:image/png;base64,BBBB");
    const shop = await readShop();
    expect(shop.cafeName).toBe("Fresh Start Cafe");
    expect(shop.logoDataUrl).toBe("data:image/png;base64,BBBB");
  });

  test("clearAllOrders deletes all Supabase orders while keeping menu and settings intact", async () => {
    fakeDb.orders = [
      {
        id: "11111111-1111-4111-8111-111111111111",
        number: 1001,
        placed_at: new Date().toISOString(),
        lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 150 }],
        total: 150,
        payment: "GCash",
        source: "online",
        status: "new",
        customer_name: "Bea",
        customer_phone: "09171234567",
      },
    ];
    await patchCafeSettings({
      cafeName: "Kept Name",
      logoDataUrl: "data:image/png;base64,CCCC",
    });

    await clearAllOrders();
    const cafe = await readCafe();
    expect(cafe.sales).toEqual([]);
    expect(cafe.items.map((i) => i.id)).toEqual(["spanish-latte"]);
    expect(cafe.settings.cafeName).toBe("Kept Name");
    expect(cafe.settings.logoDataUrl).toBe("data:image/png;base64,CCCC");
  });

  test("mock store starts with empty sales history and mockClearOrders wipes orders", () => {
    const reset = mockResetExamples();
    expect(reset.sales).toEqual([]);
    mockCreateSale({
      lines: [{ itemId: "spanish-latte", qty: 1 }],
      payment: "Cash",
    });
    expect(mockReadCafe().sales).toHaveLength(1);
    mockClearOrders();
    expect(mockReadCafe().sales).toEqual([]);
  });

  test("hasSupabaseAdminEnv supports SUPABASE_SECRET_KEY and VITE_SUPABASE_URL fallbacks", () => {
    const prevViteUrl = process.env["VITE_SUPABASE_URL"];
    const prevSecretKey = process.env["SUPABASE_SECRET_KEY"];
    delete process.env["SUPABASE_URL"];
    delete process.env["SUPABASE_SERVICE_ROLE_KEY"];
    process.env["VITE_SUPABASE_URL"] = "https://fallback.supabase.co";
    process.env["SUPABASE_SECRET_KEY"] = "sb_secret_test_key";
    try {
      expect(hasSupabaseAdminEnv()).toBe(true);
    } finally {
      if (prevViteUrl === undefined) delete process.env["VITE_SUPABASE_URL"];
      else process.env["VITE_SUPABASE_URL"] = prevViteUrl;
      if (prevSecretKey === undefined) delete process.env["SUPABASE_SECRET_KEY"];
      else process.env["SUPABASE_SECRET_KEY"] = prevSecretKey;
    }
  });

  test("persists loyalty members, mobile numbers, stamps, PINs, and claim codes in Supabase", async () => {
    expect(isSystemMenuItemId(SYSTEM_LOYALTY_ITEM_ID)).toBe(true);

    // 1. Add member from Rewards tab
    const added = await adjustLoyalty({
      phone: "0917-555-1234",
      name: "Ana Reyes",
      stampsDelta: 8,
    });
    expect(added.ok).toBe(true);

    const cafeAfterAdd = await readCafe();
    expect(cafeAfterAdd.customers).toHaveLength(1);
    expect(cafeAfterAdd.customers?.[0]?.phone).toBe("09175551234");
    expect(cafeAfterAdd.customers?.[0]?.stamps).toBe(8);

    // Storefront menu must hide __roxpresso_loyalty__
    const shop = await readShop();
    expect(shop.items.map((i) => i.id)).toEqual(["spanish-latte"]);

    // 2. Customer sets PIN & creates one-time claim code
    const pinRes = await setLoyaltyPin({ phone: "09175551234", pin: "2468" });
    expect(pinRes.ok).toBe(true);
    expect(await lookupLoyalty("0917 555 1234")).toMatchObject({
      phone: "09175551234",
      hasPin: true,
    });

    const codeRes = await generateLoyaltyClaimCode({ phone: "09175551234", pin: "2468" });
    expect(codeRes.ok).toBe(true);

    // 3. Till counter sale redeems free drink with claim code & saves customer phone
    if (codeRes.ok) {
      const redeemedSale = await createCounterSale({
        lines: [{ itemId: "spanish-latte", qty: 1 }],
        payment: "Cash",
        customer: "Ana Reyes",
        phone: "09175551234",
        redeemFree: true,
        verificationCode: codeRes.code,
      });
      // Spanish Latte is ₱150 and default reward cap is ₱95 -> ₱55 balance due
      expect(redeemedSale.rewardDiscount).toBe(95);
      expect(redeemedSale.total).toBe(55);
      expect(redeemedSale.phone).toBe("09175551234");
      expect(redeemedSale.rewardRedeemed).toBe(true);
    }

    const afterRedeem = await lookupLoyalty("09175551234");
    expect(afterRedeem?.stamps).toBe(0);
    expect(afterRedeem?.rewardsRedeemed).toBe(1);

    // 4. Online order marked "done" awards stamps in Supabase and shows on readOrder()
    const orderId = "22222222-2222-4222-8222-222222222222";
    fakeDb.orders.push({
      id: orderId,
      number: 1002,
      placed_at: new Date().toISOString(),
      lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 2, price: 150 }],
      total: 300,
      payment: "GCash",
      source: "online",
      status: "ready",
      customer_name: "Ana Reyes",
      customer_phone: "09175551234",
    });

    const updatedOrder = await updateOrderStatus({ id: orderId, status: "done" });
    expect(updatedOrder?.rewardAwarded).toBe(true);
    // Re-marking done must not double-award
    await updateOrderStatus({ id: orderId, status: "done" });

    const tracked = await readOrder(orderId);
    expect(tracked?.loyaltyCustomer?.stamps).toBe(2);
    expect(tracked?.rewardAwarded).toBe(true);

    // 5. Clearing example items keeps loyalty members intact
    await clearCafeExamples();
    expect((await readCafe()).customers).toHaveLength(1);

    // 6. Reset PIN & delete member persist in Supabase
    const afterPinReset = await resetLoyaltyPin("09175551234");
    expect(afterPinReset?.hasPin).toBe(false);
    await removeLoyaltyCustomer("09175551234");
    expect(await lookupLoyalty("09175551234")).toBeNull();
  });

  test("persists full homeContent text copy, announcement bar, footer, and full-size custom banner", async () => {
    const customBanner =
      "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";

    const saved = await patchCafeSettings({
      featuredBanner: {
        ...DEFAULT_FEATURED_BANNER,
        enabled: true,
        displayMode: "custom",
        bannerHeight: "full",
        customImageDataUrl: customBanner,
      },
      homeContent: {
        headerStatusOpen: "Brewing now",
        headerStatusClosed: "Back soon",
        closedNotice: "Paused for roast calibration",
        rewardsNavLabel: "Perks",
        heroEyebrow: "Fresh Roast · Manila",
        heroTitle: "Welcome to {cafeName}!",
        heroSubtitle: "Hand-pulled espresso ready in 5 minutes.",
        heroPrimaryCta: "Order drinks",
        heroRewardsCta: "My perks",
        announcementEnabled: true,
        announcementBadge: "PROMO",
        announcementText: "Free oat milk upgrade today",
        loyaltyTitle: "Club Rewards",
        loyaltySubtitle: "Collect stamps on every espresso",
        menuEmptyTitle: "Opening soon",
        menuEmptySubtitle: "Check back shortly for today's menu.",
        footerEnabled: true,
        footerTagline: "Small-batch espresso bar",
        footerHours: "Mon–Sun 6 AM – 10 PM",
        footerLocation: "BGC High Street",
      },
    });

    expect(saved.homeContent?.heroTitle).toBe("Welcome to {cafeName}!");
    expect(saved.homeContent?.announcementEnabled).toBe(true);
    expect(saved.featuredBanner?.bannerHeight).toBe("full");
    expect(saved.featuredBanner?.customImageDataUrl).toBe(customBanner);

    const shop = await readShop();
    expect(shop.homeContent).toMatchObject({
      heroEyebrow: "Fresh Roast · Manila",
      heroTitle: "Welcome to {cafeName}!",
      announcementBadge: "PROMO",
      announcementText: "Free oat milk upgrade today",
      footerHours: "Mon–Sun 6 AM – 10 PM",
    });
    expect(shop.featuredBanner).toMatchObject({
      enabled: true,
      displayMode: "custom",
      bannerHeight: "full",
      customImageDataUrl: customBanner,
    });
  });

  test("validates hero banner images, uploads to Supabase Storage, persists right-side banner fields, and cleans up replaced assets", async () => {
    // 1x1 valid PNG magic-byte payload
    const validPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    const parsed = parseValidatedBannerDataUrl(validPng);
    expect(parsed.mime).toBe("image/png");
    expect(parsed.ext).toBe("png");

    // Rejects disguised non-image data
    expect(() => parseValidatedBannerDataUrl("data:image/png;base64,PGh0bWw+PC9odG1sPg==")).toThrow(
      "does not match a valid PNG, JPG, or WebP",
    );

    const client = await getSupabaseAdminClient();
    const desktopUpload = await uploadHeroBannerImage({
      variant: "desktop",
      dataUrl: validPng,
      client,
    });
    const mobileUpload = await uploadHeroBannerImage({
      variant: "mobile",
      dataUrl: validPng,
      client,
    });

    expect(desktopUpload.storageBacked).toBe(true);
    expect(fakeDb.buckets.some((b) => b.name === HERO_BANNER_BUCKET)).toBe(true);
    const desktopKey = extractHeroBannerObjectPath(desktopUpload.url);
    const mobileKey = extractHeroBannerObjectPath(mobileUpload.url);
    expect(desktopKey).toMatch(/^desktop\/.+\.png$/);
    expect(mobileKey).toMatch(/^mobile\/.+\.png$/);
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${desktopKey}`)).toBe(true);
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${mobileKey}`)).toBe(true);

    // URL safety checks
    expect(sanitizeBannerUrl("https://roxpresso.ph/promo")).toBe("https://roxpresso.ph/promo");
    expect(sanitizeBannerUrl("#loyalty-section")).toBe("#loyalty-section");
    expect(sanitizeBannerUrl("javascript:alert(1)")).toBeNull();
    expect(
      featuredBannerSchema.safeParse({
        ...DEFAULT_FEATURED_BANNER,
        displayMode: "custom",
        bannerActionType: "url",
        bannerActionTarget: "javascript:alert(1)",
      }).success,
    ).toBe(false);

    // Publish full right-side hero banner config
    await patchCafeSettings({
      featuredBanner: {
        ...DEFAULT_FEATURED_BANNER,
        enabled: true,
        displayMode: "custom",
        customImageDataUrl: desktopUpload.url,
        mobileImageUrl: mobileUpload.url,
        bannerTitle: "Uji Matcha Drop",
        bannerDescription: "Cold whisked ceremonial matcha over oat milk.",
        bannerButtonText: "Order matcha",
        bannerActionType: "category",
        bannerActionTarget: "Not coffee",
      },
    });

    const shop = await readShop();
    expect(shop.featuredBanner).toMatchObject({
      displayMode: "custom",
      customImageDataUrl: desktopUpload.url,
      mobileImageUrl: mobileUpload.url,
      bannerTitle: "Uji Matcha Drop",
      bannerButtonText: "Order matcha",
      bannerActionType: "category",
      bannerActionTarget: "Not coffee",
    });

    // Replace desktop banner & disable custom mode -> old desktop asset is removed, mobile stays
    const nextDesktop = await uploadHeroBannerImage({
      variant: "desktop",
      dataUrl: validPng,
      client,
    });
    const nextDesktopKey = extractHeroBannerObjectPath(nextDesktop.url);
    await patchCafeSettings({
      featuredBanner: {
        ...shop.featuredBanner!,
        displayMode: "product",
        customImageDataUrl: nextDesktop.url,
      },
    });
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${desktopKey}`)).toBe(false);
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${nextDesktopKey}`)).toBe(true);
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${mobileKey}`)).toBe(true);

    // Multi-slide banner persistence and removal cleanup
    const slide1 = await uploadHeroBannerImage({ variant: "desktop", dataUrl: validPng, client });
    const slide2 = await uploadHeroBannerImage({ variant: "desktop", dataUrl: validPng, client });
    const slide1Key = extractHeroBannerObjectPath(slide1.url);
    const slide2Key = extractHeroBannerObjectPath(slide2.url);

    await patchCafeSettings({
      featuredBanner: {
        ...DEFAULT_FEATURED_BANNER,
        enabled: true,
        displayMode: "custom",
        customImageDataUrl: slide1.url,
        slides: [
          { id: "s1", imageUrl: slide1.url, title: "Slide One", buttonText: "Order now" },
          { id: "s2", imageUrl: slide2.url, title: "", buttonText: "" },
        ],
      },
    });

    const shopWithSlides = await readShop();
    expect(shopWithSlides.featuredBanner?.slides).toHaveLength(2);
    expect(shopWithSlides.featuredBanner?.slides?.[0]?.imageUrl).toBe(slide1.url);
    expect(shopWithSlides.featuredBanner?.slides?.[1]?.imageUrl).toBe(slide2.url);

    // Removing slide 2 cleans up its Storage object while preserving slide 1
    await patchCafeSettings({
      featuredBanner: {
        ...shopWithSlides.featuredBanner!,
        slides: [shopWithSlides.featuredBanner!.slides![0]!],
      },
    });
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${slide1Key}`)).toBe(true);
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${slide2Key}`)).toBe(false);
  });

  test("persists GCash QR/payment link settings, customer payment notifications with receipts, and admin verification", async () => {
    expect(isSystemMenuItemId(SYSTEM_PAYMENT_NOTICES_ITEM_ID)).toBe(true);
    const validPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    const client = await getSupabaseAdminClient();

    // Upload and save GCash QR + direct payment link
    const qrUpload = await uploadHeroBannerImage({
      variant: "gcash-qr",
      dataUrl: validPng,
      client,
    });
    const qrKey = extractHeroBannerObjectPath(qrUpload.url);
    expect(qrKey).toMatch(/^gcash-qr\/.+\.png$/);

    await patchCafeSettings({
      gcashQrDataUrl: qrUpload.url,
      gcashPaymentUrl: "https://pay.gcash.com/roxpresso",
    });

    const shopBefore = await readShop();
    expect(shopBefore.gcashQrDataUrl).toBe(qrUpload.url);
    expect(shopBefore.gcashPaymentUrl).toBe("https://pay.gcash.com/roxpresso");

    // Seed an online GCash order and an online Cash order
    const gcashOrderId = "33333333-3333-4333-8333-333333333333";
    const cashOrderId = "44444444-4444-4444-8444-444444444444";
    fakeDb.orders.push(
      {
        id: gcashOrderId,
        number: 1010,
        placed_at: new Date().toISOString(),
        lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 150 }],
        total: 150,
        payment: "GCash",
        source: "online",
        status: "new",
        customer_name: "Bea",
        customer_phone: "09171234567",
      },
      {
        id: cashOrderId,
        number: 1011,
        placed_at: new Date().toISOString(),
        lines: [{ itemId: "spanish-latte", name: "Spanish Latte", qty: 1, price: 150 }],
        total: 150,
        payment: "Cash",
        source: "online",
        status: "new",
        customer_name: "Leo",
        customer_phone: "09179990000",
      },
    );

    // Cash orders cannot submit GCash payment notifications
    const cashReject = await notifyOrderGcashPayment({
      orderId: cashOrderId,
      referenceNumber: "12345",
    });
    expect(cashReject.ok).toBe(false);

    // Customer submits GCash payment notification with reference #, sender name, and receipt screenshot
    const sent = await notifyOrderGcashPayment({
      orderId: gcashOrderId,
      referenceNumber: "9012 3456 7890",
      senderName: "Bea Santos",
      receiptDataUrl: validPng,
    });
    expect(sent.ok).toBe(true);
    if (!sent.ok) return;
    expect(sent.notice.status).toBe("sent");
    expect(sent.notice.referenceNumber).toBe("9012 3456 7890");
    expect(sent.notice.senderName).toBe("Bea Santos");
    expect(sent.notice.receiptUrl).toBeTruthy();
    const receiptKey = extractHeroBannerObjectPath(sent.notice.receiptUrl);
    expect(receiptKey).toMatch(/^receipt\/.+\.png$/);
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${receiptKey}`)).toBe(true);

    // System payment notices row stays hidden from storefront menu
    expect((await readShop()).items.map((i) => i.id)).toEqual(["spanish-latte"]);

    // Order tracking & staff snapshot both reflect the payment notification
    expect((await readOrder(gcashOrderId))?.gcashPayment?.status).toBe("sent");
    expect(
      (await readCafe()).sales.find((s) => s.id === gcashOrderId)?.gcashPayment?.referenceNumber,
    ).toBe("9012 3456 7890");

    // Staff verifies the GCash payment
    const verified = await verifyOrderGcashPayment({ orderId: gcashOrderId, verified: true });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.notice.status).toBe("verified");
      expect(verified.notice.verifiedAt).toBeTruthy();
    }

    // Re-notifying an already verified payment must not downgrade its verified status
    const reNotify = await notifyOrderGcashPayment({
      orderId: gcashOrderId,
      referenceNumber: "SHOULD-NOT-OVERWRITE",
    });
    expect(reNotify.ok).toBe(true);
    if (reNotify.ok) {
      expect(reNotify.notice.status).toBe("verified");
      expect(reNotify.notice.referenceNumber).toBe("9012 3456 7890");
    }

    // Removing GCash QR cleans up its storage object
    await patchCafeSettings({ gcashQrDataUrl: null });
    expect(fakeDb.storageObjects.has(`${HERO_BANNER_BUCKET}/${qrKey}`)).toBe(false);
  });

  test("persists multiple digital bank and e-wallet payment methods across settings, online orders, proofs, and POS sales", async () => {
    const validPng =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
    const client = await getSupabaseAdminClient();
    const mariQr = await uploadHeroBannerImage({
      variant: "payment-qr",
      dataUrl: validPng,
      client,
    });
    const mariQrKey = extractHeroBannerObjectPath(mariQr.url);
    expect(mariQrKey).toMatch(/^payment-qr\/.+\.png$/);

    const methods = DEFAULT_PAYMENT_METHODS.map((m) =>
      m.id === "gcash"
        ? { ...m, accountNumber: "09171112222", accountName: "Roxpresso GCash" }
        : m.id === "maribank"
          ? {
              ...m,
              accountNumber: "1029 8844 5566",
              accountName: "Roxpresso MariBank",
              qrDataUrl: mariQr.url,
              enabledOnline: true,
              enabledPos: true,
            }
          : m.id === "gotyme"
            ? {
                ...m,
                accountNumber: "0148 9900 1122",
                accountName: "Roxpresso GoTyme",
                enabledOnline: true,
                enabledPos: true,
              }
            : m,
    );

    const saved = await patchCafeSettings({ paymentMethods: methods });
    expect(saved.gcashNumber).toBe("09171112222");
    expect(saved.gcashName).toBe("Roxpresso GCash");
    expect(saved.paymentMethods?.find((m) => m.id === "maribank")?.qrDataUrl).toBe(mariQr.url);

    const shop = await readShop();
    expect(shop.paymentMethods?.map((m) => m.name)).toContain("MariBank");
    expect(shop.paymentMethods?.map((m) => m.name)).toContain("GoTyme");
    expect(shop.paymentMethods?.map((m) => m.name)).toContain("Maya");

    // Online order with MariBank preserves exact bank label through notify + verify
    const placed = await placeOrder({
      name: "Mika Cruz",
      phone: "09171234567",
      payment: "GCash",
      paymentMethodId: "maribank",
      paymentMethod: "MariBank",
      lines: [{ itemId: "spanish-latte", qty: 1 }],
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect(placed.order.paymentMethod).toBe("MariBank");
    expect(salePaymentLabel(placed.order)).toBe("MariBank");

    const notified = await notifyOrderGcashPayment({
      orderId: placed.order.id,
      referenceNumber: "MB-884422",
      senderName: "Mika Cruz",
    });
    expect(notified.ok).toBe(true);
    if (notified.ok) {
      expect(notified.notice.methodName).toBe("MariBank");
    }

    const verified = await verifyOrderGcashPayment({
      orderId: placed.order.id,
      verified: true,
    });
    expect(verified.ok).toBe(true);
    const tracked = await readOrder(placed.order.id);
    expect(tracked?.paymentMethod).toBe("MariBank");
    expect(tracked?.gcashPayment?.status).toBe("verified");
    expect(tracked?.gcashPayment?.methodName).toBe("MariBank");

    // Counter POS sale with GoTyme preserves exact bank label in cafe ledger
    const posSale = await createCounterSale({
      lines: [{ itemId: "spanish-latte", qty: 2 }],
      payment: "GCash",
      paymentMethodId: "gotyme",
      paymentMethod: "GoTyme",
    });
    expect(posSale.paymentMethod).toBe("GoTyme");
    expect(salePaymentLabel(posSale)).toBe("GoTyme");

    const cafe = await readCafe();
    const posRow = cafe.sales.find((s) => s.id === posSale.id);
    expect(posRow?.paymentMethod).toBe("GoTyme");
    expect(salePaymentLabel(posRow!)).toBe("GoTyme");
  });

  test("builds and persists customizable banner slide buttons, colors, alignment, dimness, and menu sync settings", async () => {
    const starterSlides = buildDefaultBannerSlides({
      cafeName: "Roxpresso",
      currency: "₱",
      items: [
        {
          id: "spanish-latte",
          name: "Spanish Latte",
          category: "Coffee",
          price: 150,
          image: "spanish-latte",
        },
        {
          id: "ensaymada",
          name: "Butter Ensaymada",
          category: "Pastry",
          price: 95,
          image: "ensaymada",
        },
      ],
      loyalty: { ...DEFAULT_LOYALTY_SETTINGS, mode: "points" },
    });

    expect(starterSlides).toHaveLength(3);
    expect(starterSlides[0]).toMatchObject({
      buttonText: "Browse Menu",
      actionType: "menu",
      syncMenuCategory: "All",
    });
    expect(starterSlides[1]).toMatchObject({
      buttonText: "Order Spanish Latte",
      actionType: "item",
      actionTarget: "spanish-latte",
      syncMenuCategory: "Coffee",
      imageUrl: "spanish-latte",
    });
    expect(starterSlides[2]).toMatchObject({
      buttonText: "Open Points Card",
      actionType: "rewards",
      syncMenuCategory: "Pastry",
    });

    const customizedSlides = starterSlides.map((slide, idx) =>
      idx === 1
        ? {
            ...slide,
            buttonText: "Try Iced Spanish",
            buttonBgColor: "#10B981",
            buttonTextColor: "#FFFFFF",
            textAlign: "center" as const,
            overlayDim: 25,
            syncMenuCategory: "Coffee",
          }
        : slide,
    );

    const parsed = featuredBannerSchema.safeParse({
      ...DEFAULT_FEATURED_BANNER,
      displayMode: "custom",
      autoPlaySeconds: 10,
      syncMenuOnSlideChange: true,
      showSlideArrows: true,
      showSlideDots: false,
      slides: customizedSlides,
    });
    expect(parsed.success).toBe(true);

    await patchCafeSettings({
      featuredBanner: {
        ...DEFAULT_FEATURED_BANNER,
        displayMode: "custom",
        autoPlaySeconds: 10,
        syncMenuOnSlideChange: true,
        showSlideArrows: true,
        showSlideDots: false,
        slides: customizedSlides,
      },
    });

    const shop = await readShop();
    expect(shop.featuredBanner?.syncMenuOnSlideChange).toBe(true);
    expect(shop.featuredBanner?.autoPlaySeconds).toBe(10);
    expect(shop.featuredBanner?.showSlideDots).toBe(false);
    expect(shop.featuredBanner?.slides?.[1]).toMatchObject({
      buttonText: "Try Iced Spanish",
      buttonBgColor: "#10B981",
      buttonTextColor: "#FFFFFF",
      textAlign: "center",
      overlayDim: 25,
      syncMenuCategory: "Coffee",
    });
  });
});
