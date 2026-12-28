import { describe, expect, test } from "vitest";

import { mockReadShop, mockResetExamples } from "@/lib/cafe-mock.server";
import {
  DEFAULT_FAVICON_URL,
  applyDocumentFavicon,
  inferFaviconMimeType,
  resolveCrawlableFaviconUrl,
  resolveEffectiveFavicon,
} from "@/lib/favicon";
import { resolveFooterConfig, resolveSeoMetadata } from "@/lib/shop";
import { patchCafeSettings } from "@/lib/shop.server";

describe("Custom browser favicon support", () => {
  test("resolves custom favicon first, then uploaded brand logo, then default favicon.png", () => {
    expect(resolveEffectiveFavicon(null)).toBe(DEFAULT_FAVICON_URL);
    expect(resolveEffectiveFavicon({ faviconDataUrl: null, logoDataUrl: null })).toBe(
      DEFAULT_FAVICON_URL,
    );
    expect(
      resolveEffectiveFavicon({
        faviconDataUrl: null,
        logoDataUrl: "data:image/png;base64,LOGO123",
      }),
    ).toBe("data:image/png;base64,LOGO123");
    expect(
      resolveEffectiveFavicon({
        faviconDataUrl: "data:image/svg+xml;base64,FAV123",
        logoDataUrl: "data:image/png;base64,LOGO123",
      }),
    ).toBe("data:image/svg+xml;base64,FAV123");
  });

  test("resolves data-URI favicons to a Google-crawlable /api/favicon?v= URL", () => {
    expect(resolveCrawlableFaviconUrl(null)).toBe(DEFAULT_FAVICON_URL);
    const urlA = resolveCrawlableFaviconUrl({
      faviconDataUrl: "data:image/png;base64,AAAA1111",
    });
    const urlB = resolveCrawlableFaviconUrl({
      faviconDataUrl: "data:image/png;base64,BBBB2222",
    });
    expect(urlA).toMatch(/^\/api\/favicon\?v=[0-9a-z]+$/);
    expect(urlB).toMatch(/^\/api\/favicon\?v=[0-9a-z]+$/);
    expect(urlA).not.toBe(urlB);
    expect(
      resolveCrawlableFaviconUrl({
        faviconDataUrl: "https://cdn.example.com/icon.png",
      }),
    ).toBe("https://cdn.example.com/icon.png");
  });

  test("resolves custom Google Search SEO metadata with brand fallbacks", () => {
    const defaults = resolveSeoMetadata("Roxpresso", null);
    expect(defaults.siteName).toBe("Roxpresso");
    expect(defaults.title).toContain("Roxpresso");
    expect(defaults.description.length).toBeGreaterThan(20);

    const custom = resolveSeoMetadata("Roxpresso", {
      seoSiteName: "Roxpresso Coffee Bar",
      seoTitle: "Roxpresso — Crafted Espresso & Matcha Pickup",
      seoDescription: "Skip the line with specialty espresso and matcha made to order.",
    });
    expect(custom.siteName).toBe("Roxpresso Coffee Bar");
    expect(custom.title).toBe("Roxpresso — Crafted Espresso & Matcha Pickup");
    expect(custom.description).toBe(
      "Skip the line with specialty espresso and matcha made to order.",
    );
  });

  test("resolves customizable statement footer config with defaults and overrides", () => {
    const defaults = resolveFooterConfig(null);
    expect(defaults.style).toBe("statement");
    expect(defaults.columns.length).toBe(3);

    const custom = resolveFooterConfig({
      footerConfig: {
        ...defaults,
        bgColor: "#141210",
        accentColor: "#F5C26B",
        wordmarkText: "ROXPRESSO",
      },
    });
    expect(custom.bgColor).toBe("#141210");
    expect(custom.accentColor).toBe("#F5C26B");
    expect(custom.wordmarkText).toBe("ROXPRESSO");
  });

  test("applyDocumentFavicon replaces existing icon links in document.head with inferred MIME type", () => {
    document.head.innerHTML = `<link rel="icon" type="image/png" href="/favicon.png" />`;

    applyDocumentFavicon("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");

    const iconLink = document.head.querySelector<HTMLLinkElement>('link[rel="icon"]');
    const shortcutLink = document.head.querySelector<HTMLLinkElement>('link[rel="shortcut icon"]');
    const appleLink = document.head.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');

    expect(iconLink?.getAttribute("href")).toBe("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
    expect(iconLink?.getAttribute("type")).toBe("image/svg+xml");
    expect(shortcutLink?.getAttribute("href")).toBe("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
    expect(appleLink?.getAttribute("href")).toBe("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
    expect(inferFaviconMimeType("/custom.ico")).toBe("image/x-icon");
  });

  test("persists faviconDataUrl through patchCafeSettings and exposes it on readShop", async () => {
    mockResetExamples();
    expect(mockReadShop().faviconDataUrl).toBeNull();

    await patchCafeSettings({ faviconDataUrl: "data:image/png;base64,iVBORw0KGgo=" });
    expect(mockReadShop().faviconDataUrl).toBe("data:image/png;base64,iVBORw0KGgo=");

    await patchCafeSettings({ faviconDataUrl: null });
    expect(mockReadShop().faviconDataUrl).toBeNull();
  });
});
