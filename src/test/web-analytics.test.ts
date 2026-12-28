import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  mockClearWebAnalytics,
  mockReadCafe,
  mockReadShop,
  mockReadWebAnalytics,
  mockRecordOrderOrigin,
  mockRecordWebVisit,
} from "@/lib/cafe-mock.server";
import {
  SYSTEM_WEB_ANALYTICS_ITEM_ID,
  clientAnalyticsMetaSchema,
  isSystemMenuItemId,
  parseStoredWebAnalytics,
  serializeStoredWebAnalytics,
  summarizeWebAnalytics,
  type StoredWebAnalytics,
} from "@/lib/shop";
import { allowVisitEvent, extractRequestAnalyticsContext } from "@/lib/web-analytics.server";

describe("Google Search Console verification file", () => {
  it("exists at public/google1c30afaee2bdfa34.html with exact verification string", () => {
    const filePath = resolve(process.cwd(), "public/google1c30afaee2bdfa34.html");
    const content = readFileSync(filePath, "utf8").trim();
    expect(content).toBe("google-site-verification: google1c30afaee2bdfa34.html");
  });
});

describe("Web Analytics extraction, storage, and summary", () => {
  it("marks SYSTEM_WEB_ANALYTICS_ITEM_ID as a hidden system menu row", () => {
    expect(isSystemMenuItemId(SYSTEM_WEB_ANALYTICS_ITEM_ID)).toBe(true);
    expect(mockReadShop().items.some((i) => i.id === SYSTEM_WEB_ANALYTICS_ITEM_ID)).toBe(false);
    expect(mockReadCafe().items.some((i) => i.id === SYSTEM_WEB_ANALYTICS_ITEM_ID)).toBe(false);
  });

  it("extracts geo headers, device, browser, and social traffic source from requests", () => {
    const req = new Request("https://roxpresso.shop/", {
      headers: {
        host: "roxpresso.shop",
        "x-vercel-ip-city": "Quezon%20City",
        "x-vercel-ip-country-region": "NCR",
        "x-vercel-ip-country": "PH",
        "user-agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      },
    });

    const ctx = extractRequestAnalyticsContext(req, {
      path: "/",
      referrer: "https://l.facebook.com/l.php?u=https%3A%2F%2Froxpresso.shop",
      timezone: "Asia/Manila",
      screenWidth: 390,
    });

    expect(ctx.city).toBe("Quezon City");
    expect(ctx.region).toBe("NCR");
    expect(ctx.country).toBe("Philippines");
    expect(ctx.locationLabel).toBe("Quezon City, NCR, Philippines");
    expect(ctx.locationSource).toBe("geo");
    expect(ctx.device).toBe("mobile");
    expect(ctx.browser).toBe("Safari");
    expect(ctx.source).toBe("Facebook");
    expect(ctx.referrerHost).toBe("l.facebook.com");
  });

  it("falls back to timezone area when proxy geo headers are absent and ignores self referrers", () => {
    const req = new Request("https://roxpresso.shop/", {
      headers: {
        host: "roxpresso.shop",
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
      },
    });

    const ctx = extractRequestAnalyticsContext(req, {
      path: "/?ref=test",
      referrer: "https://roxpresso.shop/order/123",
      timezone: "Asia/Manila",
      screenWidth: 1440,
    });

    expect(ctx.locationLabel).toBe("Manila, Philippines");
    expect(ctx.locationSource).toBe("timezone");
    expect(ctx.device).toBe("desktop");
    expect(ctx.browser).toBe("Chrome");
    expect(ctx.source).toBe("Direct");
    expect(ctx.referrerHost).toBeNull();
    expect(ctx.path).toBe("/");
  });

  it("validates client metadata and rejects unsafe paths", () => {
    expect(() =>
      clientAnalyticsMetaSchema.parse({
        visitorId: "v_abc12345",
        path: "javascript:alert(1)",
      }),
    ).toThrow();
  });

  it("rate-limits excessive visit pings from the same visitor", () => {
    const key = `test_rate_${Date.now()}`;
    const now = Date.now();
    let allowed = 0;
    for (let i = 0; i < 20; i++) {
      if (allowVisitEvent(key, now + i * 100)) allowed += 1;
    }
    expect(allowed).toBe(15);
  });

  it("persists visits and order origins in mock store and round-trips serialization", () => {
    mockClearWebAnalytics();
    const nowIso = new Date().toISOString();

    mockRecordWebVisit({
      id: "vis-1",
      at: nowIso,
      visitorId: "v_guest1",
      path: "/",
      city: "Makati",
      region: "NCR",
      country: "Philippines",
      locationLabel: "Makati, NCR, Philippines",
      locationSource: "geo",
      device: "mobile",
      browser: "Chrome",
      source: "Instagram",
      referrerHost: "l.instagram.com",
    });

    mockRecordOrderOrigin({
      orderId: "ord-1",
      orderNumber: 1001,
      at: nowIso,
      total: 320,
      visitorId: "v_guest1",
      city: "Makati",
      region: "NCR",
      country: "Philippines",
      locationLabel: "Makati, NCR, Philippines",
      locationSource: "geo",
      device: "mobile",
      browser: "Chrome",
      source: "Instagram",
      referrerHost: "l.instagram.com",
    });

    const loaded = mockReadWebAnalytics();
    expect(loaded.visits).toHaveLength(1);
    expect(loaded.orderOrigins).toHaveLength(1);

    const reparsed = parseStoredWebAnalytics(serializeStoredWebAnalytics(loaded));
    expect(reparsed).toEqual(loaded);

    mockClearWebAnalytics();
    expect(mockReadWebAnalytics().visits).toHaveLength(0);
  });

  it("aggregates visits, unique visitors, conversion rate, locations, and sources accurately", () => {
    const now = new Date("2026-12-26T14:00:00.000Z").getTime();
    const store: StoredWebAnalytics = {
      visits: [
        {
          id: "v1",
          at: new Date(now - 30 * 60_000).toISOString(),
          visitorId: "u1",
          path: "/",
          city: "Cebu City",
          region: "Cebu",
          country: "Philippines",
          locationLabel: "Cebu City, Cebu, Philippines",
          locationSource: "geo",
          device: "mobile",
          browser: "Safari",
          source: "Facebook",
          referrerHost: "m.facebook.com",
        },
        {
          id: "v2",
          at: new Date(now - 10 * 60_000).toISOString(),
          visitorId: "u1",
          path: "/",
          city: "Cebu City",
          region: "Cebu",
          country: "Philippines",
          locationLabel: "Cebu City, Cebu, Philippines",
          locationSource: "geo",
          device: "mobile",
          browser: "Safari",
          source: "Facebook",
          referrerHost: "m.facebook.com",
        },
        {
          id: "v3",
          at: new Date(now - 5 * 60_000).toISOString(),
          visitorId: "u2",
          path: "/",
          city: "Manila",
          region: null,
          country: "Philippines",
          locationLabel: "Manila, Philippines",
          locationSource: "timezone",
          device: "desktop",
          browser: "Chrome",
          source: "Direct",
          referrerHost: null,
        },
      ],
      orderOrigins: [
        {
          orderId: "o1",
          orderNumber: 1005,
          at: new Date(now - 2 * 60_000).toISOString(),
          total: 245,
          visitorId: "u1",
          city: "Cebu City",
          region: "Cebu",
          country: "Philippines",
          locationLabel: "Cebu City, Cebu, Philippines",
          locationSource: "geo",
          device: "mobile",
          browser: "Safari",
          source: "Facebook",
          referrerHost: "m.facebook.com",
        },
      ],
    };

    const summary = summarizeWebAnalytics(store, "today", now);
    expect(summary.totalVisits).toBe(3);
    expect(summary.uniqueVisitors).toBe(2);
    expect(summary.onlineOrders).toBe(1);
    expect(summary.onlineRevenue).toBe(245);
    expect(summary.conversionRate).toBe(50);
    expect(summary.mobileShare).toBe(67);
    expect(summary.topOrderLocation?.label).toBe("Cebu City, Cebu, Philippines");
    expect(summary.locations[0]?.orders).toBe(1);
    expect(summary.locations[0]?.revenue).toBe(245);
    expect(summary.sources[0]?.source).toBe("Facebook");
  });
});
