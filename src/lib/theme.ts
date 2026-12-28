import type { LogoSize, MenuSize } from "./shop";

export type ThemeMode = "light" | "dark" | "system";

export type AccentId =
  "roxpresso" | "espresso" | "matcha" | "berry" | "violet" | "terracotta" | "custom";

export interface CustomBrandColors {
  primary: string;
  accent: string;
  orange: string;
}

export const DEFAULT_CUSTOM_COLORS: CustomBrandColors = {
  primary: "#1C6FFA",
  accent: "#FFD10F",
  orange: "#FD7800",
};

export interface AccentPreset {
  id: Exclude<AccentId, "custom">;
  label: string;
  swatch: string;
  secondarySwatch?: string;
  light: {
    primary: string;
    ring: string;
    accent: string;
    accentForeground: string;
    low: string;
  };
  dark: {
    primary: string;
    ring: string;
    accent: string;
    accentForeground: string;
    low: string;
  };
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: "roxpresso",
    label: "Roxpresso",
    swatch: "oklch(0.580 0.222 260.6)", // Azul brillante #1C6FFA
    secondarySwatch: "oklch(0.875 0.177 92.5)", // Amarillo activo #FFD10F
    light: {
      primary: "oklch(0.580 0.222 260.6)",
      ring: "oklch(0.580 0.222 260.6)",
      accent: "oklch(0.875 0.177 92.5)",
      accentForeground: "oklch(0.251 0.072 261.7)",
      low: "oklch(0.62 0.19 48.5)", // Naranja #FD7800 (accessible on white)
    },
    dark: {
      primary: "oklch(0.64 0.21 260.6)",
      ring: "oklch(0.875 0.177 92.5)",
      accent: "oklch(0.875 0.177 92.5)",
      accentForeground: "oklch(0.217 0.055 261.6)",
      low: "oklch(0.745 0.185 52)",
    },
  },
  {
    id: "espresso",
    label: "Espresso",
    swatch: "oklch(0.44 0.11 52)",
    light: {
      primary: "oklch(0.44 0.11 52)",
      ring: "oklch(0.44 0.11 52)",
      accent: "oklch(0.94 0.03 65)",
      accentForeground: "oklch(0.32 0.09 50)",
      low: "oklch(0.56 0.16 48)",
    },
    dark: {
      primary: "oklch(0.78 0.1 62)",
      ring: "oklch(0.78 0.1 62)",
      accent: "oklch(0.31 0.05 55)",
      accentForeground: "oklch(0.92 0.04 65)",
      low: "oklch(0.78 0.14 60)",
    },
  },
  {
    id: "matcha",
    label: "Matcha",
    swatch: "oklch(0.45 0.12 152)",
    light: {
      primary: "oklch(0.45 0.12 152)",
      ring: "oklch(0.45 0.12 152)",
      accent: "oklch(0.94 0.035 152)",
      accentForeground: "oklch(0.3 0.09 152)",
      low: "oklch(0.56 0.16 48)",
    },
    dark: {
      primary: "oklch(0.77 0.12 152)",
      ring: "oklch(0.77 0.12 152)",
      accent: "oklch(0.3 0.055 152)",
      accentForeground: "oklch(0.91 0.05 152)",
      low: "oklch(0.78 0.14 60)",
    },
  },
  {
    id: "berry",
    label: "Berry",
    swatch: "oklch(0.46 0.17 355)",
    light: {
      primary: "oklch(0.46 0.17 355)",
      ring: "oklch(0.46 0.17 355)",
      accent: "oklch(0.94 0.035 355)",
      accentForeground: "oklch(0.32 0.13 355)",
      low: "oklch(0.56 0.16 48)",
    },
    dark: {
      primary: "oklch(0.76 0.14 355)",
      ring: "oklch(0.76 0.14 355)",
      accent: "oklch(0.32 0.065 355)",
      accentForeground: "oklch(0.91 0.055 355)",
      low: "oklch(0.78 0.14 60)",
    },
  },
  {
    id: "violet",
    label: "Violet",
    swatch: "oklch(0.43 0.15 295)",
    light: {
      primary: "oklch(0.43 0.15 295)",
      ring: "oklch(0.43 0.15 295)",
      accent: "oklch(0.93 0.035 300)",
      accentForeground: "oklch(0.3 0.12 295)",
      low: "oklch(0.5 0.13 60)",
    },
    dark: {
      primary: "oklch(0.76 0.13 295)",
      ring: "oklch(0.76 0.13 295)",
      accent: "oklch(0.32 0.06 300)",
      accentForeground: "oklch(0.9 0.06 295)",
      low: "oklch(0.82 0.12 75)",
    },
  },
  {
    id: "terracotta",
    label: "Orange",
    swatch: "oklch(0.717 0.189 50.2)", // Naranja #FD7800
    light: {
      primary: "oklch(0.6 0.19 48.5)",
      ring: "oklch(0.717 0.189 50.2)",
      accent: "oklch(0.95 0.04 58)",
      accentForeground: "oklch(0.34 0.12 40)",
      low: "oklch(0.56 0.2 28)",
    },
    dark: {
      primary: "oklch(0.745 0.185 52)",
      ring: "oklch(0.745 0.185 52)",
      accent: "oklch(0.33 0.07 46)",
      accentForeground: "oklch(0.94 0.05 58)",
      low: "oklch(0.76 0.18 32)",
    },
  },
];

