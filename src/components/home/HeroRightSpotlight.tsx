import { ArrowRight, Coffee, Minus, Plus, Star } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { menuImages } from "@/lib/menu-images";
import {
  money,
  resolveMenuImage,
  sanitizeBannerUrl,
  type FeaturedBanner,
  type ShopItem,
} from "@/lib/shop";

function categorySlug(cat: string): string {
  return `cat-${cat.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}

interface HeroRightSpotlightProps {
  cafeName: string;
  currency: string;
  shopOpen: boolean;
  banner: FeaturedBanner | undefined;
  items: ShopItem[];
  basket?: Record<string, number>;
  onUpdateBasket?: (itemId: string, delta: number) => void;
  onOpenRewards?: () => void;
  previewMode?: boolean;
  previewViewport?: "auto" | "desktop" | "mobile";
  compactPreview?: boolean;
  onClickPreviewEdit?: () => void;
}

export function HeroRightSpotlight({
  cafeName,
  currency,
  shopOpen,
  banner,
  items,
  basket = {},
  onUpdateBasket,
  onOpenRewards,
  previewMode = false,
  previewViewport = "auto",
  compactPreview = false,
  onClickPreviewEdit,
}: HeroRightSpotlightProps) {
  const desktopSrc = banner?.customImageDataUrl?.trim() || null;
  const mobileSrc = banner?.mobileImageUrl?.trim() || null;
  const hasAnyCustomImage = Boolean(desktopSrc || mobileSrc);
  const isCustomActive = Boolean(
    banner?.enabled && banner.displayMode === "custom" && hasAnyCustomImage,
  );

  const fallbackItem =
    (banner?.itemId ? items.find((i) => i.id === banner.itemId) : undefined) ??
    items.find((i) => !i.soldOut) ??
    items[0];
  const fallbackImg = fallbackItem ? resolveMenuImage(fallbackItem.image, menuImages) : undefined;

  if (isCustomActive && banner) {
    const title = banner.bannerTitle?.trim() || "";
    const description = banner.bannerDescription?.trim() || "";
    const buttonText = banner.bannerButtonText?.trim() || "";
    const actionType = banner.bannerActionType ?? "none";
    const actionTarget = banner.bannerActionTarget?.trim() || "";
    const safeUrl = actionType === "url" ? sanitizeBannerUrl(actionTarget) : null;
    const targetItem =
      actionType === "item"
        ? (items.find((i) => i.id === actionTarget) ?? fallbackItem)
        : undefined;
    const categories = [...new Set(items.map((i) => i.category))];
    const targetCategory =
      actionType === "category"
        ? (categories.find((c) => c === actionTarget) ?? categories[0])
        : undefined;

    const hasOverlay = Boolean(title || description || buttonText);
    const hasInteractiveDestination =
      actionType === "rewards" ||
      (actionType === "category" && Boolean(targetCategory)) ||
      (actionType === "item" && Boolean(targetItem)) ||
      (actionType === "url" && Boolean(safeUrl));

    const effectiveSrc =
      previewViewport === "mobile"
        ? (mobileSrc ?? desktopSrc!)
        : previewViewport === "desktop"
          ? (desktopSrc ?? mobileSrc!)
          : (desktopSrc ?? mobileSrc!);

    const imageAlt = title || `${cafeName} featured promotion`;

    function triggerAction() {
      if (onClickPreviewEdit) {
        onClickPreviewEdit();
        return;
      }
      if (previewMode) {
        if (actionType === "item" && targetItem) {
          toast.info(`Preview action: adds ${targetItem.name} to basket`);
        } else if (actionType === "category" && targetCategory) {
          toast.info(`Preview action: jumps to ${targetCategory} menu section`);
        } else if (actionType === "rewards") {
          toast.info("Preview action: opens Stamp Card / Rewards section");
        } else if (actionType === "url" && safeUrl) {
          toast.info(`Preview action: opens ${safeUrl}`);
        }
        return;
      }

      if (actionType === "category" && targetCategory) {
        document
          .getElementById(categorySlug(targetCategory))
          ?.scrollIntoView({ behavior: "smooth" });
        return;
      }
      if (actionType === "rewards") {
        onOpenRewards?.();
        document.getElementById("loyalty-section")?.scrollIntoView({ behavior: "smooth" });
        return;
      }
      if (actionType === "item" && targetItem) {
        if (!shopOpen) {
          toast.error("Online ordering is currently paused.");
          return;
        }
        if (targetItem.soldOut) {
          toast.error(`${targetItem.name} is currently sold out.`);
          return;
        }
        onUpdateBasket?.(targetItem.id, 1);
        toast.success(`Added ${targetItem.name} to your basket`);
      }
    }

    const mediaNode =
      previewViewport === "auto" && desktopSrc && mobileSrc ? (
        <picture className="block size-full">
          <source media="(max-width: 767px)" srcSet={mobileSrc} />
          <img
            src={desktopSrc}
            alt={imageAlt}
            className="block size-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        </picture>
      ) : (
        <img
          src={effectiveSrc}
          alt={imageAlt}
          className="block size-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
        />
      );

    const ctaClass = compactPreview
      ? "inline-flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-bold text-accent-foreground transition-opacity hover:opacity-95"
      : "inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-4 text-xs font-bold text-accent-foreground transition-opacity hover:opacity-95 sm:text-sm";

    const renderActionControl = () => {
      if (!buttonText) return null;

      if (actionType === "url" && safeUrl && !previewMode && !onClickPreviewEdit) {
        const isExternal = /^https?:\/\//i.test(safeUrl) && banner.bannerOpenInNewTab;
        return (
          <a
            href={safeUrl}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
            className={ctaClass}
          >
            <span>{buttonText}</span>
            <ArrowRight className="size-3.5" aria-hidden />
          </a>
        );
      }

      if (actionType === "none" && !previewMode && !onClickPreviewEdit) {
        const firstAnchor = categories[0] ? `#${categorySlug(categories[0])}` : "#loyalty-section";
        return (
          <a href={firstAnchor} className={ctaClass}>
            <span>{buttonText}</span>
            <ArrowRight className="size-3.5" aria-hidden />
          </a>
        );
      }

      return (
        <button type="button" onClick={triggerAction} className={ctaClass}>
          <span>{buttonText}</span>
          <ArrowRight className="size-3.5" aria-hidden />
        </button>
      );
    };

    const bannerInner = (
      <div
        className={`group relative w-full overflow-hidden rounded-xl ${
          previewViewport === "mobile"
            ? "aspect-[4/3]"
            : compactPreview
              ? "aspect-[16/10]"
              : "aspect-[4/3] sm:aspect-[16/10]"
        }`}
      >
        {mediaNode}
        {hasOverlay ? (
          <div
            className={`absolute inset-x-0 bottom-0 flex flex-col justify-end bg-gradient-to-t from-black/80 via-black/45 to-transparent ${
              compactPreview ? "p-3.5 pt-10" : "p-5 pt-14 sm:p-6"
            }`}
          >
            {title ? (
              <h2
                className={`font-display font-bold leading-tight text-white ${
                  compactPreview ? "text-base" : "text-xl sm:text-2xl"
                }`}
              >
                {title}
              </h2>
            ) : null}
            {description ? (
              <p
                className={`mt-1 line-clamp-2 leading-relaxed text-white/90 ${
                  compactPreview ? "text-[11px]" : "text-xs sm:text-sm"
                }`}
              >
                {description}
              </p>
            ) : null}
            {buttonText ? (
              <div className={compactPreview ? "mt-2" : "mt-3"}>{renderActionControl()}</div>
            ) : null}
          </div>
        ) : null}
      </div>
    );

    if (!buttonText && hasInteractiveDestination) {
      if (actionType === "url" && safeUrl && !previewMode && !onClickPreviewEdit) {
        const isExternal = /^https?:\/\//i.test(safeUrl) && banner.bannerOpenInNewTab;
        return (
          <a
            href={safeUrl}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
            aria-label={imageAlt}
            className="block w-full"
          >
            {bannerInner}
          </a>
        );
      }
      return (
        <button
          type="button"
          onClick={triggerAction}
          aria-label={imageAlt}
          className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left"
        >
          {bannerInner}
        </button>
      );
    }

    if (onClickPreviewEdit && !buttonText) {
      return (
        <button
          type="button"
          onClick={onClickPreviewEdit}
          aria-label="Edit right-side hero banner"
          className="block w-full cursor-pointer border-0 bg-transparent p-0 text-left"
        >
          {bannerInner}
        </button>
      );
    }

    return bannerInner;
  }

  // Fallback: Featured Product Card when custom hero banner is disabled or has no uploaded image
  if (fallbackItem) {
    const qty = basket[fallbackItem.id] ?? 0;
    const badgeLabel = banner?.badge?.trim() || "House Favorite";
    const taglineText =
      banner?.tagline?.trim() ||
      "Rich espresso swirled with silky condensed milk — ready for pickup.";

    return (
      <div
        className={`flex items-center rounded-2xl border border-primary-foreground/15 bg-background/10 backdrop-blur-sm ${
          compactPreview ? "gap-3 p-3.5" : "gap-4 p-4 sm:gap-5 sm:p-5"
        }`}
      >
        <div
          className={`shrink-0 overflow-hidden rounded-xl bg-black/15 ${
            compactPreview ? "size-20" : "size-24 sm:size-32"
          }`}
        >
          {fallbackImg ? (
            <img src={fallbackImg} alt={fallbackItem.name} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center">
              <Coffee className="size-8 opacity-75" aria-hidden />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          {badgeLabel ? (
            <p className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-accent">
              <Star className="size-3.5 fill-current" aria-hidden />
              <span>{badgeLabel}</span>
            </p>
          ) : null}
          <h2
            className={`font-display truncate font-bold text-primary-foreground ${
              compactPreview ? "text-base" : "text-xl sm:text-2xl"
            }`}
          >
            {fallbackItem.name}
          </h2>
          {taglineText ? (
            <p
              className={`line-clamp-2 leading-relaxed text-primary-foreground/85 ${
                compactPreview ? "text-[11px]" : "text-xs sm:text-sm"
              }`}
            >
              {taglineText}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span
              className={`font-display font-bold tabular-nums text-accent ${
                compactPreview ? "text-base" : "text-lg sm:text-xl"
              }`}
            >
              {money(fallbackItem.price, currency)}
            </span>
            {fallbackItem.soldOut ? (
              <span className="text-xs font-semibold text-accent">Sold out</span>
            ) : !shopOpen ? null : previewMode ? (
              <span className="inline-flex h-8 items-center gap-1 rounded-lg bg-accent px-3 text-xs font-bold text-accent-foreground">
                <Plus className="size-3" />
                Add
              </span>
            ) : qty === 0 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => onUpdateBasket?.(fallbackItem.id, 1)}
                className="h-9 rounded-lg bg-accent px-3.5 text-xs font-bold text-accent-foreground hover:opacity-95"
              >
                <Plus className="size-3.5" />
                Add
              </Button>
            ) : (
              <div className="inline-flex h-9 items-center rounded-lg bg-accent text-accent-foreground">
                <button
                  type="button"
                  onClick={() => onUpdateBasket?.(fallbackItem.id, -1)}
                  aria-label={`One less ${fallbackItem.name}`}
                  className="flex size-9 items-center justify-center"
                >
                  <Minus className="size-3.5" />
                </button>
                <span className="min-w-6 text-center font-display text-sm font-bold tabular-nums">
                  {qty}
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateBasket?.(fallbackItem.id, 1)}
                  aria-label={`One more ${fallbackItem.name}`}
                  className="flex size-9 items-center justify-center"
                >
                  <Plus className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex aspect-[16/10] w-full items-center justify-center rounded-xl border border-primary-foreground/15 bg-black/15">
      <Coffee className="size-10 opacity-70" aria-hidden />
    </div>
  );
}
