import { useId, useState } from "react";

export interface LiquidSliderStop {
  value: number;
  label: string;
}

interface LiquidGooeySliderProps {
  id?: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** Kept for API compatibility; shown cleanly in the value readout when valueSummary is omitted. */
  bubbleText?: string;
  /** Right-hand value readout (e.g. "Medium · 4 cols"). */
  valueSummary?: string;
  accentColor?: string;
  stops?: LiquidSliderStop[];
  onChange: (nextValue: number) => void;
  disabled?: boolean;
}

/**
 * Clean, minimal slider with a subtle smooth liquid thumb stretch on drag.
 */
export function LiquidGooeySlider({
  id,
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  bubbleText,
  valueSummary,
  accentColor = "#0052FF",
  stops,
  onChange,
  disabled = false,
}: LiquidGooeySliderProps) {
  const reactId = useId();
  const inputId = id ?? `slider-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [active, setActive] = useState(false);

  const clamped = Math.max(min, Math.min(max, value));
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;
  const minLabel = stops?.[0]?.label;
  const maxLabel = stops && stops.length > 1 ? stops[stops.length - 1]?.label : undefined;

  return (
    <div className={`select-none ${disabled ? "pointer-events-none opacity-55" : ""}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="text-xs font-semibold text-foreground">
          {label}
        </label>
        <span className="font-mono text-[11px] font-semibold tabular-nums text-[#0052FF]">
          {valueSummary ?? bubbleText ?? clamped}
        </span>
      </div>

      <div className="relative flex h-6 items-center">
        {/* Track */}
        <div className="relative h-2 w-full overflow-hidden rounded-full bg-secondary">
          <div
            className="h-full rounded-full transition-[width] duration-75 ease-out motion-reduce:transition-none"
            style={{ width: `${pct}%`, backgroundColor: accentColor }}
          />
        </div>

        {/* Simple Tactile Thumb */}
        <div
          aria-hidden
          className="pointer-events-none absolute top-1/2 rounded-full border-2 border-white shadow-md transition-transform duration-150 ease-out motion-reduce:transition-none"
          style={{
            left: `${pct}%`,
            width: "20px",
            height: "20px",
            backgroundColor: accentColor,
            transform: active
              ? "translate(-50%, -50%) scaleX(1.18) scaleY(0.92)"
              : "translate(-50%, -50%) scale(1)",
          }}
        />

        {/* Accessible Native Range Input */}
        <input
          id={inputId}
          type="range"
          min={min}
          max={max}
          step={step}
          value={clamped}
          disabled={disabled}
          aria-label={label}
          aria-valuetext={valueSummary ?? bubbleText}
          onChange={(e) => onChange(Number(e.target.value))}
          onPointerDown={() => setActive(true)}
          onPointerUp={() => setActive(false)}
          onPointerCancel={() => setActive(false)}
          onBlur={() => setActive(false)}
          className="absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
        />
      </div>

      {minLabel && maxLabel ? (
        <div className="mt-1 flex items-center justify-between text-[10px] font-medium text-muted-foreground">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(min)}
            className="hover:text-foreground"
          >
            {minLabel}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(max)}
            className="hover:text-foreground"
          >
            {maxLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}
