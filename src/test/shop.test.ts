import { expect, test } from "vitest";

import {
  mockAdjustLoyalty,
  mockCreateSale,
  mockGenerateClaimCode,
  mockResetExamples,
  mockSetLoyaltyPin,
} from "@/lib/cafe-mock.server";
import { buildGcashSmsNotifyHref, resolveGcashHref } from "@/lib/gcash";
import {
  DEFAULT_GCASH_NUMBER,
  DEFAULT_LOYALTY_SETTINGS,
  basketTotal,
  calcPointsEarned,
  calcStampsEarned,
  filterSalesByPeriod,
  formatClaimQrPayload,
  formatOrderNotification,
  formatStampQrPayload,
  isExcludedStatus,
  isValidPin,
  money,
  orderInput,
  parseLoyaltyQr,
  phoneGroups,
  resolveMenuImage,
  rewardsAvailable,
  salesTotal,
  sanitizeHttpUrl,
  type Sale,
} from "@/lib/shop";
import { contrastTextForHex, hexToHsl, hslToHex, isValidHex } from "@/lib/theme";

test("a basket comes to each quantity times the menu price", () => {
  const items = [
    { id: "latte", price: 150 },
    { id: "cookie", price: 75 },
  ];
  expect(basketTotal({ latte: 2, cookie: 1 }, items)).toBe(375);
  expect(basketTotal({ gone: 3 }, items)).toBe(0);
});

test("prices show in pesos without cents for whole amounts", () => {
  expect(money(1250, "₱")).toBe("₱1,250");
  expect(money(42.5, "₱")).toBe("₱42.50");
});

test("an order needs a name, a reachable mobile number and at least one item", () => {
  const good = {
    name: "Bea",
    phone: "0917-123 4567",
    payment: "GCash" as const,
    lines: [{ itemId: "latte", qty: 1 }],
  };
  expect(orderInput.parse(good).phone).toBe("09171234567");
  expect(orderInput.safeParse({ ...good, phone: "123" }).success).toBe(false);
  expect(orderInput.safeParse({ ...good, lines: [] }).success).toBe(false);
  expect(orderInput.safeParse({ ...good, payment: "Card" }).success).toBe(false);
});

test("the default GCash number formats as 0908 928 9389", () => {
  expect(phoneGroups(DEFAULT_GCASH_NUMBER)).toBe("0908 928 9389");
});

test("declined, voided, and cancelled orders are excluded from sales totals", () => {
  const now = Date.now();
  const base: Omit<Sale, "id" | "status" | "total"> = {
    number: 1001,
    at: new Date(now).toISOString(),
    lines: [],
    payment: "GCash",
    source: "online",
  };
  const sales: Sale[] = [
    { ...base, id: "1", status: "done", total: 200 },
    { ...base, id: "2", status: "new", total: 100 },
    { ...base, id: "3", status: "declined", total: 300 },
    { ...base, id: "4", status: "voided", total: 400 },
    { ...base, id: "5", status: "cancelled", total: 500 },
  ];
  expect(isExcludedStatus("declined")).toBe(true);
  expect(isExcludedStatus("done")).toBe(false);
  expect(salesTotal(sales)).toBe(300);
});

test("sales periods filter daily, weekly, monthly, and total accurately", () => {
  const now = new Date("2026-12-23T12:00:00Z").getTime();
  const mk = (id: string, daysAgo: number): Sale => ({
    id,
    number: 1,
    at: new Date(now - daysAgo * 86_400_000).toISOString(),
    lines: [],
    total: 100,
    payment: "Cash",
    source: "counter",
    status: "done",
  });
  const sales = [mk("today", 0), mk("this-week", 1), mk("this-month", 10), mk("old", 45)];
  expect(filterSalesByPeriod(sales, "daily", now).map((s) => s.id)).toEqual(["today"]);
  expect(filterSalesByPeriod(sales, "weekly", now).map((s) => s.id)).toEqual([
    "today",
    "this-week",
  ]);
  expect(filterSalesByPeriod(sales, "monthly", now).map((s) => s.id)).toEqual([
    "today",
    "this-week",
    "this-month",
  ]);
  expect(filterSalesByPeriod(sales, "total", now)).toHaveLength(4);
});

