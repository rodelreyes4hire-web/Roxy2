import { useServerFn } from "@tanstack/react-start";
import {
  AlignCenter,
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Layers,
  Monitor,
  Moon,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";

import { FooterCustomizerPanel } from "@/components/home/FooterCustomizerPanel";
import { MenuGridResizerPanel } from "@/components/home/MenuGridResizerPanel";
import { ColorWheelPicker } from "@/components/staff/ColorWheelPicker";
import { compressLogoImage, prepareBannerSlideImage } from "@/components/staff/photo-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { menuImages } from "@/lib/menu-images";
import {
  BANNER_BUTTON_COLOR_PRESETS,
  BRAND_TEXT_MAX,
  BRAND_TEXT_MIN,
  DEFAULT_HOME_CONTENT,
  HEADER_HEIGHT_MAX,
  HEADER_HEIGHT_MIN,
  LOGO_HEIGHT_MAX,
  LOGO_HEIGHT_MIN,
  MENU_BADGE_PRESETS,
  buildDefaultBannerSlides,
  money,
  resolveHeaderMetrics,
  resolveMenuImage,
  resolveMenuItemBadge,
  resolveSeoMetadata,
  sanitizeBannerUrl,
  type BannerSlide,
  type FeaturedBanner,
  type FeaturedBannerActionType,
  type HomeContentSettings,
  type LogoSize,
  type LoyaltySettings,
  type MenuSize,
  type ShopItem,
} from "@/lib/shop";
import { uploadHeroBannerAsset } from "@/lib/shop.functions";
import {
  ACCENT_PRESETS,
  DEFAULT_CUSTOM_COLORS,
  readThemePreference,
  saveThemePreference,
  type AccentId,
  type CustomBrandColors,
  type ThemeMode,
  type ThemePreference,
} from "@/lib/theme";

export interface HomeCustomizerDraft {
  cafeName: string;
  logoDataUrl: string | null;
  logoSize: LogoSize;
  menuSize: MenuSize;
  featuredBanner: FeaturedBanner;
  homeContent: HomeContentSettings;
}

export type CustomizerPanelTab = "text" | "banner" | "theme";

interface HomeCustomizerSheetProps {
  open: boolean;
  activeTab: CustomizerPanelTab;
  onTabChange: (tab: CustomizerPanelTab) => void;
  focusedField: string | null;
  draft: HomeCustomizerDraft;
  items?: ShopItem[] | undefined;
  currency?: string | undefined;
  loyalty?: LoyaltySettings | undefined;
  saving: boolean;
  onChangeDraft: (updater: (prev: HomeCustomizerDraft) => HomeCustomizerDraft) => void;
  onSave: () => Promise<void>;
  onDiscard: () => void;
  onClose: () => void;
}

const MODE_OPTIONS: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "Default", icon: Monitor },
];

const LOGO_SIZE_OPTIONS: Array<{ id: LogoSize; label: string }> = [
  { id: "small", label: "Small" },
  { id: "medium", label: "Medium" },
  { id: "large", label: "Large" },
];

const COLOR_SLOTS: Array<{ id: keyof CustomBrandColors; label: string }> = [
  { id: "primary", label: "Main" },
  { id: "accent", label: "Highlight" },
  { id: "orange", label: "Badges" },
];

const MAX_BANNER_SLIDES = 8;

