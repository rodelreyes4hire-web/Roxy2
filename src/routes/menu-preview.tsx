import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Flame,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Snowflake,
  Ticket,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import {
  DrinkCustomizerSheet,
  type DrinkCustomizationSelection,
} from "@/components/home/DrinkCustomizerSheet";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { menuImages } from "@/lib/menu-images";
import {
  buildCartEntryKey,
  cartEntryToAddons,
  formatCartEntrySubtitle,
  getMenuItemDisplayInfo,
  isDrinkMenuItem,
  type CartEntry,
} from "@/lib/menu-metadata";
import { money, resolveMenuImage, resolveOrderLineUnitPrice, type ShopItem } from "@/lib/shop";
import { getShop } from "@/lib/shop.functions";

const previewShopQuery = queryOptions({
  queryKey: ["shop"],
  queryFn: () => getShop(),
  staleTime: 30_000,
});

export const Route = createFileRoute("/menu-preview")({
  head: () => ({
    meta: [
      { title: "Storefront Layout Preview — Roxpresso" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(previewShopQuery),
  component: MenuLayoutPreviewPage,
});

function categoryId(cat: string): string {
  return `preview-cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

interface PromoSlide {
  id: string;
  eyebrow: string;
  headline: string;
  subline: string;
  priceKicker: string;
  priceCallout: string;
  ctaLabel: string;
  imageSrc: string;
  action: "featured-drink" | "pastry" | "coffee";
}

function MenuLayoutPreviewPage() {
  const { data: shop } = useSuspenseQuery(previewShopQuery);

  const [promoIndex, setPromoIndex] = useState(0);
  const [signatureIndex, setSignatureIndex] = useState(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [customizingDrink, setCustomizingDrink] = useState<ShopItem | null>(null);
  const [cartOpen, setCartOpen] = useState(false);

  const categories = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const item of shop.items) {
      if (!seen.has(item.category)) {
        seen.add(item.category);
        list.push(item.category);
      }
    }
    return list;
  }, [shop.items]);

  const itemById = useMemo(() => {
    const map = new Map<string, ShopItem>();
    for (const item of shop.items) map.set(item.id, item);
    return map;
  }, [shop.items]);

  const signatureDrinks = useMemo(() => {
    const drinks = shop.items.filter((i) => isDrinkMenuItem(i) && !i.soldOut);
    return drinks.length > 0 ? drinks.slice(0, 5) : shop.items.slice(0, 5);
  }, [shop.items]);

  const recentItem = useMemo(() => {
    return (
      shop.items.find((i) => !i.soldOut && i.name.toLowerCase().includes("spanish")) ??
      shop.items.find((i) => !i.soldOut && isDrinkMenuItem(i)) ??
      shop.items[0] ??
      null
    );
  }, [shop.items]);

  const lowestDrinkPrice = useMemo(() => {
    const drinks = shop.items.filter((i) => isDrinkMenuItem(i));
    if (drinks.length === 0) return 110;
    return Math.min(...drinks.map((d) => d.price));
  }, [shop.items]);

  // Seed cart with 1 sample item so user can immediately see the sticky promo + bottom order bar
  const [cart, setCart] = useState<CartEntry[]>(() => {
    const starter = shop.items.find((i) => !i.soldOut && isDrinkMenuItem(i)) ?? shop.items[0];
    if (!starter) return [];
    const info = getMenuItemDisplayInfo(starter);
    return [
      {
        key: buildCartEntryKey(starter.id, {
          temperature: info.defaultTemperature,
          size: info.defaultSize,
          sweetness: info.defaultSweetness,
        }),
        itemId: starter.id,
        qty: 1,
        temperature: info.defaultTemperature,
        size: info.defaultSize,
        sweetness: info.defaultSweetness,
      },
    ];
  });

  const promoBannerSrc =
    shop.featuredBanner?.enabled && shop.featuredBanner.customImageDataUrl?.trim()
      ? shop.featuredBanner.customImageDataUrl.trim()
      : "/assets/roxpresso-promo-banner.jpg";

  const promoSlides: PromoSlide[] = useMemo(() => {
    const pastryItem = shop.items.find((i) => !isDrinkMenuItem(i));
    const pastryImg = pastryItem
      ? (resolveMenuImage(pastryItem.image, menuImages) ?? promoBannerSrc)
      : promoBannerSrc;
    const featuredTitle =
      shop.featuredBanner?.bannerTitle?.trim() || "Craft espresso without the steep price";
    const featuredDesc =
      shop.featuredBanner?.bannerDescription?.trim() ||
      "Small-batch lattes, silky condensed milk, and rich espresso poured fresh for counter pickup.";

    return [
      {
        id: "signature-deal",
        eyebrow: "Daily Promo",
        headline: featuredTitle,
        subline: featuredDesc,
        priceKicker: "Starting at",
        priceCallout: money(lowestDrinkPrice, shop.currency),
        ctaLabel: recentItem ? `Order ${recentItem.name}` : "Browse Menu",
        imageSrc: promoBannerSrc,
        action: "featured-drink",
      },
      {
        id: "pastry-bundle",
        eyebrow: "Morning Pairing",
        headline: "Pair any iced latte with a freshly baked treat",
        subline: "Fresh cookies, banana bread, and ensaymada baked daily for your coffee run.",
        priceKicker: "Bundle deal",
        priceCallout: "Save ₱20",
        ctaLabel: "Explore Pastries",
        imageSrc: pastryImg,
        action: "pastry",
      },
      {
        id: "loyalty-stamps",
        eyebrow: "Loyalty Rewards",
        headline: `Collect ${shop.loyalty?.stampsGoal ?? 8} stamps, enjoy 1 free cup`,
        subline:
          "Every coffee order earns a stamp automatically when you order ahead with your mobile number.",
        priceKicker: "Member perk",
        priceCallout: "Free Cup",
        ctaLabel: "Shop Coffee Menu",
        imageSrc: promoBannerSrc,
        action: "coffee",
      },
    ];
  }, [
    lowestDrinkPrice,
    promoBannerSrc,
    recentItem,
    shop.currency,
    shop.featuredBanner?.bannerDescription,
    shop.featuredBanner?.bannerTitle,
    shop.items,
    shop.loyalty?.stampsGoal,
  ]);

  const currentSlide = promoSlides[promoIndex % promoSlides.length] ?? promoSlides[0]!;
  const currentSignature =
    signatureDrinks[signatureIndex % Math.max(1, signatureDrinks.length)] ?? null;
  const nextSignature =
    signatureDrinks.length > 1
      ? signatureDrinks[(signatureIndex + 1) % signatureDrinks.length]
      : null;

  const currentCategory = activeCategory ?? categories[0] ?? null;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return shop.items;
    return shop.items.filter(
      (item) => item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q),
    );
  }, [searchQuery, shop.items]);

  const groupedSections = useMemo(() => {
    const groups: Array<{ category: string; items: ShopItem[] }> = [];
    for (const cat of categories) {
      const matching = filteredItems.filter((i) => i.category === cat);
      if (matching.length > 0) {
        groups.push({ category: cat, items: matching });
      }
    }
    return groups;
  }, [categories, filteredItems]);

  const qtyByItemId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of cart) {
      map[entry.itemId] = (map[entry.itemId] ?? 0) + entry.qty;
    }
    return map;
  }, [cart]);

  const cartSummary = useMemo(() => {
    let count = 0;
    let total = 0;
    let hasPastry = false;
    for (const entry of cart) {
      const item = itemById.get(entry.itemId);
      if (!item) continue;
      count += entry.qty;
      total += resolveOrderLineUnitPrice(item, entry.size, cartEntryToAddons(entry)) * entry.qty;
      if (!isDrinkMenuItem(item)) hasPastry = true;
    }
    return { count, total, hasPastry };
  }, [cart, itemById]);

  function addDrinkSelection(sel: DrinkCustomizationSelection) {
    const key = buildCartEntryKey({
      itemId: sel.item.id,
      temperature: sel.temperature,
      size: sel.size,
      sweetness: sel.sweetness,
      notes: sel.notes,
    });
    setCart((prev) => {
      const existing = prev.find((e) => e.key === key);
      if (existing) {
        return prev.map((e) => (e.key === key ? { ...e, qty: e.qty + sel.qty } : e));
      }
      return [
        ...prev,
        {
          key,
          itemId: sel.item.id,
          qty: sel.qty,
          temperature: sel.temperature,
          size: sel.size,
          sweetness: sel.sweetness,
          ...(sel.notes ? { notes: sel.notes } : {}),
        },
      ];
    });
    toast.success(`Added ${sel.item.name} to preview cart`);
  }

  function addSimpleItem(item: ShopItem) {
    if (item.soldOut) return;
    const key = buildCartEntryKey({ itemId: item.id });
    setCart((prev) => {
      const existing = prev.find((e) => e.key === key);
      if (existing) {
        return prev.map((e) => (e.key === key ? { ...e, qty: e.qty + 1 } : e));
      }
      return [...prev, { key, itemId: item.id, qty: 1 }];
    });
    toast.success(`Added ${item.name} to preview cart`);
  }

  function updateEntryQty(key: string, delta: number) {
    setCart((prev) =>
      prev.map((e) => (e.key === key ? { ...e, qty: e.qty + delta } : e)).filter((e) => e.qty > 0),
    );
  }

  function handleSelectCategory(cat: string) {
    setActiveCategory(cat);
    const el = document.getElementById(categoryId(cat));
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function handlePromoAction(slide: PromoSlide) {
    if (slide.action === "featured-drink" && recentItem) {
      if (isDrinkMenuItem(recentItem)) {
        setCustomizingDrink(recentItem);
      } else {
        addSimpleItem(recentItem);
      }
      return;
    }
    if (slide.action === "pastry") {
      const pastryCat =
        categories.find((c) => c.toLowerCase().includes("pastry")) ??
        categories[categories.length - 1];
      if (pastryCat) handleSelectCategory(pastryCat);
      return;
    }
    const coffeeCat = categories[0];
    if (coffeeCat) handleSelectCategory(coffeeCat);
  }

  function handleReorderRecent() {
    if (!recentItem) return;
    const info = getMenuItemDisplayInfo(recentItem);
    addDrinkSelection({
      item: recentItem,
      temperature: info.defaultTemperature,
      size: info.defaultSize,
      sweetness: info.defaultSweetness,
      qty: 1,
    });
  }

  const pastrySample = shop.items.find((i) => !isDrinkMenuItem(i) && !i.soldOut);

  return (
    <div className="min-h-screen bg-white pb-36 text-[#0B1B3B]">
      {/* Slim Preview Bar */}
      <div className="border-b border-[#0044CC] bg-[#0B1B3B] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 text-xs sm:px-6">
          <span className="truncate font-medium text-white/90">
            <strong className="font-bold text-[#FFD400]">Storefront Preview</strong> · Full-bleed
            edge-to-edge promo banner + clean grid menu
          </span>
          <Link
            to="/"
            className="inline-flex shrink-0 items-center gap-1 font-bold text-[#FFD400] whitespace-nowrap hover:underline"
          >
            <ArrowLeft className="size-3.5" aria-hidden />
            <span>Live Store</span>
          </Link>
        </div>
      </div>

      {/* 1. Solid Electric Blue Brand Header (Flush Full Width) */}
      <header className="sticky top-0 z-30 bg-[#0057FF] text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-6 px-4 sm:px-6">
          <a href="#preview-top" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            {shop.logoDataUrl ? (
              <img
                src={shop.logoDataUrl}
                alt={`${shop.cafeName} logo`}
                className="h-8 w-auto max-w-[140px] object-contain brightness-0 invert"
              />
            ) : (
              <span className="font-display text-xl font-extrabold tracking-tight uppercase text-white">
                {shop.cafeName}
              </span>
            )}
          </a>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-white/90 md:flex">
            <a
              href="#signatures"
              className="whitespace-nowrap transition-colors hover:text-[#FFD400]"
            >
              Signatures
            </a>
            {categories.slice(0, 3).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleSelectCategory(cat)}
                className="whitespace-nowrap transition-colors hover:text-[#FFD400]"
              >
                {cat}
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[#FFD400] px-4 text-xs font-extrabold text-[#0B1B3B] whitespace-nowrap transition-opacity hover:opacity-95"
          >
            <ShoppingBag className="size-4" aria-hidden />
            <span>Cart</span>
            {cartSummary.count > 0 ? (
              <span className="font-mono tabular-nums">({cartSummary.count})</span>
            ) : null}
          </button>
        </div>
      </header>

      {/* 2. FULL-BLEED FULLSCREEN-WIDTH PROMO BANNER (NO CURVED EDGES, NO OUTER BOX) */}
      <section
        id="preview-top"
        aria-label="Featured promotions"
        className="relative w-full overflow-hidden bg-[#0B1B3B]"
      >
        <div className="relative h-[300px] w-full sm:h-[380px] lg:h-[440px]">
          <img
            src={currentSlide.imageSrc}
            alt={currentSlide.headline}
            referrerPolicy="no-referrer"
            className="absolute inset-0 size-full object-cover object-center transition-opacity duration-300"
          />
          {/* Left-to-right editorial contrast scrim */}
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#0B1B3B]/90 via-[#0B1B3B]/65 to-[#0B1B3B]/15"
            aria-hidden
          />

          <div className="relative mx-auto flex h-full max-w-6xl flex-col justify-between px-5 py-6 sm:px-8 sm:py-10">
            <div className="max-w-lg space-y-2.5 sm:space-y-3.5">
              <p className="text-xs font-bold tracking-[0.14em] uppercase text-[#FFD400]">
                {currentSlide.eyebrow}
              </p>
              <h1
                className="font-display font-extrabold tracking-tight text-white [text-wrap:balance]"
                style={{ fontSize: "clamp(1.75rem, 4.4vw, 3.15rem)", lineHeight: 1.06 }}
              >
                {currentSlide.headline}
              </h1>
              <p className="max-w-md text-xs leading-relaxed text-white/85 sm:text-sm">
                {currentSlide.subline}
              </p>

              {/* Bold Price / Deal Callout + Primary CTA */}
              <div className="flex flex-wrap items-end gap-4 pt-2 sm:gap-6">
                <div>
                  <span className="inline-block bg-[#FFD400] px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide uppercase text-[#0B1B3B]">
                    {currentSlide.priceKicker}
                  </span>
                  <p className="mt-1 font-display text-3xl font-black leading-none tracking-tight tabular-nums text-white sm:text-4xl">
                    {currentSlide.priceCallout}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handlePromoAction(currentSlide)}
                  className="inline-flex h-11 items-center gap-2 bg-[#0057FF] px-5 text-xs font-extrabold tracking-wide uppercase text-white whitespace-nowrap transition-colors hover:bg-[#0046D5] sm:text-sm"
                >
                  <span>{currentSlide.ctaLabel}</span>
                  <ArrowRight className="size-4" aria-hidden />
                </button>
              </div>
            </div>

            {/* Bottom Banner Carousel Controls */}
            <div className="flex items-center justify-between pt-3">
              <div className="flex items-center gap-2" role="tablist" aria-label="Promo slides">
                {promoSlides.map((slide, idx) => (
                  <button
                    key={slide.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === promoIndex}
                    aria-label={`Show promo ${idx + 1}: ${slide.eyebrow}`}
                    onClick={() => setPromoIndex(idx)}
                    className={`h-1.5 transition-all ${
                      idx === promoIndex ? "w-8 bg-[#FFD400]" : "w-3 bg-white/45 hover:bg-white/75"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPromoIndex((i) => (i - 1 + promoSlides.length) % promoSlides.length)
                  }
                  aria-label="Previous promo"
                  className="flex size-9 items-center justify-center bg-black/35 text-white backdrop-blur-xs transition-colors hover:bg-black/55"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setPromoIndex((i) => (i + 1) % promoSlides.length)}
                  aria-label="Next promo"
                  className="flex size-9 items-center justify-center bg-black/35 text-white backdrop-blur-xs transition-colors hover:bg-black/55"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Self Pick-up Status Strip */}
      <div className="border-b border-[#E2E8F0] bg-[#F8FAFC]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs sm:px-6 sm:text-sm">
          <div className="flex items-center gap-2 font-semibold text-[#0B1B3B]">
            <Clock className="size-4 shrink-0 text-[#0057FF]" aria-hidden />
            <span>Self pick-up: ASAP (10 - 15 mins)</span>
            <span className="text-[#94A3B8]" aria-hidden>
              ·
            </span>
            <span className="font-medium text-[#64748B]">
              {shop.open ? "Open for online orders" : "Ordering paused"}
            </span>
          </div>
          <span className="text-xs font-semibold text-[#0057FF]">
            {shop.homeContent?.footerLocation || "Counter pickup"}
          </span>
        </div>
      </div>

      {/* Main Content Column */}
      <main className="mx-auto max-w-6xl">
        {/* 4. YOUR RECENT ORDER (Clean Quick Re-Order Strip) */}
        {recentItem ? (
          <section className="border-b border-[#E2E8F0] px-4 py-6 sm:px-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-sm font-extrabold tracking-wide uppercase text-[#0B1B3B] sm:text-base">
                Your Recent Order
              </h2>
              <button
                type="button"
                onClick={handleReorderRecent}
                className="inline-flex h-9 items-center justify-center rounded-full bg-[#0057FF] px-5 text-xs font-extrabold tracking-wide uppercase text-white whitespace-nowrap transition-opacity hover:opacity-95"
              >
                Re-Order
              </button>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <button
                type="button"
                onClick={() =>
                  isDrinkMenuItem(recentItem)
                    ? setCustomizingDrink(recentItem)
                    : addSimpleItem(recentItem)
                }
                className="flex min-w-0 items-center gap-4 text-left group"
              >
                <div className="size-20 shrink-0 overflow-hidden rounded-xl bg-[#F1F5F9] sm:size-24">
                  {resolveMenuImage(recentItem.image, menuImages) ? (
                    <img
                      src={resolveMenuImage(recentItem.image, menuImages)}
                      alt={recentItem.name}
                      referrerPolicy="no-referrer"
                      className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center text-[#94A3B8]">
                      <Coffee className="size-7" />
                    </div>
                  )}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-[#0B1B3B] sm:text-base">
                    {recentItem.name}
                  </p>
                  <p className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#0057FF]">
                    {money(recentItem.price, shop.currency)}.00
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">Iced · 12oz Regular · 100% sweet</p>
                </div>
              </button>
            </div>
          </section>
        ) : null}

        {/* 5. OUR SIGNATURES Spotlight Carousel */}
        {currentSignature ? (
          <section id="signatures" className="border-b border-[#E2E8F0] px-4 py-8 sm:px-6">
            <h2 className="text-center font-display text-xl font-extrabold tracking-wide uppercase text-[#0057FF] sm:text-2xl">
              Our Signatures
            </h2>

            <div className="mt-6 flex items-center justify-center gap-4 sm:gap-10">
              <button
                type="button"
                onClick={() =>
                  setSignatureIndex(
                    (i) => (i - 1 + signatureDrinks.length) % signatureDrinks.length,
                  )
                }
                aria-label="Previous signature drink"
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#0B1B3B] transition-colors hover:border-[#0057FF] hover:text-[#0057FF]"
              >
                <ChevronLeft className="size-5" />
              </button>

              <div className="flex flex-col items-center text-center">
                <div className="flex items-center gap-6">
                  <button
                    type="button"
                    onClick={() => setCustomizingDrink(currentSignature)}
                    className="group relative size-44 overflow-hidden rounded-2xl bg-[#F8FAFC] sm:size-56"
                  >
                    {resolveMenuImage(currentSignature.image, menuImages) ? (
                      <img
                        src={resolveMenuImage(currentSignature.image, menuImages)}
                        alt={currentSignature.name}
                        referrerPolicy="no-referrer"
                        className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex size-full items-center justify-center text-[#94A3B8]">
                        <Coffee className="size-10" />
                      </div>
                    )}
                  </button>

                  {nextSignature ? (
                    <button
                      type="button"
                      onClick={() => setSignatureIndex((i) => (i + 1) % signatureDrinks.length)}
                      aria-label={`Next signature: ${nextSignature.name}`}
                      className="hidden size-32 overflow-hidden rounded-2xl bg-[#F8FAFC] opacity-55 transition-opacity hover:opacity-85 sm:block"
                    >
                      {resolveMenuImage(nextSignature.image, menuImages) ? (
                        <img
                          src={resolveMenuImage(nextSignature.image, menuImages)}
                          alt={nextSignature.name}
                          referrerPolicy="no-referrer"
                          className="size-full object-cover"
                        />
                      ) : null}
                    </button>
                  ) : null}
                </div>

                <h3 className="mt-4 font-display text-xl font-extrabold tracking-tight uppercase text-[#0B1B3B] sm:text-2xl">
                  {currentSignature.name}
                </h3>
                <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#64748B] sm:text-sm">
                  Crafted with freshly pulled espresso and creamy milk.{" "}
                  {getMenuItemDisplayInfo(currentSignature).summaryLabel}.
                </p>

                <div className="mt-3 flex items-center justify-center gap-4 text-xs font-semibold text-[#0057FF]">
                  {getMenuItemDisplayInfo(currentSignature).options.allowIced ? (
                    <span className="inline-flex items-center gap-1">
                      <Snowflake className="size-3.5" aria-hidden />
                      Iced
                    </span>
                  ) : null}
                  {getMenuItemDisplayInfo(currentSignature).options.allowHot ? (
                    <span className="inline-flex items-center gap-1">
                      <Flame className="size-3.5" aria-hidden />
                      Hot
                    </span>
                  ) : null}
                  <span className="font-mono font-bold tabular-nums text-[#0B1B3B]">
                    {money(currentSignature.price, shop.currency)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setCustomizingDrink(currentSignature)}
                  className="mt-4 inline-flex h-10 items-center gap-2 rounded-full bg-[#0057FF] px-6 text-xs font-extrabold tracking-wide uppercase text-white transition-opacity hover:opacity-95"
                >
                  <Plus className="size-3.5" aria-hidden />
                  <span>Customize &amp; Add</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSignatureIndex((i) => (i + 1) % signatureDrinks.length)}
                aria-label="Next signature drink"
                className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-[#0B1B3B] transition-colors hover:border-[#0057FF] hover:text-[#0057FF]"
              >
                <ChevronRight className="size-5" />
              </button>
            </div>
          </section>
        ) : null}

        {/* 6. Search Bar + Sticky Underlined Category Tabs */}
        <div className="sticky top-14 z-20 bg-white/95 backdrop-blur">
          <div className="px-4 pt-4 pb-2 sm:px-6">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-[#0057FF]"
                aria-hidden
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search drinks or pastries..."
                className="h-11 w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] pr-10 pl-10 text-sm text-[#0B1B3B] placeholder:text-[#94A3B8] focus:border-[#0057FF] focus:bg-white focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-full bg-[#E2E8F0] text-[#475569] hover:bg-[#CBD5E1]"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
          </div>

          {/* Clean Underlined Horizontal Category Tabs (NO pills) */}
          {categories.length > 0 ? (
            <nav
              aria-label="Menu categories"
              className="flex items-stretch gap-1 overflow-x-auto border-b border-[#E2E8F0] px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6"
            >
              {categories.map((cat) => {
                const active = currentCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`relative h-11 shrink-0 border-b-2 px-4 text-xs font-extrabold tracking-wider uppercase whitespace-nowrap transition-colors sm:text-sm ${
                      active
                        ? "border-[#0057FF] text-[#0057FF]"
                        : "border-transparent text-[#64748B] hover:text-[#0B1B3B]"
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </nav>
          ) : null}
        </div>

        {/* 7. Clean 2-Column Mobile / 4-Column Desktop Square Product Grid */}
        <div className="space-y-10 px-4 py-6 sm:px-6 sm:py-8">
          {groupedSections.length === 0 ? (
            <div className="py-14 text-center">
              <p className="font-display text-base font-bold text-[#0B1B3B]">No matching items</p>
              <p className="mt-1 text-sm text-[#64748B]">Try another search term.</p>
            </div>
          ) : (
            groupedSections.map((group) => (
              <section
                key={group.category}
                id={categoryId(group.category)}
                className="scroll-mt-40"
              >
                <div className="mb-4 flex items-baseline justify-between gap-2">
                  <h2 className="font-display text-base font-extrabold tracking-wide uppercase text-[#0B1B3B] sm:text-lg">
                    {group.category}
                  </h2>
                  <span className="text-xs font-medium text-[#64748B]">
                    {group.items.length} {group.items.length === 1 ? "item" : "items"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4 lg:gap-x-6">
                  {group.items.map((item) => {
                    const imgSrc = resolveMenuImage(item.image, menuImages);
                    const isDrink = isDrinkMenuItem(item);
                    const info = getMenuItemDisplayInfo(item);
                    const inCartQty = qtyByItemId[item.id] ?? 0;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={item.soldOut}
                        onClick={() => {
                          if (isDrink) {
                            setCustomizingDrink(item);
                          } else {
                            addSimpleItem(item);
                          }
                        }}
                        className={`group flex flex-col text-left transition-transform duration-150 ${
                          item.soldOut
                            ? "cursor-not-allowed opacity-55"
                            : "cursor-pointer active:scale-[0.985]"
                        }`}
                      >
                        {/* Clean 1:1 Square Product Photo (No Card Border Clutter) */}
                        <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#F1F5F9]">
                          {imgSrc ? (
                            <img
                              src={imgSrc}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                            />
                          ) : (
                            <div className="flex size-full items-center justify-center text-[#94A3B8]">
                              <Coffee className="size-9" />
                            </div>
                          )}

                          {item.soldOut ? (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/45">
                              <span className="bg-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0B1B3B]">
                                Sold Out
                              </span>
                            </div>
                          ) : inCartQty > 0 ? (
                            <span className="absolute right-2.5 bottom-2.5 flex size-7 items-center justify-center rounded-full bg-[#0057FF] font-mono text-xs font-extrabold tabular-nums text-white shadow-sm">
                              {inCartQty}
                            </span>
                          ) : (
                            <span
                              aria-hidden
                              className="absolute right-2.5 bottom-2.5 flex size-8 items-center justify-center rounded-full bg-white/95 text-[#0057FF] shadow-sm transition-colors group-hover:bg-[#0057FF] group-hover:text-white"
                            >
                              <Plus className="size-4" />
                            </span>
                          )}
                        </div>

                        {/* Clean Open Typography Directly Under Photo */}
                        <h3 className="mt-2.5 line-clamp-2 text-sm font-semibold leading-snug text-[#0B1B3B] sm:text-[15px]">
                          {item.name}
                        </h3>
                        <p className="mt-1 font-mono text-sm font-bold tabular-nums text-[#0057FF]">
                          {money(item.price, shop.currency)}.00
                        </p>
                        {isDrink ? (
                          <p className="mt-0.5 truncate text-xs text-[#64748B]">
                            {info.summaryLabel}
                          </p>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </main>

      {/* 8. Sticky Bottom Promo Strip + Order Now Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30">
        {/* Subtle Promo Upsell Strip */}
        <div className="border-t border-[#FFD400]/60 bg-[#FFF9DB]">
          <div className="mx-auto flex max-w-6xl items-center justify-center gap-2 px-4 py-2 text-center text-xs font-semibold text-[#0B1B3B] sm:px-6">
            <Ticket className="size-4 shrink-0 text-[#0057FF]" aria-hidden />
            {cartSummary.hasPastry ? (
              <span>Bundle applied · You&apos;re earning loyalty stamps on this order.</span>
            ) : pastrySample ? (
              <span>
                Add <strong className="font-bold">{pastrySample.name}</strong> to your cart to apply
                the ₱20 pairing promo.
              </span>
            ) : (
              <span>Collect 8 loyalty stamps for 1 free handcrafted drink.</span>
            )}
          </div>
        </div>

        {/* Bottom Cart Bar */}
        <div className="border-t border-[#E2E8F0] bg-white pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
            <div>
              <p className="text-[11px] font-bold tracking-wider uppercase text-[#64748B]">
                {cartSummary.count} item(s) in cart
              </p>
              <p className="font-mono text-lg font-extrabold leading-tight tabular-nums text-[#0057FF] sm:text-xl">
                {money(cartSummary.total, shop.currency)}.00
              </p>
            </div>

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex h-11 min-w-[144px] items-center justify-center rounded-full bg-[#0057FF] px-6 text-xs font-extrabold tracking-wider uppercase text-white whitespace-nowrap transition-opacity hover:opacity-95 sm:text-sm"
            >
              Order Now
            </button>
          </div>
        </div>
      </div>

      {/* Real Drink Customizer Sheet */}
      <DrinkCustomizerSheet
        item={customizingDrink}
        currency={shop.currency}
        onClose={() => setCustomizingDrink(null)}
        onAddToCart={(sel) => {
          addDrinkSelection(sel);
          setCustomizingDrink(null);
        }}
      />

      {/* Interactive Preview Cart Drawer */}
      <Drawer open={cartOpen} onOpenChange={setCartOpen}>
        <DrawerContent className="max-h-[85dvh] rounded-t-3xl">
          <div className="mx-auto w-full max-w-md overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            <DrawerHeader className="px-0 text-left">
              <DrawerTitle className="font-display text-lg font-extrabold text-[#0B1B3B]">
                Your Order Preview
              </DrawerTitle>
              <DrawerDescription className="text-xs text-[#64748B]">
                Preview cart — checkout stays on your live storefront until you approve this layout.
              </DrawerDescription>
            </DrawerHeader>

            {cart.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#64748B]">
                Your preview cart is empty. Tap any drink or pastry to test adding it.
              </div>
            ) : (
              <div className="space-y-3 py-2">
                {cart.map((entry) => {
                  const item = itemById.get(entry.itemId);
                  if (!item) return null;
                  const unitPrice = resolveOrderLineUnitPrice(
                    item,
                    entry.size,
                    cartEntryToAddons(entry),
                  );
                  const subtitle = formatCartEntrySubtitle(entry);
                  return (
                    <div
                      key={entry.key}
                      className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#0B1B3B]">{item.name}</p>
                        {subtitle ? (
                          <p className="truncate text-xs text-[#64748B]">{subtitle}</p>
                        ) : null}
                        <p className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#0057FF]">
                          {money(unitPrice * entry.qty, shop.currency)}.00
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateEntryQty(entry.key, -1)}
                          aria-label={`Remove one ${item.name}`}
                          className="flex size-8 items-center justify-center rounded-full border border-[#E2E8F0] text-[#0B1B3B] hover:border-[#0057FF]"
                        >
                          <Minus className="size-3.5" />
                        </button>
                        <span className="min-w-5 text-center font-mono text-sm font-bold tabular-nums">
                          {entry.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateEntryQty(entry.key, 1)}
                          aria-label={`Add one ${item.name}`}
                          className="flex size-8 items-center justify-center rounded-full border border-[#E2E8F0] text-[#0B1B3B] hover:border-[#0057FF]"
                        >
                          <Plus className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between pt-2">
                  <span className="text-sm font-bold text-[#0B1B3B]">Total</span>
                  <span className="font-mono text-lg font-extrabold tabular-nums text-[#0057FF]">
                    {money(cartSummary.total, shop.currency)}.00
                  </span>
                </div>

                <Button
                  type="button"
                  onClick={() => {
                    toast.success(
                      "Looks good! Say 'apply it' in chat to make this your live menu.",
                    );
                    setCartOpen(false);
                  }}
                  className="mt-2 h-11 w-full rounded-full bg-[#0057FF] text-sm font-extrabold text-white hover:bg-[#0046D5]"
                >
                  Confirm Preview Order
                </Button>
              </div>
            )}
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
