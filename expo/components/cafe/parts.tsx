import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import type { ReactNode } from "react";
import { Platform, Pressable, Text, type TextInputProps, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTabBarClearance } from "@/components/floating-tab-bar";
import { Input } from "@/components/ui/Input";
import type { MenuItem } from "@/lib/cafe";
import { menuImages } from "@/lib/images";
import { symbolProps } from "@/lib/symbols";
import { hairline, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

/** Top padding for a tab's own title: the status bar, where the system does not already inset the scroll view. */
export function useTopInset(): number {
  const insets = useSafeAreaInsets();
  return Platform.OS === "ios" ? 8 : insets.top + 8;
}

/** Space a tab screen keeps free at the bottom for the tab bar, where the system does not already keep it. */
export function useBottomClearance(): number {
  const web = useTabBarClearance();
  return Platform.OS === "web" ? web : 16;
}

/** How far above the screen's bottom edge a bar pinned over a tab's content sits, clear of the tab bar. */
export function usePinnedBottom(): number {
  const insets = useSafeAreaInsets();
  const web = useTabBarClearance();
  if (Platform.OS === "web") return web - 8;
  // iPhone's tab bar floats over the content; Android's sits below the screen.
  return Platform.OS === "ios" ? insets.bottom + 64 : 12;
}

export function ScreenTitle({ children, trailing }: { children: string; trailing?: ReactNode }) {
  return (
    <View className="flex-row items-end justify-between px-margin pb-item">
      <Text
        accessibilityRole="header"
        className="font-display text-foreground"
        style={{ fontSize: 34, lineHeight: 41, letterSpacing: -0.6 }}
      >
        {children}
      </Text>
      {trailing}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text
      accessibilityRole="header"
      className="px-margin pb-stack pt-group font-figure text-foreground"
      style={{ fontSize: 22, lineHeight: 28 }}
    >
      {children}
    </Text>
  );
}

/** The picture of a menu item; one the owner added shows a cup until it has a photo. */
export function ItemPhoto({
  item,
  size,
  radius,
}: {
  item: Pick<MenuItem, "image" | "name">;
  size?: number;
  radius: number;
}) {
  const c = useThemeColors();
  const source = item.image ? menuImages[item.image] : undefined;
  const box = size ? { width: size, height: size } : { width: "100%" as const, aspectRatio: 1 };
  return (
    <View
      style={{
        ...box,
        borderRadius: radius,
        borderWidth: hairline,
        borderColor: c.border,
        overflow: "hidden",
      }}
      className="items-center justify-center bg-card"
    >
      {source ? (
        <Image
          source={source}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={200}
          accessibilityLabel={item.name}
        />
      ) : (
        <SymbolView
          {...symbolProps("cup.and.saucer")}
          size={size ? size * 0.45 : 44}
          tintColor={c.mutedForeground}
        />
      )}
    </View>
  );
}

export function Field({
  label,
  suffix,
  className,
  ...props
}: TextInputProps & { label: string; suffix?: string; className?: string }) {
  return (
    <View className={cn("min-w-0 gap-inline", className)}>
      <Text className="text-[13px] text-muted-foreground">{label}</Text>
      <View className="flex-row items-center gap-stack">
        <Input className="min-w-0 flex-1 text-[17px]" accessibilityLabel={label} {...props} />
        {suffix ? (
          <Text className="min-w-[28px] text-[15px] text-muted-foreground">{suffix}</Text>
        ) : null}
      </View>
    </View>
  );
}

/** A row of a summary: what it is on the left, the figure on the right. */
export function FigureRow({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: string;
}) {
  return (
    <View className="min-h-[36px] flex-row items-baseline justify-between gap-item">
      <Text
        className={cn(
          "flex-1 text-[15px] text-muted-foreground",
          strong && "text-[17px] text-foreground",
        )}
      >
        {label}
      </Text>
      <Text
        className={cn("text-foreground", strong ? "font-display" : "font-figure")}
        style={{
          fontSize: strong ? 22 : 17,
          fontVariant: ["tabular-nums"],
          ...(tone ? { color: tone } : null),
        }}
      >
        {value}
      </Text>
    </View>
  );
}

export function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-60"
    >
      <SymbolView {...symbolProps("plus")} size={22} tintColor={c.primary} />
    </Pressable>
  );
}