function makeDraftSlideId(): string {
  return `slide-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function getBannerSlides(fb: FeaturedBanner): BannerSlide[] {
  if (fb.slides && fb.slides.length > 0) return fb.slides;
  if (fb.enabled && fb.displayMode === "custom" && fb.customImageDataUrl?.trim()) {
    return [
      {
        id: "slide-1",
        imageUrl: fb.customImageDataUrl.trim(),
        badge: fb.badge ?? "",
        title: fb.bannerTitle ?? "",
        subtitle: fb.bannerDescription ?? "",
        buttonText: fb.bannerButtonText ?? "",
        actionType: fb.bannerActionType ?? "none",
        actionTarget: fb.bannerActionTarget ?? "",
        openInNewTab: Boolean(fb.bannerOpenInNewTab),
      },
    ];
  }
  return [];
}

export function HomeCustomizerSheet({
  open,
  activeTab,
  onTabChange,
  focusedField,
  draft,
  items = [],
  currency = "₱",
  loyalty,
  saving,
  onChangeDraft,
  onSave,
  onDiscard,
  onClose,
}: HomeCustomizerSheetProps) {
  const [theme, setTheme] = useState<ThemePreference>(() => readThemePreference());
  const [colorSlot, setColorSlot] = useState<keyof CustomBrandColors>("primary");
  const [showWheel, setShowWheel] = useState(() => readThemePreference().accent === "custom");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingSlide, setUploadingSlide] = useState(false);
  const [selectedSlideIdx, setSelectedSlideIdx] = useState(0);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const addSlidesInputRef = useRef<HTMLInputElement | null>(null);
  const replaceSlideInputRef = useRef<HTMLInputElement | null>(null);
  const callUploadAsset = useServerFn(uploadHeroBannerAsset);

  if (!open) return null;

  const hc = draft.homeContent;
  const fb = draft.featuredBanner;
  const slides = getBannerSlides(fb);
  const safeSlideIdx = slides.length === 0 ? 0 : Math.min(selectedSlideIdx, slides.length - 1);
  const activeSlide = slides[safeSlideIdx] ?? null;
  const categories = [...new Set(items.map((item) => item.category))];
  const urlInvalid = slides.some(
    (s) =>
      s.actionType === "url" &&
      Boolean(s.actionTarget?.trim()) &&
      !sanitizeBannerUrl(s.actionTarget),
  );

  const isPointsLoyalty = loyalty?.mode === "points";
  const rewardsButtonLabel = isPointsLoyalty ? "Open Points Card" : "Open Stamp Card";

  function patchHome(patch: Partial<HomeContentSettings>) {
    onChangeDraft((prev) => ({
      ...prev,
      homeContent: { ...prev.homeContent, ...patch },
    }));
  }

  function patchBannerConfig(patch: Partial<FeaturedBanner>) {
    onChangeDraft((prev) => ({
      ...prev,
      featuredBanner: { ...prev.featuredBanner, ...patch },
    }));
  }

  function setBannerSlides(nextSlides: BannerSlide[]) {
    const first = nextSlides[0];
    const linkedItemSlide = nextSlides.find(
      (s) =>
        s.actionType === "item" &&
        s.actionTarget &&
        items.some((item) => item.id === s.actionTarget),
    );
    onChangeDraft((prev) => ({
      ...prev,
      featuredBanner: {
        ...prev.featuredBanner,
        enabled: true,
        itemId: linkedItemSlide?.actionTarget || prev.featuredBanner.itemId,
        displayMode: nextSlides.length > 0 ? "custom" : "product",
        customImageDataUrl: first?.imageUrl ?? null,
        mobileImageUrl: null,
        bannerTitle: first?.title ?? "",
        bannerDescription: first?.subtitle ?? "",
        bannerButtonText: first?.buttonText ?? "",
        bannerActionType: first?.actionType ?? "none",
        bannerActionTarget: first?.actionTarget ?? "",
        bannerOpenInNewTab: Boolean(first?.openInNewTab),
        slides: nextSlides,
      },
    }));
  }

  function patchActiveSlide(patch: Partial<BannerSlide>) {
    if (!activeSlide) return;
    const nextSlides = slides.map((s, idx) => (idx === safeSlideIdx ? { ...s, ...patch } : s));
    setBannerSlides(nextSlides);
  }

  function handleLoadDefaultSlides() {
    const starter = buildDefaultBannerSlides({
      cafeName: draft.cafeName,
      currency,
      items,
      loyalty,
      featuredItemId: fb.itemId,
    });
    setBannerSlides(starter);
    patchBannerConfig({ syncMenuOnSlideChange: true });
    setSelectedSlideIdx(0);
    toast.success("Loaded 3 editable starter slides! Customize any button or menu link live.");
  }

  function updateTheme(patch: Partial<ThemePreference>) {
    setTheme((prev) => {
      const next = { ...prev, ...patch };
      saveThemePreference(next);
      return next;
    });
  }

  function updateCustomColor(slot: keyof CustomBrandColors, hex: string) {
    const upper = hex.toUpperCase();
    setTheme((prev) => {
      const next: ThemePreference = {
        ...prev,
        accent: "custom",
        customColors: { ...prev.customColors, [slot]: upper },
      };
      saveThemePreference(next);
      return next;
    });
  }

  async function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Select a PNG, JPG, WebP, or SVG logo.");
      return;
    }
    setUploadingLogo(true);
    try {
      const dataUrl = await compressLogoImage(file);
      onChangeDraft((prev) => ({ ...prev, logoDataUrl: dataUrl }));
      toast.success("Logo updated in preview. Click Save changes to publish.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not process logo.");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleAddSlideUploads(e: ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    const remaining = MAX_BANNER_SLIDES - slides.length;
    if (remaining <= 0) {
      e.target.value = "";
      toast.error(`Maximum of ${MAX_BANNER_SLIDES} banner slides reached.`);
      return;
    }
    const files = Array.from(fileList).slice(0, remaining);
    e.target.value = "";
    setUploadingSlide(true);
    try {
      const uploaded: BannerSlide[] = [];
      for (const file of files) {
        const prepared = await prepareBannerSlideImage(file);
        const result = await callUploadAsset({ data: { variant: "desktop", dataUrl: prepared } });
        uploaded.push({
          id: makeDraftSlideId(),
          imageUrl: result.url,
          badge: "",
          title: "",
          subtitle: "",
          buttonText: "",
          actionType: "none",
          actionTarget: "",
          openInNewTab: false,
        });
      }
      const next = [...slides, ...uploaded];
      setBannerSlides(next);
      setSelectedSlideIdx(next.length - 1);
      toast.success(
        uploaded.length === 1
          ? "Slide uploaded! Click Save changes to publish."
          : `${uploaded.length} slides uploaded! Click Save changes to publish.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload banner image.");
    } finally {
      setUploadingSlide(false);
    }
  }

  async function handleReplaceSlideUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeSlide) return;
    setUploadingSlide(true);
    try {
      const prepared = await prepareBannerSlideImage(file);
      const result = await callUploadAsset({ data: { variant: "desktop", dataUrl: prepared } });
      patchActiveSlide({ imageUrl: result.url });
      toast.success("Slide image replaced! Click Save changes to publish.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not replace banner image.");
    } finally {
      setUploadingSlide(false);
    }
  }

  function handleMoveSlide(direction: -1 | 1) {
    const target = safeSlideIdx + direction;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [moved] = next.splice(safeSlideIdx, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    setBannerSlides(next);
    setSelectedSlideIdx(target);
  }

  function handleRemoveSlide() {
    const next = slides.filter((_, idx) => idx !== safeSlideIdx);
    setBannerSlides(next);
    setSelectedSlideIdx(Math.max(0, Math.min(safeSlideIdx, next.length - 1)));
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
      const firstItem = items[0];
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

    patchActiveSlide(patch);
  }

  function handleTargetItemChange(nextItemId: string) {
    if (!activeSlide) return;
    const prevItem = items.find((i) => i.id === activeSlide.actionTarget);
    const nextItem = items.find((i) => i.id === nextItemId);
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
      if (prevItem && activeSlide.imageUrl === prevItem.image && nextItem.image) {
        patch.imageUrl = nextItem.image;
      }
    }
    patchActiveSlide(patch);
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
    patchActiveSlide(patch);
  }

  return (
    <aside
      aria-label="Customize home page"
      className="fixed bottom-0 right-0 top-16 z-40 flex w-full max-w-md flex-col border-l border-border bg-card shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="font-display text-base font-bold text-foreground">Customize Home Page</h2>
          <p className="text-xs text-muted-foreground">
            Edit any text, upload your banner, or update colors live
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close customizer"
          className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1.5 border-b border-border bg-secondary/35 p-2">
        {[
          { id: "text" as const, label: "All Text", icon: Type },
          { id: "banner" as const, label: "Banner", icon: ImagePlus },
          { id: "theme" as const, label: "Theme & Logo", icon: Palette },
        ].map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onTabChange(t.id)}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-transparent bg-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
              }`}
            >
              <Icon className="size-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {activeTab === "text" ? (
          <>
            {/* Brand & Header */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Brand &amp; Header
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onChangeDraft((prev) => ({
                      ...prev,
                      homeContent: { ...DEFAULT_HOME_CONTENT },
                    }));
                    toast.success("Home page copy reset to default (click Save to apply).");
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  <RotateCcw className="size-3" />
                  Reset copy
                </button>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="hc-cafe-name">Cafe name</Label>
                <Input
                  id="hc-cafe-name"
                  value={draft.cafeName}
                  onChange={(e) => onChangeDraft((prev) => ({ ...prev, cafeName: e.target.value }))}
                  className={focusedField === "cafeName" ? "ring-2 ring-primary" : ""}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="grid gap-1">
                  <Label htmlFor="hc-status-open" className="text-xs">
                    Open status
                  </Label>
                  <Input
                    id="hc-status-open"
                    value={hc.headerStatusOpen}
                    onChange={(e) => patchHome({ headerStatusOpen: e.target.value })}
                    className={`h-9 text-xs ${focusedField === "headerStatusOpen" ? "ring-2 ring-primary" : ""}`}
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="hc-status-closed" className="text-xs">
                    Paused status
                  </Label>
                  <Input
                    id="hc-status-closed"
                    value={hc.headerStatusClosed}
                    onChange={(e) => patchHome({ headerStatusClosed: e.target.value })}
                    className={`h-9 text-xs ${focusedField === "headerStatusClosed" ? "ring-2 ring-primary" : ""}`}
                  />
                </div>
              </div>
              <div className="grid gap-1">
                <Label htmlFor="hc-rewards-nav" className="text-xs">
                  Navigation Rewards link label
                </Label>
                <Input
                  id="hc-rewards-nav"
                  value={hc.rewardsNavLabel}
                  onChange={(e) => patchHome({ rewardsNavLabel: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="hc-closed-notice" className="text-xs">
                  Paused ordering notice banner
                </Label>
                <Input
                  id="hc-closed-notice"
                  value={hc.closedNotice}
                  onChange={(e) => patchHome({ closedNotice: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </section>

            {/* Hero Copy */}
            <section className="space-y-3 border-t border-border pt-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Hero Section
              </p>
              <div className="grid gap-1">
                <Label htmlFor="hc-eyebrow" className="text-xs">
                  Hero eyebrow
                </Label>
                <Input
                  id="hc-eyebrow"
                  value={hc.heroEyebrow}
                  onChange={(e) => patchHome({ heroEyebrow: e.target.value })}
                  className={`h-9 text-xs ${focusedField === "heroEyebrow" ? "ring-2 ring-primary" : ""}`}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="hc-hero-title" className="text-xs">
                  Main headline (supports {"{cafeName}"})
                </Label>
                <Input
                  id="hc-hero-title"
                  value={hc.heroTitle}
                  onChange={(e) => patchHome({ heroTitle: e.target.value })}
                  className={focusedField === "heroTitle" ? "ring-2 ring-primary" : ""}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="hc-hero-subtitle" className="text-xs">
                  Hero subheadline
                </Label>
                <textarea
                  id="hc-hero-subtitle"
                  rows={2}
                  value={hc.heroSubtitle}
                  onChange={(e) => patchHome({ heroSubtitle: e.target.value })}
                  className={`w-full rounded-lg border border-input bg-background px-3 py-2 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-ring ${focusedField === "heroSubtitle" ? "ring-2 ring-primary" : ""}`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="grid gap-1">
                  <Label htmlFor="hc-primary-cta" className="text-xs">
                    Primary button
                  </Label>
                  <Input
                    id="hc-primary-cta"
                    value={hc.heroPrimaryCta}
                    onChange={(e) => patchHome({ heroPrimaryCta: e.target.value })}
                    className={`h-9 text-xs ${focusedField === "heroPrimaryCta" ? "ring-2 ring-primary" : ""}`}
                  />
                </div>
                <div className="grid gap-1">
                  <Label htmlFor="hc-rewards-cta" className="text-xs">
                    Rewards button
                  </Label>
                  <Input
                    id="hc-rewards-cta"
                    placeholder="Auto (Stamp card)"
                    value={hc.heroRewardsCta}
                    onChange={(e) => patchHome({ heroRewardsCta: e.target.value })}
                    className={`h-9 text-xs ${focusedField === "heroRewardsCta" ? "ring-2 ring-primary" : ""}`}
                  />
                </div>
              </div>
            </section>

            {/* Announcement Banner */}
            <section className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Promo / Announcement Strip
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Show a highlight bar above the menu
                  </p>
                </div>
                <Switch
                  checked={hc.announcementEnabled}
                  onCheckedChange={(checked) => patchHome({ announcementEnabled: checked })}
                  aria-label="Enable announcement banner"
                />
              </div>
              {hc.announcementEnabled ? (
                <div className="grid gap-2.5">
                  <div className="grid gap-1">
                    <Label htmlFor="hc-ann-badge" className="text-xs">
                      Badge label
                    </Label>
                    <Input
                      id="hc-ann-badge"
                      value={hc.announcementBadge}
                      onChange={(e) => patchHome({ announcementBadge: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="grid gap-1">
                    <Label htmlFor="hc-ann-text" className="text-xs">
                      Announcement message
                    </Label>
                    <Input
                      id="hc-ann-text"
                      placeholder="e.g. Free upgrade to oat milk every Friday morning!"
                      value={hc.announcementText}
                      onChange={(e) => patchHome({ announcementText: e.target.value })}
                      className={`h-9 text-xs ${focusedField === "announcementText" ? "ring-2 ring-primary" : ""}`}
                    />
                  </div>
                </div>
              ) : null}
            </section>

            {/* Loyalty & Empty Menu Copy */}
            <section className="space-y-3 border-t border-border pt-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Rewards Card &amp; Menu Copy
              </p>
              <div className="grid gap-1">
                <Label htmlFor="hc-loyalty-title" className="text-xs">
                  Rewards card title (blank = automatic)
                </Label>
                <Input
                  id="hc-loyalty-title"
                  placeholder="Auto (My Stamp Card)"
                  value={hc.loyaltyTitle}
                  onChange={(e) => patchHome({ loyaltyTitle: e.target.value })}
                  className={`h-9 text-xs ${focusedField === "loyaltyTitle" ? "ring-2 ring-primary" : ""}`}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="hc-loyalty-sub" className="text-xs">
                  Rewards card subtitle (blank = automatic)
                </Label>
                <Input
                  id="hc-loyalty-sub"
                  placeholder="Auto rule summary"
                  value={hc.loyaltySubtitle}
                  onChange={(e) => patchHome({ loyaltySubtitle: e.target.value })}
                  className={`h-9 text-xs ${focusedField === "loyaltySubtitle" ? "ring-2 ring-primary" : ""}`}
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="hc-empty-title" className="text-xs">
                  Empty menu heading
                </Label>
                <Input
                  id="hc-empty-title"
                  value={hc.menuEmptyTitle}
                  onChange={(e) => patchHome({ menuEmptyTitle: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
              <div className="grid gap-1">
                <Label htmlFor="hc-empty-sub" className="text-xs">
                  Empty menu description
                </Label>
                <Input
                  id="hc-empty-sub"
                  value={hc.menuEmptySubtitle}
                  onChange={(e) => patchHome({ menuEmptySubtitle: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </section>

            {/* Menu Item Badges (Favorite / Best Seller / New on multiple items) */}
            {items.length > 0 ? (
              <section className="space-y-3 border-t border-border pt-4">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Menu Item Badges
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Set custom labels (e.g. Favorite, Best Seller, New) on multiple menu items.
                  </p>
                </div>
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {items.map((item) => {
                    const fallbackId = fb.itemId || "spanish-latte";
                    const currentBadge = resolveMenuItemBadge(hc, item.id, fallbackId) ?? "";
                    const setItemBadge = (next: string) => {
                      const baseMap: Record<string, string> = hc.menuBadges
                        ? { ...hc.menuBadges }
                        : { [fallbackId]: "Favorite" };
                      if (next.trim()) {
                        baseMap[item.id] = next.slice(0, 28);
                      } else {
                        delete baseMap[item.id];
                      }
                      patchHome({ menuBadges: baseMap });
                    };
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-border/80 bg-secondary/25 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold text-foreground">
                            {item.name}
                          </span>
                          {currentBadge ? (
                            <button
                              type="button"
                              onClick={() => setItemBadge("")}
                              className="text-[10px] font-semibold text-muted-foreground hover:text-destructive"
                            >
                              Clear
                            </button>
                          ) : null}
                        </div>
                        <Input
                          value={currentBadge}
                          maxLength={28}
                          placeholder="No badge (or type e.g. Favorite)"
                          onChange={(e) => setItemBadge(e.target.value)}
                          className="mt-1.5 h-8 rounded-md text-xs"
                        />
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {MENU_BADGE_PRESETS.slice(0, 4).map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => setItemBadge(currentBadge === preset ? "" : preset)}
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                currentBadge.trim().toLowerCase() === preset.toLowerCase()
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-card text-foreground hover:bg-secondary"
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Customizable Storefront Footer */}
            <FooterCustomizerPanel
              homeContent={hc}
              onPatchHome={patchHome}
              focusedField={focusedField}
            />

            {/* Google Search & SEO Appearance */}
            <section className="space-y-3 border-t border-border pt-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Google Search &amp; SEO
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Customize the title, site name, and tagline shown in Google Search results.
                </p>
              </div>
              {(() => {
                const seoPreview = resolveSeoMetadata(draft.cafeName, hc);
                const titleLen = (hc.seoTitle || seoPreview.title).length;
                const descLen = (hc.seoDescription || seoPreview.description).length;
                return (
                  <div className="space-y-2.5">
                    <div className="grid gap-1">
                      <Label htmlFor="hc-seo-site-name" className="text-xs">
                        Site name (replaces &ldquo;Vercel&rdquo; in Google)
                      </Label>
                      <Input
                        id="hc-seo-site-name"
                        value={hc.seoSiteName ?? ""}
                        placeholder={draft.cafeName || "Roxpresso"}
                        onChange={(e) => patchHome({ seoSiteName: e.target.value })}
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="grid gap-1">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="hc-seo-title" className="text-xs">
                          Google search title
                        </Label>
                        <span
                          className={`font-mono text-[10px] ${
                            titleLen > 65 ? "text-amber-600" : "text-muted-foreground"
                          }`}
                        >
                          {titleLen}/60
                        </span>
                      </div>
                      <Input
                        id="hc-seo-title"
                        value={hc.seoTitle ?? ""}
                        placeholder={seoPreview.title}
                        onChange={(e) => patchHome({ seoTitle: e.target.value })}
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="grid gap-1">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="hc-seo-desc" className="text-xs">
                          Google tagline / description
                        </Label>
                        <span
                          className={`font-mono text-[10px] ${
                            descLen > 160 ? "text-amber-600" : "text-muted-foreground"
                          }`}
                        >
                          {descLen}/160
                        </span>
                      </div>
                      <textarea
                        id="hc-seo-desc"
                        rows={3}
                        value={hc.seoDescription ?? ""}
                        placeholder={seoPreview.description}
                        onChange={(e) => patchHome({ seoDescription: e.target.value })}
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                  </div>
                );
              })()}
            </section>
          </>
        ) : activeTab === "banner" ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-secondary/35 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-foreground">Banner Slides &amp; Buttons</p>
                <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-bold text-[#0052FF]">
                  16:9 · Customizable
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Customize every button (Browse Menu, Order Drink, {rewardsButtonLabel}), colors, and
                automatic menu switching when customers change slides.
              </p>

              <input
                ref={addSlidesInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={(e) => void handleAddSlideUploads(e)}
                className="hidden"
              />
              <div className="mt-3 grid gap-2">
                {slides.length === 0 ? (
                  <Button
                    type="button"
                    onClick={handleLoadDefaultSlides}
                    className="w-full bg-[#FFD400] font-bold text-[#0B1B3B] hover:bg-[#F5CB00]"
                  >
                    <Layers className="size-4" />
                    Customize Default Slides
                  </Button>
                ) : null}
                <Button
                  type="button"
                  disabled={uploadingSlide || slides.length >= MAX_BANNER_SLIDES}
                  onClick={() => addSlidesInputRef.current?.click()}
                  className="w-full bg-[#0052FF] text-white hover:bg-[#0046D5]"
                >
                  <Upload className="size-4" />
                  {uploadingSlide
                    ? "Uploading…"
                    : slides.length === 0
                      ? "Upload Your Banner Images"
                      : "+ Add Banner Slide"}
                </Button>
              </div>
            </div>

            {slides.length > 0 ? (
              <>
                {/* Thumbnail selector */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSlideIdx(idx)}
                      className={`relative aspect-[16/9] w-24 shrink-0 overflow-hidden rounded-lg border-2 ${
                        idx === safeSlideIdx
                          ? "border-[#0052FF] ring-2 ring-[#0052FF]/25"
                          : "border-border opacity-80 hover:opacity-100"
                      }`}
                    >
                      <img
                        src={resolveMenuImage(s.imageUrl, menuImages) || s.imageUrl}
                        alt={`Slide ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="size-full object-cover"
                      />
                      <span className="absolute left-1 top-1 rounded-full bg-black/65 px-1.5 py-0.5 text-[9px] font-extrabold text-white">
                        #{idx + 1}
                      </span>
                      {s.syncMenuCategory ? (
                        <span className="absolute bottom-1 right-1 max-w-[85%] truncate rounded-full bg-[#FFD400] px-1.5 py-0.5 text-[8px] font-extrabold text-[#0B1B3B]">
                          {s.syncMenuCategory}
                        </span>
                      ) : null}
                    </button>
                  ))}
                  {slides.length < MAX_BANNER_SLIDES ? (
                    <button
                      type="button"
                      disabled={uploadingSlide}
                      onClick={() => addSlidesInputRef.current?.click()}
                      className="flex aspect-[16/9] w-24 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg border-2 border-dashed border-border text-muted-foreground hover:border-[#0052FF] hover:text-[#0052FF]"
                    >
                      <Plus className="size-3.5" />
                      <span className="text-[10px] font-bold">Add</span>
                    </button>
                  ) : null}
                </div>

                {activeSlide ? (
                  <section className="space-y-3 rounded-xl border border-border bg-secondary/20 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-foreground">
                        Slide #{safeSlideIdx + 1} of {slides.length}
                      </p>
                      <div className="flex items-center gap-1">
                        <input
                          ref={replaceSlideInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={(e) => void handleReplaceSlideUpload(e)}
                          className="hidden"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={uploadingSlide}
                          onClick={() => replaceSlideInputRef.current?.click()}
                          className="h-7 px-2 text-[11px]"
                        >
                          <ImagePlus className="size-3" />
                          Replace
                        </Button>
                        {slides.length > 1 ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={safeSlideIdx === 0}
                              onClick={() => handleMoveSlide(-1)}
                              aria-label="Move slide left"
                              className="h-7 px-1.5"
                            >
                              <ArrowLeft className="size-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={safeSlideIdx === slides.length - 1}
                              onClick={() => handleMoveSlide(1)}
                              aria-label="Move slide right"
                              className="h-7 px-1.5"
                            >
                              <ArrowRight className="size-3" />
                            </Button>
                          </>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={handleRemoveSlide}
                          aria-label="Remove slide"
                          className="h-7 px-1.5 text-destructive hover:text-destructive"
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </div>
                    </div>

                    {items.length > 0 ? (
                      <div className="grid gap-1">
                        <Label htmlFor="hc-slide-menu-photo" className="text-[11px]">
                          Quick photo swap (use a menu photo)
                        </Label>
                        <select
                          id="hc-slide-menu-photo"
                          value=""
                          onChange={(e) => {
                            const picked = items.find((i) => i.id === e.target.value);
                            if (picked?.image) {
                              patchActiveSlide({ imageUrl: picked.image });
                            }
                          }}
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        >
                          <option value="">Choose menu item photo…</option>
                          {items.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}

                    {/* Quick Button Presets */}
                    <div className="space-y-1.5 border-t border-border pt-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Button Action Presets
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            { id: "menu", label: "Browse Menu" },
                            { id: "item", label: "Order Item" },
                            {
                              id: "rewards",
                              label: isPointsLoyalty ? "Points Card" : "Stamp Card",
                            },
                            { id: "category", label: "Category" },
                            { id: "url", label: "Link" },
                            { id: "none", label: "None" },
                          ] as const
                        ).map((preset) => {
                          const selected = (activeSlide.actionType ?? "none") === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleActionTypeChange(preset.id)}
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                selected
                                  ? "border-[#0052FF] bg-[#0052FF] text-white"
                                  : "border-border bg-background text-foreground hover:border-[#0052FF]"
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2.5 border-t border-border pt-2.5">
                      <div className="grid gap-1">
                        <Label htmlFor="hc-slide-btn" className="text-xs">
                          Button text (bottom-left)
                        </Label>
                        <Input
                          id="hc-slide-btn"
                          maxLength={40}
                          placeholder="e.g. Browse Menu, Order Spanish Latte"
                          value={activeSlide.buttonText ?? ""}
                          onChange={(e) => patchActiveSlide({ buttonText: e.target.value })}
                          className="h-8 text-xs"
                        />
                      </div>
                      <div className="grid gap-1">
                        <Label htmlFor="hc-slide-action" className="text-xs">
                          Button destination
                        </Label>
                        <select
                          id="hc-slide-action"
                          value={activeSlide.actionType ?? "none"}
                          onChange={(e) =>
                            handleActionTypeChange(e.target.value as FeaturedBannerActionType)
                          }
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        >
                          <option value="menu">Browse Full Menu</option>
                          <option value="item">Order Specific Drink / Pastry</option>
                          <option value="rewards">{rewardsButtonLabel}</option>
                          <option value="category">Jump to Menu Section</option>
                          <option value="url">Open Custom URL</option>
                          <option value="none">Display only</option>
                        </select>
                      </div>

                      {activeSlide.actionType === "category" && categories.length > 0 ? (
                        <div className="grid gap-1">
                          <Label htmlFor="hc-slide-cat" className="text-xs">
                            Target menu section
                          </Label>
                          <select
                            id="hc-slide-cat"
                            value={activeSlide.actionTarget || categories[0] || ""}
                            onChange={(e) => handleTargetCategoryChange(e.target.value)}
                            className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                          >
                            {categories.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}

                      {activeSlide.actionType === "item" && items.length > 0 ? (
                        <div className="grid gap-1">
                          <Label htmlFor="hc-slide-item" className="text-xs">
                            Menu item to order
                          </Label>
                          <select
                            id="hc-slide-item"
                            value={activeSlide.actionTarget || items[0]?.id || ""}
                            onChange={(e) => handleTargetItemChange(e.target.value)}
                            className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                          >
                            {items.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.name} ({money(item.price, currency)})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}

                      {activeSlide.actionType === "url" ? (
                        <div className="grid gap-1">
                          <Label htmlFor="hc-slide-url" className="text-xs">
                            Destination URL
                          </Label>
                          <Input
                            id="hc-slide-url"
                            maxLength={300}
                            placeholder="https://example.com or #loyalty-section"
                            value={activeSlide.actionTarget ?? ""}
                            onChange={(e) => patchActiveSlide({ actionTarget: e.target.value })}
                            className="h-8 text-xs"
                          />
                          {urlInvalid ? (
                            <p className="text-[11px] text-destructive">
                              Use https://, http://, /, or #.
                            </p>
                          ) : null}
                        </div>
                      ) : null}

                      <div className="grid gap-1">
                        <Label htmlFor="hc-slide-sync-cat" className="text-xs">
                          Switch menu category on this slide
                        </Label>
                        <select
                          id="hc-slide-sync-cat"
                          value={activeSlide.syncMenuCategory ?? ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            patchActiveSlide({ syncMenuCategory: val });
                            if (val) {
                              patchBannerConfig({ syncMenuOnSlideChange: true });
                            }
                          }}
                          className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        >
                          <option value="">Keep current menu tab</option>
                          <option value="All">All Menu</option>
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Button Color & Text Style */}
                      <div className="space-y-2 border-t border-border pt-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Button Color &amp; Style
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {BANNER_BUTTON_COLOR_PRESETS.map((preset) => {
                            const selected =
                              (activeSlide.buttonBgColor || "#FFD400").toUpperCase() ===
                              preset.bg.toUpperCase();
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                title={preset.label}
                                onClick={() =>
                                  patchActiveSlide({
                                    buttonBgColor: preset.bg,
                                    buttonTextColor: preset.text,
                                  })
                                }
                                className={`flex size-6 items-center justify-center rounded-full border-2 ${
                                  selected
                                    ? "border-foreground ring-2 ring-primary/30"
                                    : "border-black/15"
                                }`}
                                style={{ backgroundColor: preset.bg, color: preset.text }}
                              >
                                {selected ? <Check className="size-3" /> : null}
                              </button>
                            );
                          })}
                          <input
                            type="color"
                            aria-label="Custom button color"
                            value={activeSlide.buttonBgColor || "#FFD400"}
                            onChange={(e) =>
                              patchActiveSlide({ buttonBgColor: e.target.value.toUpperCase() })
                            }
                            className="size-6 cursor-pointer rounded border border-border bg-transparent p-0"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-1.5">
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => patchActiveSlide({ textAlign: "left" })}
                              className={`inline-flex h-7 items-center justify-center gap-1 rounded-md border text-[11px] font-semibold ${
                                (activeSlide.textAlign ?? "left") === "left"
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-background text-foreground"
                              }`}
                            >
                              <AlignLeft className="size-3" />
                              Left
                            </button>
                            <button
                              type="button"
                              onClick={() => patchActiveSlide({ textAlign: "center" })}
                              className={`inline-flex h-7 items-center justify-center gap-1 rounded-md border text-[11px] font-semibold ${
                                activeSlide.textAlign === "center"
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-background text-foreground"
                              }`}
                            >
                              <AlignCenter className="size-3" />
                              Center
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => patchActiveSlide({ textColor: "#FFFFFF" })}
                              className={`h-7 rounded-md border text-[11px] font-semibold ${
                                (activeSlide.textColor || "#FFFFFF").toUpperCase() === "#FFFFFF"
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-background text-foreground"
                              }`}
                            >
                              Light
                            </button>
                            <button
                              type="button"
                              onClick={() => patchActiveSlide({ textColor: "#0B1B3B" })}
                              className={`h-7 rounded-md border text-[11px] font-semibold ${
                                (activeSlide.textColor || "#FFFFFF").toUpperCase() === "#0B1B3B"
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-background text-foreground"
                              }`}
                            >
                              Dark
                            </button>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>Photo dimness</span>
                            <span className="font-mono font-bold tabular-nums">
                              {activeSlide.overlayDim ?? 0}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={60}
                            step={5}
                            value={activeSlide.overlayDim ?? 0}
                            onChange={(e) =>
                              patchActiveSlide({ overlayDim: Number(e.target.value) || 0 })
                            }
                            className="h-1.5 w-full cursor-pointer accent-[#0052FF]"
                          />
                        </div>
                      </div>

                      {/* Text Overlay Fields */}
                      <div className="space-y-2 border-t border-border pt-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Text Overlay (optional)
                        </p>
                        <div className="grid gap-1">
                          <Label htmlFor="hc-slide-badge" className="text-xs">
                            Small badge
                          </Label>
                          <Input
                            id="hc-slide-badge"
                            maxLength={40}
                            placeholder="e.g. Weekend Promo"
                            value={activeSlide.badge ?? ""}
                            onChange={(e) => patchActiveSlide({ badge: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="hc-slide-title" className="text-xs">
                            Headline
                          </Label>
                          <Input
                            id="hc-slide-title"
                            maxLength={80}
                            placeholder="e.g. Summer Matcha Series"
                            value={activeSlide.title ?? ""}
                            onChange={(e) => patchActiveSlide({ title: e.target.value })}
                            className="h-8 text-xs"
                          />
                        </div>
                        <div className="grid gap-1">
                          <Label htmlFor="hc-slide-desc" className="text-xs">
                            Description
                          </Label>
                          <textarea
                            id="hc-slide-desc"
                            rows={2}
                            maxLength={180}
                            placeholder="Short promotion message…"
                            value={activeSlide.subtitle ?? ""}
                            onChange={(e) => patchActiveSlide({ subtitle: e.target.value })}
                            className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-ring"
                          />
                        </div>
                      </div>
                    </div>
                  </section>
                ) : null}

                <button
                  type="button"
                  onClick={() => {
                    setBannerSlides([]);
                    setSelectedSlideIdx(0);
                  }}
                  className="text-xs font-medium text-muted-foreground hover:text-destructive"
                >
                  Clear custom slides (use default promos)
                </button>
              </>
            ) : (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                Tap <strong>Customize Default Slides</strong> above to edit Browse Menu, Order
                Drink, and {rewardsButtonLabel} right away, or upload your own 16:9 promo artwork.
              </p>
            )}

            {/* Carousel & Menu Sync Controls */}
            <section className="space-y-3 rounded-xl border border-border bg-secondary/20 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Carousel &amp; Menu Sync
              </p>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-foreground">
                    Switch menu when banner changes
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    Changing slides filters the menu below
                  </p>
                </div>
                <Switch
                  checked={Boolean(fb.syncMenuOnSlideChange)}
                  onCheckedChange={(checked) =>
                    patchBannerConfig({ syncMenuOnSlideChange: checked })
                  }
                  aria-label="Switch menu when banner changes"
                />
              </div>

              <div className="grid gap-1">
                <Label htmlFor="hc-banner-autoplay" className="text-xs">
                  Auto-rotate interval
                </Label>
                <select
                  id="hc-banner-autoplay"
                  value={typeof fb.autoPlaySeconds === "number" ? fb.autoPlaySeconds : 6}
                  onChange={(e) => patchBannerConfig({ autoPlaySeconds: Number(e.target.value) })}
                  className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                >
                  <option value={0}>Off (Manual)</option>
                  <option value={4}>Every 4s</option>
                  <option value={6}>Every 6s</option>
                  <option value={10}>Every 10s</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Switch
                    checked={fb.showSlideArrows !== false}
                    onCheckedChange={(checked) => patchBannerConfig({ showSlideArrows: checked })}
                    aria-label="Show banner arrows"
                  />
                  <span>Show arrows</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-foreground">
                  <Switch
                    checked={fb.showSlideDots !== false}
                    onCheckedChange={(checked) => patchBannerConfig({ showSlideDots: checked })}
                    aria-label="Show banner dots"
                  />
                  <span>Show dots</span>
                </label>
              </div>
            </section>
          </div>
        ) : (
          <>
            {/* Logo */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <Label>Cafe logo</Label>
                {draft.logoDataUrl ? (
                  <button
                    type="button"
                    onClick={() => onChangeDraft((prev) => ({ ...prev, logoDataUrl: null }))}
                    className="text-xs font-medium text-muted-foreground hover:text-destructive"
                  >
                    Remove logo
                  </button>
                ) : null}
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleLogoUpload(e)}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                disabled={uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="w-full"
              >
                <ImagePlus className="size-4" />
                {uploadingLogo ? "Processing…" : draft.logoDataUrl ? "Replace logo" : "Upload logo"}
              </Button>
              {draft.logoDataUrl ? (
                <div className="grid grid-cols-3 gap-2">
                  {LOGO_SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        const presetPx = opt.id === "small" ? 28 : opt.id === "large" ? 44 : 36;
                        updateTheme({ logoSize: opt.id });
                        onChangeDraft((prev) => ({
                          ...prev,
                          logoSize: opt.id,
                          homeContent: {
                            ...prev.homeContent,
                            logoHeightPx: presetPx,
                            headerHeightPx: Math.max(64, presetPx + 20),
                          },
                        }));
                      }}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold ${
                        draft.logoSize === opt.id && hc.logoHeightPx === undefined
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-secondary"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              ) : null}

              {/* Resizable Header & Logo Sliders */}
              {(() => {
                const metrics = resolveHeaderMetrics(hc, draft.logoSize);
                return (
                  <div
                    className={`space-y-3 rounded-xl border border-border bg-secondary/35 p-3 ${
                      focusedField === "headerLogoSize" ? "ring-2 ring-primary" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-foreground">
                        Resizable header &amp; logo
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          patchHome({
                            headerHeightPx: 64,
                            logoHeightPx: undefined,
                            brandTextSizePx: 20,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        <RotateCcw className="size-3" />
                        Reset
                      </button>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label
                          htmlFor="customizer-header-height"
                          className="font-medium text-muted-foreground"
                        >
                          Header height
                        </label>
                        <span className="font-mono font-bold tabular-nums text-foreground">
                          {metrics.headerHeightPx}px
                        </span>
                      </div>
                      <input
                        id="customizer-header-height"
                        type="range"
                        min={HEADER_HEIGHT_MIN}
                        max={HEADER_HEIGHT_MAX}
                        step={2}
                        value={metrics.headerHeightPx}
                        onChange={(e) => {
                          const nextH = Number(e.target.value);
                          const currentLogo = metrics.logoHeightPx;
                          patchHome({
                            headerHeightPx: nextH,
                            logoHeightPx: Math.min(
                              currentLogo,
                              Math.max(LOGO_HEIGHT_MIN, nextH - 12),
                            ),
                          });
                        }}
                        className="w-full accent-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <label
                          htmlFor="customizer-logo-height"
                          className="font-medium text-muted-foreground"
                        >
                          Logo size
                        </label>
                        <span className="font-mono font-bold tabular-nums text-foreground">
                          {metrics.logoHeightPx}px
                        </span>
                      </div>
                      <input
                        id="customizer-logo-height"
                        type="range"
                        min={LOGO_HEIGHT_MIN}
                        max={LOGO_HEIGHT_MAX}
                        step={2}
                        value={metrics.logoHeightPx}
                        onChange={(e) => {
                          const nextLogo = Number(e.target.value);
                          patchHome({
                            logoHeightPx: nextLogo,
                            headerHeightPx: Math.min(
                              HEADER_HEIGHT_MAX,
                              Math.max(metrics.headerHeightPx, nextLogo + 14),
                            ),
                          });
                        }}
                        className="w-full accent-primary"
                      />
                    </div>

                    {!draft.logoDataUrl ? (
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <label
                            htmlFor="customizer-brand-text"
                            className="font-medium text-muted-foreground"
                          >
                            Brand text size
                          </label>
                          <span className="font-mono font-bold tabular-nums text-foreground">
                            {metrics.brandTextSizePx}px
                          </span>
                        </div>
                        <input
                          id="customizer-brand-text"
                          type="range"
                          min={BRAND_TEXT_MIN}
                          max={BRAND_TEXT_MAX}
                          step={1}
                          value={metrics.brandTextSizePx}
                          onChange={(e) => patchHome({ brandTextSizePx: Number(e.target.value) })}
                          className="w-full accent-primary"
                        />
                      </div>
                    ) : null}

                    <p className="text-[11px] leading-snug text-muted-foreground">
                      Tip: You can also drag the bottom edge of the blue header bar directly on the
                      page.
                    </p>
                  </div>
                );
              })()}
            </section>

            {/* Menu Grid Resizer & Density (Liquid-Gooey Sliders · Admin Only) */}
            <section className="space-y-3 border-t border-border pt-4">
              <MenuGridResizerPanel
                homeContent={hc}
                onPatchHome={(patch) => {
                  patchHome(patch);
                  if (typeof patch.menuGridScale === "number") {
                    const mappedMenuSize: MenuSize =
                      patch.menuGridScale < 34
                        ? "compact"
                        : patch.menuGridScale > 66
                          ? "large"
                          : "regular";
                    updateTheme({ menuSize: mappedMenuSize });
                    onChangeDraft((prev) => ({ ...prev, menuSize: mappedMenuSize }));
                  }
                }}
              />
            </section>

            {/* Theme Mode & Color Wheel */}
            <section className="space-y-3 border-t border-border pt-4">
              <div className="flex items-center justify-between">
                <Label>Appearance &amp; Colors</Label>
                <button
                  type="button"
                  onClick={() => {
                    setShowWheel(false);
                    updateTheme({
                      accent: "roxpresso",
                      customColors: { ...DEFAULT_CUSTOM_COLORS },
                    });
                  }}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground"
                >
                  Reset
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {MODE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => updateTheme({ mode: opt.id })}
                      className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold ${
                        theme.mode === opt.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-secondary"
                      }`}
                    >
                      <Icon className="size-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setShowWheel(false);
                      updateTheme({ accent: preset.id as AccentId });
                    }}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
                      theme.accent === preset.id
                        ? "border-primary bg-secondary text-foreground"
                        : "border-border bg-background text-foreground hover:bg-secondary/60"
                    }`}
                  >
                    <span
                      className="size-3.5 shrink-0 rounded-full border border-black/15"
                      style={{
                        background: preset.secondarySwatch
                          ? `linear-gradient(135deg, ${preset.swatch} 55%, ${preset.secondarySwatch} 55%)`
                          : preset.swatch,
                      }}
                    />
                    <span className="truncate">{preset.label}</span>
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowWheel((v) => !v);
                  if (theme.accent !== "custom") updateTheme({ accent: "custom" });
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs font-semibold hover:bg-secondary"
              >
                <Palette className="size-3.5" />
                {showWheel ? "Hide color wheel" : "Customize with color wheel"}
              </button>

              {showWheel ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-3 gap-2">
                    {COLOR_SLOTS.map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        onClick={() => setColorSlot(slot.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                          colorSlot === slot.id
                            ? "border-primary bg-secondary text-foreground"
                            : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        <span
                          className="size-3 rounded-full border border-black/20"
                          style={{ backgroundColor: theme.customColors[slot.id] }}
                        />
                        {slot.label}
                      </button>
                    ))}
                  </div>
                  <ColorWheelPicker
                    label={COLOR_SLOTS.find((s) => s.id === colorSlot)?.label}
                    value={theme.customColors[colorSlot]}
                    onChange={(hex) => updateCustomColor(colorSlot, hex)}
                  />
                </div>
              ) : null}
            </section>
          </>
        )}
      </div>

      {/* Footer Save Bar */}
      <div className="flex items-center gap-2 border-t border-border bg-card p-3">
        <Button
          type="button"
          variant="outline"
          onClick={onDiscard}
          disabled={saving}
          className="flex-1"
        >
          Discard
        </Button>
        <Button
          type="button"
          onClick={() => void onSave()}
          disabled={saving || uploadingSlide || urlInvalid}
          className="flex-[1.5]"
        >
          <Save className="size-4" />
          {saving ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </aside>
  );
}
