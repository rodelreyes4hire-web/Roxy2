import { useServerFn } from "@tanstack/react-start";
import {
  AlignCenter,
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { prepareBannerSlideImage } from "@/components/staff/photo-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { menuImages } from "@/lib/menu-images";
import {
  BANNER_BUTTON_COLOR_PRESETS,
  DEFAULT_FEATURED_BANNER,
  buildDefaultBannerSlides,
  money,
  resolveMenuImage,
  sanitizeBannerUrl,
  type BannerSlide,
  type BannerTextAlign,
  type CafeSnapshot,
  type FeaturedBanner,
  type FeaturedBannerActionType,
} from "@/lib/shop";
import { deleteHeroBannerAsset, uploadHeroBannerAsset } from "@/lib/shop.functions";

interface HeroBannerManagerProps {
  cafe: CafeSnapshot;
  busy: boolean;
  onPublish: (banner: FeaturedBanner) => void;
}

const MAX_SLIDES = 8;

const AUTOPLAY_OPTIONS = [
  { value: 0, label: "Off (Manual)" },
  { value: 4, label: "Every 4s" },
  { value: 6, label: "Every 6s (Default)" },
  { value: 10, label: "Every 10s" },
];

function makeSlideId(): string {
  return `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function resolveSlideImageSrc(imageUrl: string): string {
  return resolveMenuImage(imageUrl, menuImages) || imageUrl;
}

function extractInitialSlides(raw: FeaturedBanner | undefined): BannerSlide[] {
  if (raw?.slides && raw.slides.length > 0) {
    return raw.slides.map((s) => ({
      id: s.id || makeSlideId(),
      imageUrl: s.imageUrl,
      badge: s.badge ?? "",
      title: s.title ?? "",
      subtitle: s.subtitle ?? "",
      buttonText: s.buttonText ?? "",
      buttonBgColor: s.buttonBgColor ?? "#FFD400",
      buttonTextColor: s.buttonTextColor ?? "#0B1B3B",
      badgeBgColor: s.badgeBgColor ?? "#FFD400",
      textColor: s.textColor ?? "#FFFFFF",
      textAlign: s.textAlign ?? "left",
      overlayDim: typeof s.overlayDim === "number" ? s.overlayDim : 0,
      actionType: s.actionType ?? "none",
      actionTarget: s.actionTarget ?? "",
      syncMenuCategory: s.syncMenuCategory ?? "",
      openInNewTab: Boolean(s.openInNewTab),
    }));
  }

  // Migrate any legacy single custom desktop image into Slide 1 so nothing is lost
  if (raw?.enabled && raw.displayMode === "custom" && raw.customImageDataUrl?.trim()) {
    return [
      {
        id: "slide-1",
        imageUrl: raw.customImageDataUrl.trim(),
        badge: raw.badge ?? "",
        title: raw.bannerTitle ?? "",
        subtitle: raw.bannerDescription ?? "",
        buttonText: raw.bannerButtonText ?? "",
        buttonBgColor: "#FFD400",
        buttonTextColor: "#0B1B3B",
        badgeBgColor: "#FFD400",
        textColor: "#FFFFFF",
        textAlign: "left",
        overlayDim: 0,
        actionType: raw.bannerActionType ?? "none",
        actionTarget: raw.bannerActionTarget ?? "",
        syncMenuCategory: "",
        openInNewTab: Boolean(raw.bannerOpenInNewTab),
      },
    ];
  }

  return [];
}

interface CarouselConfigState {
  autoPlaySeconds: number;
  syncMenuOnSlideChange: boolean;
  showSlideArrows: boolean;
  showSlideDots: boolean;
}

function extractCarouselConfig(raw: FeaturedBanner | undefined): CarouselConfigState {
  return {
    autoPlaySeconds: typeof raw?.autoPlaySeconds === "number" ? raw.autoPlaySeconds : 6,
    syncMenuOnSlideChange: Boolean(raw?.syncMenuOnSlideChange),
    showSlideArrows: raw?.showSlideArrows !== false,
    showSlideDots: raw?.showSlideDots !== false,
  };
}

export function HeroBannerManager({ cafe, busy, onPublish }: HeroBannerManagerProps) {
  const defaultItemId = cafe.items[0]?.id ?? DEFAULT_FEATURED_BANNER.itemId;
  const isPointsLoyalty = cafe.settings.loyalty?.mode === "points";
  const rewardsButtonLabel = isPointsLoyalty ? "Open Points Card" : "Open Stamp Card";

  const publishedSlides = useMemo(
    () => extractInitialSlides(cafe.settings.featuredBanner),
    [cafe.settings.featuredBanner],
  );
  const publishedConfig = useMemo(
    () => extractCarouselConfig(cafe.settings.featuredBanner),
    [cafe.settings.featuredBanner],
  );

  const [slides, setSlides] = useState<BannerSlide[]>(publishedSlides);
  const [carouselConfig, setCarouselConfig] = useState<CarouselConfigState>(publishedConfig);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [stagedUploadUrls, setStagedUploadUrls] = useState<string[]>([]);

  const addSlideInputRef = useRef<HTMLInputElement | null>(null);
  const replaceSlideInputRef = useRef<HTMLInputElement | null>(null);

  const callUploadAsset = useServerFn(uploadHeroBannerAsset);
  const callDeleteAsset = useServerFn(deleteHeroBannerAsset);

  useEffect(() => {
    setSlides(publishedSlides);
    setCarouselConfig(publishedConfig);
    setSelectedIndex((prev) =>
      publishedSlides.length === 0 ? 0 : Math.min(prev, publishedSlides.length - 1),
    );
    setStagedUploadUrls([]);
  }, [publishedSlides, publishedConfig]);

  const categories = useMemo(
    () => [...new Set(cafe.items.map((item) => item.category))],
    [cafe.items],
  );

  const safeIndex = slides.length === 0 ? 0 : Math.min(selectedIndex, slides.length - 1);
  const activeSlide = slides[safeIndex] ?? null;

  const hasUnsavedChanges =
    JSON.stringify(slides) !== JSON.stringify(publishedSlides) ||
    JSON.stringify(carouselConfig) !== JSON.stringify(publishedConfig);

  const hasInvalidUrl = slides.some(
    (s) =>
      s.actionType === "url" &&
      Boolean(s.actionTarget?.trim()) &&
      !sanitizeBannerUrl(s.actionTarget),
  );

  function updateSlide(index: number, patch: Partial<BannerSlide>) {
    setSlides((prev) => prev.map((slide, i) => (i === index ? { ...slide, ...patch } : slide)));
  }

  function handleLoadDefaultSlides() {
    const starter = buildDefaultBannerSlides({
      cafeName: cafe.settings.cafeName,
      currency: cafe.settings.currency,
      items: cafe.items,
      loyalty: cafe.settings.loyalty,
      featuredItemId: cafe.settings.featuredBanner?.itemId,
    });
    setSlides(starter);
    setSelectedIndex(0);
    setCarouselConfig((prev) => ({ ...prev, syncMenuOnSlideChange: true }));
    toast.success(
      "Loaded the 3 default slides! Customize any button, item, color, or menu link, then Save & Publish.",
    );
  }

  async function handleAddSlideFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const remainingSlots = MAX_SLIDES - slides.length;
    if (remainingSlots <= 0) {
      toast.error(`You can add up to ${MAX_SLIDES} banner slides.`);
      return;
    }

    const files = Array.from(fileList).slice(0, remainingSlots);
    setUploading(true);
    try {
      const added: BannerSlide[] = [];
      const newUrls: string[] = [];

      for (const file of files) {
        const prepared = await prepareBannerSlideImage(file);
        const result = await callUploadAsset({
          data: { variant: "desktop", dataUrl: prepared },
        });
        newUrls.push(result.url);
        added.push({
          id: makeSlideId(),
          imageUrl: result.url,
          badge: "",
          title: "",
          subtitle: "",
          buttonText: "",
          buttonBgColor: "#FFD400",
          buttonTextColor: "#0B1B3B",
          badgeBgColor: "#FFD400",
          textColor: "#FFFFFF",
          textAlign: "left",
          overlayDim: 0,
          actionType: "none",
          actionTarget: "",
          syncMenuCategory: "",
          openInNewTab: false,
        });
      }

      setStagedUploadUrls((prev) => [...prev, ...newUrls]);
      setSlides((prev) => {
        const next = [...prev, ...added];
        setSelectedIndex(next.length - 1);
        return next;
      });
      toast.success(
        added.length === 1
          ? "Banner slide uploaded! Click Save & Publish to go live."
          : `${added.length} banner slides uploaded! Click Save & Publish to go live.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload banner image.");
    } finally {
      setUploading(false);
      if (addSlideInputRef.current) addSlideInputRef.current.value = "";
    }
  }

  async function handleReplaceActiveSlide(file: File | undefined) {
    if (!file || !activeSlide) return;
    setUploading(true);
    try {
      const prepared = await prepareBannerSlideImage(file);
      const result = await callUploadAsset({
        data: { variant: "desktop", dataUrl: prepared },
      });

      if (stagedUploadUrls.includes(activeSlide.imageUrl)) {
        void callDeleteAsset({ data: { url: activeSlide.imageUrl } }).catch(() => undefined);
      }

      setStagedUploadUrls((prev) => [...prev, result.url]);
      updateSlide(safeIndex, { imageUrl: result.url });
      toast.success("Slide image replaced! Click Save & Publish to go live.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not replace banner image.");
    } finally {
      setUploading(false);
      if (replaceSlideInputRef.current) replaceSlideInputRef.current.value = "";
    }
  }

  function handleMoveSlide(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= slides.length) return;
    setSlides((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      if (!moved) return prev;
      next.splice(target, 0, moved);
      return next;
    });
    setSelectedIndex(target);
  }

  function handleDeleteSlide(index: number) {
    const removed = slides[index];
    if (removed && stagedUploadUrls.includes(removed.imageUrl)) {
      void callDeleteAsset({ data: { url: removed.imageUrl } }).catch(() => undefined);
      setStagedUploadUrls((prev) => prev.filter((u) => u !== removed.imageUrl));
    }
    setSlides((prev) => {
      const next = prev.filter((_, i) => i !== index);
      setSelectedIndex((curr) => {
        if (next.length === 0) return 0;
        if (curr >= next.length) return next.length - 1;
        return curr;
      });
      return next;
    });
  }

  function handleActionTypeChange(nextType: FeaturedBannerActionType) {
    if (!activeSlide) return;
    const patch: Partial<BannerSlide> = { actionType: nextType };
    const currentBtn = activeSlide.buttonText?.trim() ?? "";
    const isDefaultBtn =
      !currentBtn ||
      currentBtn === "Browse Menu" ||
      currentBtn === "Open Stamp Card" ||
      currentBtn === "Open Points Card" ||
      currentBtn.startsWith("Order ") ||
      currentBtn.startsWith("Explore ");

    if (nextType === "menu") {
      patch.actionTarget = "";
      if (isDefaultBtn) patch.buttonText = "Browse Menu";
      if (!activeSlide.syncMenuCategory) patch.syncMenuCategory = "All";
    } else if (nextType === "category") {
      const targetCat = categories[0] ?? "";
      patch.actionTarget = targetCat;
      if (isDefaultBtn && targetCat) patch.buttonText = `Explore ${targetCat}`;
      if (targetCat) patch.syncMenuCategory = targetCat;
    } else if (nextType === "item") {
      const firstItem = cafe.items[0];
      patch.actionTarget = firstItem?.id ?? "";
      if (isDefaultBtn && firstItem) patch.buttonText = `Order ${firstItem.name}`;
      if (firstItem) patch.syncMenuCategory = firstItem.category;
    } else if (nextType === "rewards") {
      patch.actionTarget = "#loyalty-section";
      if (isDefaultBtn) patch.buttonText = rewardsButtonLabel;
    } else if (nextType === "url") {
      patch.actionTarget = "";
      if (!currentBtn) patch.buttonText = "Learn More";
    } else {
      patch.actionTarget = "";
    }

    updateSlide(safeIndex, patch);
  }

  function handleTargetItemChange(nextItemId: string) {
    if (!activeSlide) return;
    const prevItem = cafe.items.find((i) => i.id === activeSlide.actionTarget);
    const nextItem = cafe.items.find((i) => i.id === nextItemId);
    const patch: Partial<BannerSlide> = { actionTarget: nextItemId };

    if (nextItem) {
      const btn = activeSlide.buttonText?.trim() ?? "";
      if (!btn || btn.startsWith("Order ")) {
        patch.buttonText = `Order ${nextItem.name}`;
      }
      if (!activeSlide.title?.trim() || (prevItem && activeSlide.title.trim() === prevItem.name)) {
        patch.title = nextItem.name;
      }
      if (
        !activeSlide.syncMenuCategory ||
        (prevItem && activeSlide.syncMenuCategory === prevItem.category)
      ) {
        patch.syncMenuCategory = nextItem.category;
      }
      // If the slide currently uses a menu item photo, follow the newly picked item's photo too
      if (prevItem && activeSlide.imageUrl === prevItem.image && nextItem.image) {
        patch.imageUrl = nextItem.image;
      }
    }

    updateSlide(safeIndex, patch);
  }

  function handleTargetCategoryChange(nextCategory: string) {
    if (!activeSlide) return;
    const patch: Partial<BannerSlide> = {
      actionTarget: nextCategory,
      syncMenuCategory: nextCategory,
    };
    const btn = activeSlide.buttonText?.trim() ?? "";
    if (!btn || btn.startsWith("Explore ")) {
      patch.buttonText = `Explore ${nextCategory}`;
    }
    updateSlide(safeIndex, patch);
  }

  function handleDiscard() {
    const publishedUrls = new Set(publishedSlides.map((s) => s.imageUrl));
    for (const url of stagedUploadUrls) {
      if (!publishedUrls.has(url)) {
        void callDeleteAsset({ data: { url } }).catch(() => undefined);
      }
    }
    setStagedUploadUrls([]);
    setSlides(publishedSlides);
    setCarouselConfig(publishedConfig);
    setSelectedIndex(0);
    toast.info("Reverted draft changes to your currently published banner slides.");
  }

  function handlePublish() {
    if (hasInvalidUrl) {
      toast.error("Enter a valid button URL starting with https://, http://, /, or #.");
      return;
    }

    const cleanedSlides: BannerSlide[] = slides.map((s, idx) => ({
      id: s.id || `slide-${idx + 1}`,
      imageUrl: s.imageUrl,
      badge: s.badge?.trim() ?? "",
      title: s.title?.trim() ?? "",
      subtitle: s.subtitle?.trim() ?? "",
      buttonText: s.buttonText?.trim() ?? "",
      buttonBgColor: s.buttonBgColor || "#FFD400",
      buttonTextColor: s.buttonTextColor || "#0B1B3B",
      badgeBgColor: s.badgeBgColor || "#FFD400",
      textColor: s.textColor || "#FFFFFF",
      textAlign: s.textAlign === "center" ? "center" : "left",
      overlayDim: Math.max(0, Math.min(70, Math.round(s.overlayDim ?? 0))),
      actionType: s.actionType ?? "none",
      actionTarget: s.actionTarget?.trim() ?? "",
      syncMenuCategory: s.syncMenuCategory?.trim() ?? "",
      openInNewTab: Boolean(s.openInNewTab),
    }));

    const existing = cafe.settings.featuredBanner ?? DEFAULT_FEATURED_BANNER;
    const firstSlide = cleanedSlides[0];
    const linkedItemSlide = cleanedSlides.find(
      (s) =>
        s.actionType === "item" &&
        s.actionTarget &&
        cafe.items.some((item) => item.id === s.actionTarget),
    );

    const clean: FeaturedBanner = {
      ...DEFAULT_FEATURED_BANNER,
      ...existing,
      enabled: true,
      itemId: linkedItemSlide?.actionTarget || existing.itemId || defaultItemId,
      displayMode: cleanedSlides.length > 0 ? "custom" : "product",
      customImageDataUrl: firstSlide?.imageUrl ?? null,
      mobileImageUrl: null,
      bannerTitle: firstSlide?.title ?? "",
      bannerDescription: firstSlide?.subtitle ?? "",
      bannerButtonText: firstSlide?.buttonText ?? "",
      bannerActionType: firstSlide?.actionType ?? "none",
      bannerActionTarget: firstSlide?.actionTarget ?? "",
      bannerOpenInNewTab: Boolean(firstSlide?.openInNewTab),
      autoPlaySeconds: carouselConfig.autoPlaySeconds,
      syncMenuOnSlideChange: carouselConfig.syncMenuOnSlideChange,
      showSlideArrows: carouselConfig.showSlideArrows,
      showSlideDots: carouselConfig.showSlideDots,
      slides: cleanedSlides,
    };

    onPublish(clean);
    setStagedUploadUrls([]);
    toast.success(
      cleanedSlides.length > 0
        ? `Published ${cleanedSlides.length} banner ${cleanedSlides.length === 1 ? "slide" : "slides"} to your storefront!`
        : "Saved banner settings!",
    );
  }

  const activeSlideHasOverlay = Boolean(
    activeSlide?.badge?.trim() || activeSlide?.title?.trim() || activeSlide?.subtitle?.trim(),
  );
  const activeDim = activeSlide?.overlayDim ?? 0;
  const activeTextAlign: BannerTextAlign = activeSlide?.textAlign ?? "left";
  const activeTextColor = activeSlide?.textColor || "#FFFFFF";
  const activeButtonBg = activeSlide?.buttonBgColor || "#FFD400";
  const activeButtonText = activeSlide?.buttonTextColor || "#0B1B3B";
  const activeBadgeBg = activeSlide?.badgeBgColor || "#FFD400";

  return (
    <section className="space-y-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display flex items-center gap-2 text-lg font-extrabold text-[#0B1B3B]">
              <Sparkles className="size-5 text-[#0052FF]" />
              Promo Banner Slides &amp; Buttons
            </h2>
            <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[11px] font-bold text-[#0052FF]">
              16:9 · Customizable Buttons &amp; Menu Sync
            </span>
            {hasUnsavedChanges ? (
              <span className="text-xs font-semibold text-amber-600">· Unsaved changes</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                <Check className="size-3.5" />
                Live
              </span>
            )}
          </div>
          <p className="text-xs text-[#64748B]">
            Customize every slide&apos;s button (Browse Menu, Order Drink, Stamp/Points Card,
            Category, or Link), colors, text, and automatic menu switching when customers change
            banner slides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={addSlideInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => void handleAddSlideFiles(e.target.files)}
          />
          {slides.length === 0 ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy || uploading}
              onClick={handleLoadDefaultSlides}
              className="rounded-xl border-[#0052FF]/30 text-[#0052FF] hover:bg-[#EFF6FF]"
            >
              <Layers className="size-4" />
              Customize Default Slides
            </Button>
          ) : null}
          <Button
            type="button"
            disabled={busy || uploading || slides.length >= MAX_SLIDES}
            onClick={() => addSlideInputRef.current?.click()}
            className="rounded-xl bg-[#0052FF] text-white hover:bg-[#0046D5]"
          >
            <Upload className="size-4" />
            {uploading
              ? "Uploading…"
              : slides.length === 0
                ? "Upload Your Banner Images"
                : "+ Add Slide"}
          </Button>
        </div>
      </div>

      {/* Live 16:9 Single-Size Preview + Slide Strip */}
      <div className="space-y-3">
        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl bg-[#0052FF] text-white shadow-sm">
          {activeSlide ? (
            <>
              <img
                src={resolveSlideImageSrc(activeSlide.imageUrl)}
                alt={activeSlide.title?.trim() || `Promo banner slide ${safeIndex + 1}`}
                referrerPolicy="no-referrer"
                className="size-full object-cover object-center"
              />
              {activeDim > 0 ? (
                <div
                  className="pointer-events-none absolute inset-0"
                  style={{ backgroundColor: `rgba(0, 0, 0, ${activeDim / 100})` }}
                />
              ) : null}

              {/* Storefront-accurate layout: Top/middle copy + pinned bottom CTA, dots, arrows */}
              <div className="absolute inset-0 flex flex-col justify-between p-4 sm:p-6">
                <div className="min-h-0 flex-1">
                  {activeSlideHasOverlay ? (
                    <div
                      className={`max-w-md space-y-1.5 sm:space-y-2 ${
                        activeTextAlign === "center" ? "mx-auto text-center" : "text-left"
                      }`}
                      style={{ color: activeTextColor }}
                    >
                      {activeSlide.badge?.trim() ? (
                        <span
                          className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#0B1B3B]"
                          style={{ backgroundColor: activeBadgeBg }}
                        >
                          {activeSlide.badge.trim()}
                        </span>
                      ) : null}
                      {activeSlide.title?.trim() ? (
                        <h3 className="font-display text-lg font-extrabold leading-tight sm:text-2xl">
                          {activeSlide.title.trim()}
                        </h3>
                      ) : null}
                      {activeSlide.subtitle?.trim() ? (
                        <p className="line-clamp-2 text-xs opacity-90 sm:text-sm">
                          {activeSlide.subtitle.trim()}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                {/* Bottom bar: CTA left · Dots center · Arrows right */}
                <div className="z-10 mt-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center">
                    {activeSlide.buttonText?.trim() ? (
                      <span
                        className="inline-flex h-8 items-center gap-1.5 rounded-full px-4 font-display text-[11px] font-extrabold uppercase tracking-wide shadow-md sm:h-9 sm:text-xs"
                        style={{ backgroundColor: activeButtonBg, color: activeButtonText }}
                      >
                        {activeSlide.buttonText.trim()}
                        <ArrowRight className="size-3.5" />
                      </span>
                    ) : null}
                  </div>

                  {slides.length > 1 && carouselConfig.showSlideDots ? (
                    <div className="flex items-center gap-1.5 rounded-full bg-black/25 px-2 py-1 backdrop-blur-xs">
                      {slides.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setSelectedIndex(idx)}
                          aria-label={`Preview slide ${idx + 1}`}
                          className={`h-2 rounded-full transition-all ${
                            idx === safeIndex
                              ? "w-6 bg-[#FFD400]"
                              : "w-2 bg-white/55 hover:bg-white"
                          }`}
                        />
                      ))}
                    </div>
                  ) : null}

                  {slides.length > 1 && carouselConfig.showSlideArrows ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedIndex((prev) => (prev - 1 + slides.length) % slides.length)
                        }
                        aria-label="Previous preview slide"
                        className="flex size-7 items-center justify-center rounded-full bg-white/90 text-[#0052FF] hover:bg-white sm:size-8"
                      >
                        <ChevronLeft className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedIndex((prev) => (prev + 1) % slides.length)}
                        aria-label="Next preview slide"
                        className="flex size-7 items-center justify-center rounded-full bg-white/90 text-[#0052FF] hover:bg-white sm:size-8"
                      >
                        <ChevronRight className="size-4" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-3 p-6 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-[#FFD400] text-[#0B1B3B] shadow-sm">
                <ImagePlus className="size-6" />
              </span>
              <div className="space-y-1">
                <p className="font-display text-base font-extrabold text-white">
                  Customize your banner buttons, slides &amp; menu sync
                </p>
                <p className="max-w-md text-xs text-white/85">
                  Load the 3 starter slides (Browse Menu, Order Drink, {rewardsButtonLabel}) to edit
                  every button right away, or upload your own 16:9 images.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button
                  type="button"
                  disabled={busy || uploading}
                  onClick={handleLoadDefaultSlides}
                  className="rounded-full bg-[#FFD400] font-extrabold text-[#0B1B3B] hover:bg-[#F5CB00]"
                >
                  <Layers className="size-4" />
                  Customize Default Slides
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || uploading}
                  onClick={() => addSlideInputRef.current?.click()}
                  className="rounded-full border-white/35 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  <Upload className="size-4" />
                  Upload Images
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Slide Thumbnails Strip */}
        {slides.length > 0 ? (
          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
            {slides.map((slide, idx) => {
              const selected = idx === safeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setSelectedIndex(idx)}
                  className={`group relative aspect-[16/9] w-28 shrink-0 overflow-hidden rounded-xl border-2 transition-all sm:w-32 ${
                    selected
                      ? "border-[#0052FF] ring-2 ring-[#0052FF]/25"
                      : "border-[#E2E8F0] opacity-80 hover:opacity-100"
                  }`}
                >
                  <img
                    src={resolveSlideImageSrc(slide.imageUrl)}
                    alt={`Slide ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="size-full object-cover"
                  />
                  <span
                    className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      selected ? "bg-[#0052FF] text-white" : "bg-black/60 text-white"
                    }`}
                  >
                    #{idx + 1}
                  </span>
                  {slide.syncMenuCategory ? (
                    <span className="absolute bottom-1 right-1 max-w-[85%] truncate rounded-full bg-[#FFD400] px-1.5 py-0.5 text-[9px] font-extrabold text-[#0B1B3B]">
                      {slide.syncMenuCategory}
                    </span>
                  ) : null}
                </button>
              );
            })}

            {slides.length < MAX_SLIDES ? (
              <button
                type="button"
                disabled={busy || uploading}
                onClick={() => addSlideInputRef.current?.click()}
                className="flex aspect-[16/9] w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#CBD5E1] bg-[#F8FAFC] text-[#64748B] transition-colors hover:border-[#0052FF] hover:text-[#0052FF] sm:w-32"
              >
                <Plus className="size-4" />
                <span className="text-[11px] font-bold">Add Slide</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Selected Slide Controls */}
      {activeSlide ? (
        <div className="space-y-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-[#0B1B3B]">
              Editing Slide #{safeIndex + 1} of {slides.length}
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                ref={replaceSlideInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => void handleReplaceActiveSlide(e.target.files?.[0])}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || uploading}
                onClick={() => replaceSlideInputRef.current?.click()}
                className="h-8 rounded-lg bg-white text-xs font-semibold"
              >
                <ImagePlus className="size-3.5" />
                Replace Photo
              </Button>
              {cafe.items.length > 0 ? (
                <select
                  aria-label="Use a menu item photo"
                  value=""
                  onChange={(e) => {
                    const picked = cafe.items.find((i) => i.id === e.target.value);
                    if (picked?.image) {
                      updateSlide(safeIndex, { imageUrl: picked.image });
                      toast.success(`Swapped slide photo to ${picked.name}`);
                    }
                  }}
                  className="h-8 rounded-lg border border-input bg-white px-2 text-xs font-medium text-[#0B1B3B]"
                >
                  <option value="">Use menu photo…</option>
                  {cafe.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              ) : null}
              {slides.length > 1 ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safeIndex === 0}
                    onClick={() => handleMoveSlide(safeIndex, -1)}
                    aria-label="Move slide left"
                    className="h-8 rounded-lg bg-white px-2 text-xs"
                  >
                    <ArrowLeft className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={safeIndex === slides.length - 1}
                    onClick={() => handleMoveSlide(safeIndex, 1)}
                    aria-label="Move slide right"
                    className="h-8 rounded-lg bg-white px-2 text-xs"
                  >
                    <ArrowRight className="size-3.5" />
                  </Button>
                </>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDeleteSlide(safeIndex)}
                className="h-8 rounded-lg border-red-200 bg-white px-2.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="size-3.5" />
                Remove
              </Button>
            </div>
          </div>

          {/* Quick Button Preset Bar */}
          <div className="space-y-2 border-t border-[#E2E8F0] pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Quick Button Action Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "menu", label: "Browse Menu" },
                  { id: "item", label: "Order Drink / Item" },
                  { id: "rewards", label: rewardsButtonLabel },
                  { id: "category", label: "Jump to Category" },
                  { id: "url", label: "Custom Link" },
                  { id: "none", label: "No Button" },
                ] as const
              ).map((preset) => {
                const isSelected = (activeSlide.actionType ?? "none") === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleActionTypeChange(preset.id)}
                    className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors ${
                      isSelected
                        ? "border-[#0052FF] bg-[#0052FF] text-white"
                        : "border-[#CBD5E1] bg-white text-[#334155] hover:border-[#0052FF] hover:text-[#0052FF]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Button Text, Destination & Menu Sync */}
          <div className="grid gap-3 border-t border-[#E2E8F0] pt-3 sm:grid-cols-2">
            <div className="grid gap-1">
              <Label htmlFor="slide-btn-text" className="text-xs text-[#475569]">
                Button text (bottom-left of banner)
              </Label>
              <Input
                id="slide-btn-text"
                maxLength={40}
                placeholder="e.g. Browse Menu, Order Spanish Latte"
                value={activeSlide.buttonText ?? ""}
                onChange={(e) => updateSlide(safeIndex, { buttonText: e.target.value })}
                className="h-9 bg-white text-xs"
              />
            </div>

            <div className="grid gap-1">
              <Label htmlFor="slide-action" className="text-xs text-[#475569]">
                Button click action
              </Label>
              <select
                id="slide-action"
                value={activeSlide.actionType ?? "none"}
                onChange={(e) => handleActionTypeChange(e.target.value as FeaturedBannerActionType)}
                className="h-9 rounded-md border border-input bg-white px-2.5 text-xs text-foreground"
              >
                <option value="menu">Browse Full Menu</option>
                <option value="item">Order Specific Drink / Pastry</option>
                <option value="rewards">{rewardsButtonLabel}</option>
                <option value="category">Jump to Menu Section</option>
                <option value="url">Open Custom Link</option>
                <option value="none">Display only (no click)</option>
              </select>
            </div>

            {activeSlide.actionType === "category" && categories.length > 0 ? (
              <div className="grid gap-1 sm:col-span-2">
                <Label htmlFor="slide-action-cat" className="text-xs text-[#475569]">
                  Target menu section
                </Label>
                <select
                  id="slide-action-cat"
                  value={activeSlide.actionTarget || categories[0] || ""}
                  onChange={(e) => handleTargetCategoryChange(e.target.value)}
                  className="h-9 rounded-md border border-input bg-white px-2.5 text-xs text-foreground"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {activeSlide.actionType === "item" && cafe.items.length > 0 ? (
              <div className="grid gap-1 sm:col-span-2">
                <Label htmlFor="slide-action-item" className="text-xs text-[#475569]">
                  Menu item to order (auto-updates button &amp; featured menu highlight)
                </Label>
                <select
                  id="slide-action-item"
                  value={activeSlide.actionTarget || cafe.items[0]?.id || ""}
                  onChange={(e) => handleTargetItemChange(e.target.value)}
                  className="h-9 rounded-md border border-input bg-white px-2.5 text-xs text-foreground"
                >
                  {cafe.items.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({money(item.price, cafe.settings.currency)}) — {item.category}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {activeSlide.actionType === "url" ? (
              <div className="grid gap-1 sm:col-span-2">
                <Label htmlFor="slide-action-url" className="text-xs text-[#475569]">
                  Destination URL
                </Label>
                <Input
                  id="slide-action-url"
                  maxLength={300}
                  placeholder="https://example.com or #our-menu-section"
                  value={activeSlide.actionTarget ?? ""}
                  onChange={(e) => updateSlide(safeIndex, { actionTarget: e.target.value })}
                  className="h-9 bg-white text-xs"
                />
              </div>
            ) : null}

            <div className="grid gap-1 sm:col-span-2">
              <Label htmlFor="slide-sync-menu" className="text-xs text-[#475569]">
                Switch storefront menu to this category when viewing this slide
              </Label>
              <select
                id="slide-sync-menu"
                value={activeSlide.syncMenuCategory ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  updateSlide(safeIndex, { syncMenuCategory: val });
                  if (val) {
                    setCarouselConfig((prev) => ({ ...prev, syncMenuOnSlideChange: true }));
                  }
                }}
                className="h-9 rounded-md border border-input bg-white px-2.5 text-xs text-foreground"
              >
                <option value="">Keep current menu tab</option>
                <option value="All">All Menu (Show everything)</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Text Overlay Fields */}
          <div className="space-y-3 border-t border-[#E2E8F0] pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Text Overlay (leave blank if your image already has text)
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1">
                <Label htmlFor="slide-badge" className="text-xs text-[#475569]">
                  Small badge
                </Label>
                <Input
                  id="slide-badge"
                  maxLength={40}
                  placeholder="e.g. House Favorite"
                  value={activeSlide.badge ?? ""}
                  onChange={(e) => updateSlide(safeIndex, { badge: e.target.value })}
                  className="h-9 bg-white text-xs"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="slide-title" className="text-xs text-[#475569]">
                  Headline
                </Label>
                <Input
                  id="slide-title"
                  maxLength={80}
                  placeholder="e.g. Summer Matcha Drop"
                  value={activeSlide.title ?? ""}
                  onChange={(e) => updateSlide(safeIndex, { title: e.target.value })}
                  className="h-9 bg-white text-xs"
                />
              </div>
              <div className="grid gap-1 sm:col-span-2">
                <Label htmlFor="slide-subtitle" className="text-xs text-[#475569]">
                  Short description
                </Label>
                <Input
                  id="slide-subtitle"
                  maxLength={180}
                  placeholder="e.g. Buy 2 Spanish Lattes and get a free upsize today."
                  value={activeSlide.subtitle ?? ""}
                  onChange={(e) => updateSlide(safeIndex, { subtitle: e.target.value })}
                  className="h-9 bg-white text-xs"
                />
              </div>
            </div>
          </div>

          {/* Button Color, Alignment & Readability Dim */}
          <div className="space-y-3 border-t border-[#E2E8F0] pt-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Button Style, Alignment &amp; Photo Readability
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-[#475569]">Button color</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {BANNER_BUTTON_COLOR_PRESETS.map((preset) => {
                    const selected = activeButtonBg.toUpperCase() === preset.bg.toUpperCase();
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        onClick={() =>
                          updateSlide(safeIndex, {
                            buttonBgColor: preset.bg,
                            buttonTextColor: preset.text,
                          })
                        }
                        className={`flex size-7 items-center justify-center rounded-full border-2 transition-transform hover:scale-105 ${
                          selected ? "border-[#0B1B3B] ring-2 ring-[#0052FF]/35" : "border-black/15"
                        }`}
                        style={{ backgroundColor: preset.bg, color: preset.text }}
                      >
                        {selected ? <Check className="size-3.5" /> : null}
                      </button>
                    );
                  })}
                  <label
                    title="Pick custom button color"
                    className="flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#475569]"
                  >
                    <input
                      type="color"
                      value={activeButtonBg}
                      onChange={(e) =>
                        updateSlide(safeIndex, { buttonBgColor: e.target.value.toUpperCase() })
                      }
                      className="size-4 cursor-pointer border-0 bg-transparent p-0"
                    />
                    <span>Custom</span>
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs text-[#475569]">Text alignment</Label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => updateSlide(safeIndex, { textAlign: "left" })}
                      className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-xs font-semibold ${
                        activeTextAlign === "left"
                          ? "border-[#0052FF] bg-[#0052FF] text-white"
                          : "border-[#CBD5E1] bg-white text-[#475569]"
                      }`}
                    >
                      <AlignLeft className="size-3.5" />
                      Left
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSlide(safeIndex, { textAlign: "center" })}
                      className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg border text-xs font-semibold ${
                        activeTextAlign === "center"
                          ? "border-[#0052FF] bg-[#0052FF] text-white"
                          : "border-[#CBD5E1] bg-white text-[#475569]"
                      }`}
                    >
                      <AlignCenter className="size-3.5" />
                      Center
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-[#475569]">Overlay text</Label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => updateSlide(safeIndex, { textColor: "#FFFFFF" })}
                      className={`h-8 rounded-lg border text-xs font-semibold ${
                        activeTextColor.toUpperCase() === "#FFFFFF"
                          ? "border-[#0052FF] bg-[#0052FF] text-white"
                          : "border-[#CBD5E1] bg-white text-[#475569]"
                      }`}
                    >
                      Light
                    </button>
                    <button
                      type="button"
                      onClick={() => updateSlide(safeIndex, { textColor: "#0B1B3B" })}
                      className={`h-8 rounded-lg border text-xs font-semibold ${
                        activeTextColor.toUpperCase() === "#0B1B3B"
                          ? "border-[#0052FF] bg-[#0052FF] text-white"
                          : "border-[#CBD5E1] bg-white text-[#475569]"
                      }`}
                    >
                      Dark
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between text-xs text-[#475569]">
                  <Label htmlFor="slide-dim" className="text-xs text-[#475569]">
                    Background readability dim (0% = original photo)
                  </Label>
                  <span className="font-mono font-bold tabular-nums">{activeDim}%</span>
                </div>
                <input
                  id="slide-dim"
                  type="range"
                  min={0}
                  max={60}
                  step={5}
                  value={activeDim}
                  onChange={(e) =>
                    updateSlide(safeIndex, { overlayDim: Number(e.target.value) || 0 })
                  }
                  className="h-2 w-full cursor-pointer accent-[#0052FF]"
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Carousel & Menu Sync Controls (applies to both default & custom slides) */}
      <div className="grid gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 sm:col-span-2">
          <div>
            <p className="text-xs font-bold text-[#0B1B3B]">
              Auto-switch menu when customers change banner
            </p>
            <p className="text-[11px] text-[#64748B]">
              Switching slides with arrows, dots, or swipe automatically filters the menu below to
              each slide&apos;s category.
            </p>
          </div>
          <Switch
            checked={carouselConfig.syncMenuOnSlideChange}
            onCheckedChange={(checked) =>
              setCarouselConfig((prev) => ({ ...prev, syncMenuOnSlideChange: checked }))
            }
            aria-label="Auto-switch menu when changing banner slide"
          />
        </div>

        <div className="grid gap-1">
          <Label htmlFor="banner-autoplay" className="text-xs text-[#475569]">
            Auto-rotate slides
          </Label>
          <select
            id="banner-autoplay"
            value={carouselConfig.autoPlaySeconds}
            onChange={(e) =>
              setCarouselConfig((prev) => ({
                ...prev,
                autoPlaySeconds: Number(e.target.value),
              }))
            }
            className="h-9 rounded-md border border-input bg-white px-2.5 text-xs text-foreground"
          >
            {AUTOPLAY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-lg border border-[#E2E8F0] bg-white px-3 py-2">
          <label className="flex items-center gap-2 text-xs font-semibold text-[#334155]">
            <Switch
              checked={carouselConfig.showSlideArrows}
              onCheckedChange={(checked) =>
                setCarouselConfig((prev) => ({ ...prev, showSlideArrows: checked }))
              }
              aria-label="Show slide arrows"
            />
            <span>Arrows</span>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-[#334155]">
            <Switch
              checked={carouselConfig.showSlideDots}
              onCheckedChange={(checked) =>
                setCarouselConfig((prev) => ({ ...prev, showSlideDots: checked }))
              }
              aria-label="Show slide dots"
            />
            <span>Dots</span>
          </label>
        </div>
      </div>

      {/* Save & Publish Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            disabled={busy || uploading || hasInvalidUrl}
            onClick={handlePublish}
            className="rounded-xl bg-[#0052FF] text-white hover:bg-[#0046D5]"
          >
            <Save className="size-4" />
            Save &amp; Publish Slides
          </Button>
          {hasUnsavedChanges ? (
            <Button
              type="button"
              variant="outline"
              disabled={busy || uploading}
              onClick={handleDiscard}
              className="rounded-xl"
            >
              <RotateCcw className="size-4" />
              Discard
            </Button>
          ) : null}
        </div>

        {slides.length > 0 ? (
          <button
            type="button"
            disabled={busy || uploading}
            onClick={() => {
              setSlides([]);
              setSelectedIndex(0);
            }}
            className="text-xs font-semibold text-[#64748B] hover:text-red-600"
          >
            Clear custom slides (use defaults)
          </button>
        ) : null}
      </div>
    </section>
  );
}
