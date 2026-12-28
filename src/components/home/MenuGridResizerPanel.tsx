import { LayoutGrid, RotateCcw } from "lucide-react";

import { LiquidGooeySlider, type LiquidSliderStop } from "@/components/ui/LiquidGooeySlider";
import {
  MENU_GRID_DENSITY_DEFAULT,
  MENU_GRID_SCALE_DEFAULT,
  resolveMenuGridLayout,
  type HomeContentSettings,
} from "@/lib/shop";

const SCALE_STOPS: LiquidSliderStop[] = [
  { value: 0, label: "Smallest" },
  { value: 25, label: "Small" },
  { value: 50, label: "Medium" },
  { value: 75, label: "Large" },
  { value: 100, label: "Biggest" },
];

const DENSITY_STOPS: LiquidSliderStop[] = [
  { value: 0, label: "Tightest" },
  { value: 25, label: "Compact" },
  { value: 50, label: "Balanced" },
  { value: 75, label: "Roomy" },
  { value: 100, label: "Spacious" },
];

interface MenuGridResizerPanelProps {
  homeContent: Partial<HomeContentSettings>;
  onPatchHome: (patch: Partial<HomeContentSettings>) => void;
  /** Compact 2-column horizontal layout for the inline admin bar above the storefront menu. */
  layout?: "stacked" | "inline";
  /** Show a miniature live schematic preview grid (useful inside the Staff Website Customizer). */
  showMiniPreview?: boolean;
  disabled?: boolean;
}

/**
 * Admin-only Menu Grid Resizer & Grid Density panel powered by LiquidGooeySlider.
 * Controls both card scale (Smallest -> Biggest) and spacing density (Tightest -> Spacious).
 */
export function MenuGridResizerPanel({
  homeContent,
  onPatchHome,
  layout = "stacked",
  showMiniPreview = false,
  disabled = false,
}: MenuGridResizerPanelProps) {
  const grid = resolveMenuGridLayout(homeContent);
  const isDefault =
    grid.scale === MENU_GRID_SCALE_DEFAULT && grid.density === MENU_GRID_DENSITY_DEFAULT;

  function handleReset() {
    onPatchHome({
      menuGridScale: MENU_GRID_SCALE_DEFAULT,
      menuGridDensity: MENU_GRID_DENSITY_DEFAULT,
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <LayoutGrid className="size-3.5 text-[#0052FF]" aria-hidden />
          <span>Menu Grid Size &amp; Density</span>
        </div>

        {!isDefault ? (
          <button
            type="button"
            disabled={disabled}
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            <RotateCcw className="size-3" aria-hidden />
            Reset
          </button>
        ) : null}
      </div>

      <div className={layout === "inline" ? "grid gap-4 md:grid-cols-2 md:gap-6" : "space-y-3.5"}>
        <LiquidGooeySlider
          label="Menu Grid Size"
          value={grid.scale}
          min={0}
          max={100}
          step={1}
          bubbleText={grid.sizeShort}
          valueSummary={`${grid.sizeLabel} · ${grid.desktopCols} cols`}
          accentColor="#0052FF"
          stops={SCALE_STOPS}
          disabled={disabled}
          onChange={(menuGridScale) => onPatchHome({ menuGridScale })}
        />

        <LiquidGooeySlider
          label="Grid Density & Spacing"
          value={grid.density}
          min={0}
          max={100}
          step={1}
          bubbleText={`${grid.gapPx}px`}
          valueSummary={`${grid.densityLabel} · ${grid.gapPx}px gap`}
          accentColor="#0052FF"
          stops={DENSITY_STOPS}
          disabled={disabled}
          onChange={(menuGridDensity) => onPatchHome({ menuGridDensity })}
        />
      </div>

      {/* Optional Live Miniature Schematic Grid Preview (Staff Customizer) */}
      {showMiniPreview ? (
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <div className="mb-2.5 flex items-center justify-between gap-2 text-[11px] text-[#64748B]">
            <span className="font-semibold text-[#0B1B3B]">
              Live Grid Preview ({grid.desktopCols} cols desktop · {grid.mobileCols} cols mobile)
            </span>
            <span className="font-mono tabular-nums">
              Gap {grid.gapPx}px · Pad {grid.cardPaddingPx}px
            </span>
          </div>
          <div
            className="grid transition-all duration-200"
            style={{
              gridTemplateColumns: `repeat(${grid.desktopCols}, minmax(0, 1fr))`,
              gap: `${Math.max(4, Math.round(grid.gapPx * 0.55))}px`,
            }}
          >
            {Array.from({ length: grid.desktopCols * 2 }, (_, idx) => (
              <div
                key={idx}
                className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xs transition-all duration-200"
              >
                <div className="aspect-square w-full bg-[#EFF6FF]" />
                <div
                  className="space-y-1.5"
                  style={{
                    padding: `${Math.max(5, Math.round(grid.cardPaddingPx * 0.55))}px`,
                  }}
                >
                  <div
                    className="w-4/5 rounded-full bg-[#0B1B3B]/80"
                    style={{ height: `${Math.max(5, Math.round(grid.titleSizePx * 0.45))}px` }}
                  />
                  {grid.descLines > 0 ? (
                    <div className="h-1.5 w-3/5 rounded-full bg-[#94A3B8]/60" />
                  ) : null}
                  <div className="flex items-center justify-between pt-0.5">
                    <div
                      className="w-1/3 rounded-full bg-[#0052FF]"
                      style={{ height: `${Math.max(5, Math.round(grid.priceSizePx * 0.42))}px` }}
                    />
                    <div className="h-3.5 w-7 rounded-full bg-[#FFD400]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