const THEME_STORAGE_KEY = "cafe-theme-v2";

export interface ThemePreference {
  mode: ThemeMode;
  accent: AccentId;
  customColors: CustomBrandColors;
  menuSize: MenuSize;
  logoSize: LogoSize;
}

export const DEFAULT_THEME_PREF: ThemePreference = {
  mode: "light",
  accent: "roxpresso",
  customColors: { ...DEFAULT_CUSTOM_COLORS },
  menuSize: "regular",
  logoSize: "medium",
};

export function isValidHex(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

export function normalizeHex(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  return fallback;
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = normalizeHex(hex, "#1C6FFA").slice(1);
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hh < 60) {
    r = c;
    g = x;
  } else if (hh < 120) {
    r = x;
    g = c;
  } else if (hh < 180) {
    g = c;
    b = x;
  } else if (hh < 240) {
    g = x;
    b = c;
  } else if (hh < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Returns crisp dark or white text color based on WCAG relative luminance of a hex color. */
export function contrastTextForHex(hex: string): string {
  const clean = normalizeHex(hex, "#1C6FFA").slice(1);
  const chan = (offset: number) => {
    const v = parseInt(clean.slice(offset, offset + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lum = 0.2126 * chan(0) + 0.7152 * chan(2) + 0.0722 * chan(4);
  return lum > 0.45 ? "#14213D" : "#FFFFFF";
}

function parseMenuSize(value: unknown): MenuSize {
  return value === "compact" || value === "regular" || value === "large" ? value : "regular";
}

function parseLogoSize(value: unknown): LogoSize {
  return value === "small" || value === "medium" || value === "large" ? value : "medium";
}

export function readThemePreference(): ThemePreference {
  if (typeof window === "undefined") return DEFAULT_THEME_PREF;
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (!raw) return DEFAULT_THEME_PREF;
    const parsed = JSON.parse(raw) as Partial<ThemePreference>;
    const mode: ThemeMode =
      parsed.mode === "light" || parsed.mode === "dark" || parsed.mode === "system"
        ? parsed.mode
        : "light";
    const accent: AccentId =
      parsed.accent === "custom" || ACCENT_PRESETS.some((p) => p.id === parsed.accent)
        ? (parsed.accent as AccentId)
        : "roxpresso";
    const rawColors = parsed.customColors;
    const customColors: CustomBrandColors = {
      primary:
        rawColors && isValidHex(rawColors.primary)
          ? rawColors.primary.toUpperCase()
          : DEFAULT_CUSTOM_COLORS.primary,
      accent:
        rawColors && isValidHex(rawColors.accent)
          ? rawColors.accent.toUpperCase()
          : DEFAULT_CUSTOM_COLORS.accent,
      orange:
        rawColors && isValidHex(rawColors.orange)
          ? rawColors.orange.toUpperCase()
          : DEFAULT_CUSTOM_COLORS.orange,
    };
    return {
      mode,
      accent,
      customColors,
      menuSize: parseMenuSize(parsed.menuSize),
      logoSize: parseLogoSize(parsed.logoSize),
    };
  } catch {
    return DEFAULT_THEME_PREF;
  }
}

export function saveThemePreference(pref: ThemePreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(pref));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  applyThemePreference(pref);
}

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyThemePreference(pref: ThemePreference): void {
  if (typeof document === "undefined") return;
  const isDark = resolveIsDark(pref.mode);
  const root = document.documentElement;
  root.classList.toggle("dark", isDark);

  if (pref.accent === "custom") {
    const primary = normalizeHex(pref.customColors.primary, DEFAULT_CUSTOM_COLORS.primary);
    const accent = normalizeHex(pref.customColors.accent, DEFAULT_CUSTOM_COLORS.accent);
    const orange = normalizeHex(pref.customColors.orange, DEFAULT_CUSTOM_COLORS.orange);
    root.style.setProperty("--primary", primary);
    root.style.setProperty("--primary-foreground", contrastTextForHex(primary));
    root.style.setProperty("--ring", primary);
    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-foreground", contrastTextForHex(accent));
    root.style.setProperty("--low", orange);
    root.style.setProperty("--color-brand-orange", orange);
    root.style.setProperty("--color-brand-yellow", accent);
    return;
  }

  root.style.removeProperty("--primary-foreground");
  root.style.removeProperty("--color-brand-orange");
  root.style.removeProperty("--color-brand-yellow");
  const preset = ACCENT_PRESETS.find((p) => p.id === pref.accent) ?? ACCENT_PRESETS[0]!;
  const tokens = isDark ? preset.dark : preset.light;
  root.style.setProperty("--primary", tokens.primary);
  root.style.setProperty("--ring", tokens.ring);
  root.style.setProperty("--accent", tokens.accent);
  root.style.setProperty("--accent-foreground", tokens.accentForeground);
  root.style.setProperty("--low", tokens.low);
}
