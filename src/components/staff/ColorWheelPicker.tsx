import { useCallback, useRef, useState, type PointerEvent } from "react";

import { Input } from "@/components/ui/input";
import { hexToHsl, hslToHex, isValidHex } from "@/lib/theme";

interface ColorWheelPickerProps {
  value: string;
  onChange: (hex: string) => void;
  label?: string | undefined;
}

export function ColorWheelPicker({ value, onChange, label }: ColorWheelPickerProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastHexRef = useRef(value.toUpperCase());
  const [editingHex, setEditingHex] = useState<string | null>(null);

  const normalizedValue = value.toUpperCase();
  lastHexRef.current = normalizedValue;
  const hsl = hexToHsl(normalizedValue);

  const emitColor = useCallback(
    (nextHex: string) => {
      const upper = nextHex.toUpperCase();
      if (upper === lastHexRef.current) return;
      lastHexRef.current = upper;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        onChange(upper);
      });
    },
    [onChange],
  );

  const pickAtPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = wheelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const radius = rect.width / 2;
      const dx = clientX - (rect.left + radius);
      const dy = clientY - (rect.top + radius);
      const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
      // CSS conic-gradient starts at top (0deg) and goes clockwise.
      const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;
      const sat = Math.min(100, (dist / radius) * 100);
      const light = Math.max(15, Math.min(85, hsl.l));
      emitColor(hslToHex(angle, sat, light));
    },
    [hsl.l, emitColor],
  );

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pickAtPoint(e.clientX, e.clientY);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!draggingRef.current) return;
    pickAtPoint(e.clientX, e.clientY);
  }

  function handlePointerUp(e: PointerEvent<HTMLDivElement>) {
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
    } catch {
      // Pointer may already be released.
    }
  }

  // Position the indicator dot on the wheel matching conic-gradient (0deg = top, clockwise).
  const angleRad = ((hsl.h - 90) * Math.PI) / 180;
  const distPct = Math.min(100, hsl.s) / 2;
  const markerLeft = `${50 + Math.cos(angleRad) * distPct}%`;
  const markerTop = `${50 + Math.sin(angleRad) * distPct}%`;

  const lightGradient = `linear-gradient(to right, ${hslToHex(hsl.h, hsl.s, 15)}, ${hslToHex(hsl.h, hsl.s, 50)}, ${hslToHex(hsl.h, hsl.s, 85)})`;
  const shadeOpacity = hsl.l < 50 ? (50 - hsl.l) / 50 : 0;
  const tintOpacity = hsl.l > 50 ? (hsl.l - 50) / 50 : 0;

  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-background p-4">
      <div
        ref={wheelRef}
        aria-label={label ? `${label} color wheel` : "Color wheel"}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="relative size-[184px] cursor-crosshair select-none touch-none overflow-hidden rounded-full shadow-inner ring-1 ring-border"
        style={{
          background:
            "radial-gradient(circle, #ffffff 0%, transparent 70%), conic-gradient(from 0deg, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)",
        }}
      >
        {shadeOpacity > 0 ? (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full bg-black"
            style={{ opacity: shadeOpacity * 0.85 }}
          />
        ) : null}
        {tintOpacity > 0 ? (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-full bg-white"
            style={{ opacity: tintOpacity * 0.85 }}
          />
        ) : null}
        <span
          aria-hidden
          className="pointer-events-none absolute size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md ring-1 ring-black/30"
          style={{ left: markerLeft, top: markerTop, backgroundColor: normalizedValue }}
        />
      </div>

      <div className="w-full space-y-1.5">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Brightness</span>
          <span className="tabular-nums">{hsl.l}%</span>
        </div>
        <input
          type="range"
          min={15}
          max={85}
          value={hsl.l}
          onChange={(e) => onChange(hslToHex(hsl.h, hsl.s, Number(e.target.value)))}
          aria-label="Color brightness"
          className="h-3 w-full cursor-pointer appearance-none rounded-full outline-none ring-1 ring-border"
          style={{ background: lightGradient }}
        />
      </div>

      <div className="flex w-full items-center gap-2">
        <label
          className="relative flex size-10 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border border-border shadow-sm"
          style={{ backgroundColor: normalizedValue }}
          title="Pick with system color picker"
        >
          <input
            type="color"
            value={isValidHex(normalizedValue) ? normalizedValue : "#1C6FFA"}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="System color picker"
          />
        </label>
        <Input
          value={editingHex ?? normalizedValue}
          onFocus={() => setEditingHex(normalizedValue)}
          onBlur={() => setEditingHex(null)}
          onChange={(e) => {
            const raw = e.target.value.toUpperCase();
            setEditingHex(raw);
            if (isValidHex(raw)) {
              onChange(raw);
            }
          }}
          placeholder="#1C6FFA"
          maxLength={7}
          className="h-10 font-mono text-sm uppercase"
          aria-label="Hex color code"
        />
      </div>
    </div>
  );
}
