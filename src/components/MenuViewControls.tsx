import { AlignJustify, LayoutGrid, List, Minus, Plus } from "lucide-react";

export type MenuViewMode = "grid" | "list" | "compact";

const VIEW_MODES: Array<{
  id: MenuViewMode;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: "grid", label: "Grid", icon: LayoutGrid },
  { id: "list", label: "List", icon: List },
  { id: "compact", label: "Compact", icon: AlignJustify },
];

export function readMenuViewMode(
  storageKey: string,
  fallback: MenuViewMode = "grid",
): MenuViewMode {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw === "grid" || raw === "list" || raw === "compact") return raw;
  } catch {
    // Ignore storage read errors in restricted environments
  }
  return fallback;
}

export function saveMenuViewMode(storageKey: string, mode: MenuViewMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, mode);
  } catch {
    // Ignore storage write errors
  }
}

interface MenuViewModeSwitcherProps {
  value: MenuViewMode;
  onChange: (mode: MenuViewMode) => void;
  className?: string;
}

export function MenuViewModeSwitcher({
  value,
  onChange,
  className = "",
}: MenuViewModeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="Menu view mode"
      className={`inline-flex items-center gap-1 rounded-full border border-border bg-card p-1 shadow-2xs ${className}`}
    >
      {VIEW_MODES.map((opt) => {
        const Icon = opt.icon;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-pressed={active}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-bold whitespace-nowrap transition-all ${
              active
                ? "bg-[#0052FF] text-white shadow-xs"
                : "text-muted-foreground hover:bg-secondary hover:text-foreground"
            }`}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

interface MenuQuantityStepperProps {
  qty: number;
  itemName: string;
  soldOut?: boolean;
  disabled?: boolean;
  addLabel?: string;
  addAriaLabel?: string;
  size?: "sm" | "md";
  onAdd: () => void;
  onIncrement: () => void;
  onDecrement: () => void;
}

export function MenuQuantityStepper({
  qty,
  itemName,
  soldOut = false,
  disabled = false,
  addLabel = "Add",
  addAriaLabel,
  size = "md",
  onAdd,
  onIncrement,
  onDecrement,
}: MenuQuantityStepperProps) {
  if (soldOut) {
    return (
      <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-muted-foreground">
        Sold out
      </span>
    );
  }

  if (disabled) return null;

  const isSmall = size === "sm";

  if (qty > 0) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={`inline-flex shrink-0 items-center rounded-xl border border-border/80 bg-secondary/80 p-0.5 shadow-2xs ${
          isSmall ? "h-8 gap-0.5" : "h-9 gap-1"
        }`}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDecrement();
          }}
          aria-label={`One less ${itemName}`}
          className={`flex items-center justify-center rounded-lg border border-border/60 bg-card text-foreground shadow-2xs transition-colors hover:bg-card/80 active:scale-95 ${
            isSmall ? "size-7" : "size-8"
          }`}
        >
          <Minus className="size-3.5 stroke-[2.5]" aria-hidden />
        </button>
        <span
          className={`text-center font-display font-extrabold tabular-nums text-foreground ${
            isSmall ? "min-w-5 text-xs" : "min-w-6 text-sm"
          }`}
          aria-live="polite"
        >
          {qty}
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onIncrement();
          }}
          aria-label={`One more ${itemName}`}
          className={`flex items-center justify-center rounded-lg bg-[#0052FF] text-white shadow-2xs transition-colors hover:bg-[#0046D5] active:scale-95 ${
            isSmall ? "size-7" : "size-8"
          }`}
        >
          <Plus className="size-3.5 stroke-[2.5]" aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onAdd();
      }}
      aria-label={addAriaLabel ?? `Add ${itemName}`}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFD400] font-extrabold text-[#0B1B3B] whitespace-nowrap shadow-2xs transition-colors hover:bg-[#F5CB00] active:scale-[0.98] ${
        isSmall ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-xs"
      }`}
    >
      <Plus className="size-3.5 stroke-[2.5]" aria-hidden />
      <span>{addLabel}</span>
    </button>
  );
}
