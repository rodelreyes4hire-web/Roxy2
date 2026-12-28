import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = {
  inline: 4,
  stack: 8,
  item: 12,
  inset: 16,
  margin: 20,
  group: 32,
  pause: 48,
  hero: 96,
} as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// The idea: a cafe's till that always knows what the stock still allows, set in ube violet on white, moving like a stamp.
// Display type is Bricolage Grotesque (titles and figures); body is the system face.
export const fonts = {
  display: "BricolageGrotesque_700Bold",
  figure: "BricolageGrotesque_600SemiBold",
} as const;

// Crema amber marks what is running low; nothing else wears it.
export const lowColor = { light: "#9a4f00", dark: "#f2b25c" } as const;

// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#ffffff",
    foreground: "#1d1420",
    card: "#f6f3f8",
    cardForeground: "#1d1420",
    primary: "#5b3a9b",
    primaryForeground: "#ffffff",
    secondary: "#efebf2",
    secondaryForeground: "#1d1420",
    muted: "#efebf2",
    mutedForeground: "#665b6c",
    destructive: "#c4161c",
    destructiveForeground: "#ffffff",
    border: "#e4dfe8",
    input: "#efebf2",
  },
  dark: {
    background: "#151018",
    foreground: "#f4eff7",
    card: "#211a26",
    cardForeground: "#f4eff7",
    primary: "#b89cf0",
    primaryForeground: "#1a1020",
    secondary: "#2c2432",
    secondaryForeground: "#f4eff7",
    muted: "#2c2432",
    mutedForeground: "#aea4b5",
    destructive: "#ff6b61",
    destructiveForeground: "#200000",
    border: "#3a3141",
    input: "#2c2432",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