test("resolveMenuImage supports both built-in keys and uploaded photo data URLs", () => {
  const builtIn = { latte: "/assets/latte.jpg" };
  expect(resolveMenuImage("latte", builtIn)).toBe("/assets/latte.jpg");
  expect(resolveMenuImage("data:image/jpeg;base64,abc", builtIn)).toBe(
    "data:image/jpeg;base64,abc",
  );
  expect(resolveMenuImage("https://example.com/p.jpg", builtIn)).toBe("https://example.com/p.jpg");
  expect(resolveMenuImage(null, builtIn)).toBeUndefined();
});

test("formatOrderNotification builds clear messages for status updates and declines", () => {
  const declined = formatOrderNotification({
    cafeName: "Roxpresso",
    number: 1042,
    status: "declined",
    customer: "Bea",
    note: "Out of oat milk",
    trackingUrl: "https://example.com/order/abc",
  });
  expect(declined).toContain("Hi Bea");
  expect(declined).toContain("#1042");
  expect(declined).toContain("decline your order");
  expect(declined).toContain("Note: Out of oat milk.");
  expect(declined).toContain("https://example.com/order/abc");

  const ready = formatOrderNotification({
    cafeName: "Roxpresso",
    number: 1043,
    status: "ready",
  });
  expect(ready).toContain("ready for pickup");
  expect(ready).not.toContain("Note:");

  const preparing = formatOrderNotification({
    cafeName: "Roxpresso",
    number: 1044,
    status: "preparing",
    customer: "Leo",
  });
  expect(preparing).toContain("accepted your order");
});

test("color wheel helpers convert hex/HSL and pick readable text contrast", () => {
  expect(isValidHex("#1C6FFA")).toBe(true);
  expect(isValidHex("#123")).toBe(false);
  expect(contrastTextForHex("#1C6FFA")).toBe("#FFFFFF");
  expect(contrastTextForHex("#FFD10F")).toBe("#14213D");
  const hsl = hexToHsl("#1C6FFA");
  expect(hsl.h).toBeGreaterThan(210);
  expect(hsl.h).toBeLessThan(230);
  expect(hslToHex(0, 100, 50)).toBe("#FF0000");
});

test("loyalty stamp and points calculations work for both reward modes", () => {
  expect(calcStampsEarned([{ qty: 2 }, { qty: 1 }], "per_item")).toBe(3);
  expect(calcStampsEarned([{ qty: 2 }, { qty: 1 }], "per_order")).toBe(1);
  expect(calcPointsEarned(175, 10)).toBe(17);

  expect(
    rewardsAvailable(
      { stamps: 8, points: 0 },
      { ...DEFAULT_LOYALTY_SETTINGS, mode: "stamps", stampsNeeded: 8 },
    ),
  ).toBe(1);
  expect(
    rewardsAvailable(
      { stamps: 7, points: 0 },
      { ...DEFAULT_LOYALTY_SETTINGS, mode: "stamps", stampsNeeded: 8 },
    ),
  ).toBe(0);
  expect(
    rewardsAvailable(
      { stamps: 0, points: 250 },
      { ...DEFAULT_LOYALTY_SETTINGS, mode: "points", pointsToRedeem: 100 },
    ),
  ).toBe(2);
  expect(
    rewardsAvailable({ stamps: 20, points: 500 }, { ...DEFAULT_LOYALTY_SETTINGS, enabled: false }),
  ).toBe(0);
});

