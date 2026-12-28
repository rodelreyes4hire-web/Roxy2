import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FigureRow } from "@/components/cafe/parts";
import { Button } from "@/components/ui/Button";
import { amount, isLow, money } from "@/lib/cafe";
import { readable } from "@/lib/layout";
import { useEntrance } from "@/lib/motion";
import { useCafe } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { hairline, lowColor, radius, useAppColorScheme, useThemeColors } from "@/lib/theme";

export default function Receipt() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useCafe();
  const c = useThemeColors();
  const scheme = useAppColorScheme();
  const insets = useSafeAreaInsets();
  useEntrance("receipt");
  const sale = state.sales.find((s) => s.id === id);

  if (!sale) {
    return (
      <View className="flex-1 items-center justify-center gap-item bg-background px-margin">
        <Text className="text-center text-[17px] text-foreground">
          This receipt is no longer here.
        </Text>
        <Button onPress={() => router.back()}>Back to the till</Button>
      </View>
    );
  }

  // What this order used that is now running low: said here, while it can still be reordered.
  const usedIds = new Set(
    sale.lines.flatMap(
      (l) => state.items.find((i) => i.id === l.itemId)?.recipe.map((r) => r.ingredientId) ?? [],
    ),
  );
  const low = state.ingredients.filter((i) => usedIds.has(i.id) && isLow(i));
  const time = new Date(sale.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 32,
          paddingBottom: 32,
          paddingHorizontal: 20,
          gap: 32,
          ...readable,
        }}
      >
        <View
          style={{ borderRadius: radius.card, borderWidth: hairline, borderColor: c.border }}
          className="gap-inset bg-card p-margin"
        >
          <View className="items-center gap-inline">
            <Text
              className="font-display text-primary"
              style={{ fontSize: 34, lineHeight: 41, letterSpacing: -0.8 }}
            >
              {state.cafeName}
            </Text>
            <Text className="text-[15px] text-muted-foreground">
              Order {sale.number}, {time}
            </Text>
          </View>
          <View style={{ height: hairline, backgroundColor: c.border }} />
          <View>
            {sale.lines.map((l) => (
              <FigureRow
                key={l.itemId}
                label={`${l.qty} × ${l.name}`}
                value={money(l.qty * l.price, state.currency)}
              />
            ))}
          </View>
          <View style={{ height: hairline, backgroundColor: c.border }} />
          <FigureRow
            strong
            label={`Paid, ${sale.payment}`}
            value={money(sale.total, state.currency)}
          />
        </View>
        {low.length > 0 ? (
          <View className="gap-stack">
            {low.map((ing) => (
              <Pressable
                key={ing.id}
                accessibilityRole="button"
                onPress={() => router.push(`/ingredient/${ing.id}`)}
                className="min-h-[44px] flex-row items-center gap-item active:opacity-60"
              >
                <SymbolView
                  {...symbolProps("exclamationmark.triangle.fill")}
                  size={18}
                  tintColor={lowColor[scheme]}
                />
                <Text className="flex-1 text-[15px] text-foreground">
                  {ing.name} is running low, {amount(ing.stock, ing.unit)} left
                </Text>
                <SymbolView
                  {...symbolProps("chevron.right")}
                  size={14}
                  tintColor={c.mutedForeground}
                />
              </Pressable>
            ))}
          </View>
        ) : null}
      </ScrollView>
      <View
        style={{ paddingBottom: insets.bottom + 16, ...readable }}
        className="px-margin pt-item"
      >
        <Button onPress={() => router.back()} className="min-h-[56px] rounded-card">
          New order
        </Button>
      </View>
    </View>
  );
}