test("loyalty PIN verification, one-time claim codes, and custom-date orders work end to end", () => {
  mockResetExamples();
  expect(isValidPin("1234")).toBe(true);
  expect(isValidPin("12a4")).toBe(false);
  expect(isValidPin("123")).toBe(false);

  // Seeded member Migs (09185550199) has 8 stamps (1 reward available)
  const setRes = mockSetLoyaltyPin({ phone: "09185550199", pin: "2468" });
  expect(setRes.ok).toBe(true);
  if (setRes.ok) expect(setRes.customer.hasPin).toBe(true);

  // Missing or wrong code must be blocked
  const noCode = mockAdjustLoyalty({ phone: "09185550199", redeemFree: true });
  expect(noCode.ok).toBe(false);
  const wrongCode = mockAdjustLoyalty({
    phone: "09185550199",
    redeemFree: true,
    verificationCode: "9999",
  });
  expect(wrongCode.ok).toBe(false);

  // Generate one-time claim code using correct PIN
  const codeRes = mockGenerateClaimCode({ phone: "09185550199", pin: "2468" });
  expect(codeRes.ok).toBe(true);
  if (codeRes.ok) {
    const redeemed = mockAdjustLoyalty({
      phone: "09185550199",
      redeemFree: true,
      verificationCode: codeRes.code,
    });
    expect(redeemed.ok).toBe(true);
    if (redeemed.ok) {
      expect(redeemed.customer.rewardsRedeemed).toBe(1);
      expect(redeemed.customer.hasActiveClaimCode).toBe(false);
    }
  }

  // Record a counter sale on a custom past date
  const pastIso = "2026-12-18T14:30:00.000Z";
  const sale = mockCreateSale({
    lines: [{ itemId: "spanish-latte", qty: 1 }],
    payment: "Cash",
    at: pastIso,
  });
  expect(sale.at).toBe(pastIso);
});

test("loyalty stamp and claim QR payloads encode and parse cleanly", () => {
  const stampQr = formatStampQrPayload("0917 123 4567");
  expect(stampQr).toBe("roxpresso:stamp:09171234567");
  expect(parseLoyaltyQr(stampQr)).toEqual({ type: "stamp", phone: "09171234567" });

  const claimQr = formatClaimQrPayload("0918-555-0199", "4829");
  expect(claimQr).toBe("roxpresso:claim:09185550199:4829");
  expect(parseLoyaltyQr(claimQr)).toEqual({ type: "claim", phone: "09185550199", code: "4829" });

  const stampUrl = formatStampQrPayload("0917 123 4567", "https://example.com");
  expect(stampUrl).toBe("https://example.com/staff?scan=stamp&phone=09171234567");
  expect(parseLoyaltyQr(stampUrl)).toEqual({ type: "stamp", phone: "09171234567" });

  const claimUrl = formatClaimQrPayload("0918-555-0199", "4829", "https://example.com");
  expect(claimUrl).toBe("https://example.com/staff?scan=claim&phone=09185550199&code=4829");
  expect(parseLoyaltyQr(claimUrl)).toEqual({ type: "claim", phone: "09185550199", code: "4829" });

  expect(parseLoyaltyQr("0917 123 4567")).toEqual({ type: "stamp", phone: "09171234567" });
  expect(parseLoyaltyQr("invalid-qr")).toBeNull();
});

test("GCash direct launch targets Android intent, iOS scheme, custom payment links, and web fallback safely", () => {
  expect(
    resolveGcashHref("https://pay.gcash.com/checkout/roxpresso", "Mozilla/5.0 (Linux; Android 14)"),
  ).toEqual({
    platform: "custom-link",
    href: "https://pay.gcash.com/checkout/roxpresso",
  });

  // Unsafe URLs must fall back to device launcher instead of executing javascript:
  const androidTarget = resolveGcashHref(
    "javascript:alert(1)",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8)",
  );
  expect(androidTarget.platform).toBe("android");
  expect(androidTarget.href).toContain("package=com.globe.gcash.android");

  const iosTarget = resolveGcashHref(
    null,
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
  );
  expect(iosTarget).toEqual({ platform: "ios", href: "gcash://" });

  const webTarget = resolveGcashHref(null, "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
  expect(webTarget).toEqual({ platform: "web", href: "https://www.gcash.com/" });

  expect(sanitizeHttpUrl("https://gcash.com/pay")).toBe("https://gcash.com/pay");
  expect(sanitizeHttpUrl("javascript:alert(1)")).toBeNull();

  const sms = buildGcashSmsNotifyHref({
    gcashNumber: "0908-928-9389",
    cafeName: "Roxpresso",
    orderNumber: 1055,
    total: 260,
    currency: "₱",
    referenceNumber: "901234567890",
    senderName: "Bea",
  });
  expect(sms.startsWith("sms:09089289389?body=")).toBe(true);
  expect(decodeURIComponent(sms)).toContain("Order #1055");
  expect(decodeURIComponent(sms)).toContain("Ref #: 901234567890");
});
