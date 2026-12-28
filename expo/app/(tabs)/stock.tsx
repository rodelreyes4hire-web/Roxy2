import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, Text, View } from "react-native";

import { AddButton, ScreenTitle, useBottomClearance, useTopInset } from "@/components/cafe/parts";
import { EmptyState } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { amount, type Ingredient, isLow } from "@/lib/cafe";
import { tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { hairline, lowColor, useAppColorScheme, useThemeColors } from "@/lib/theme";

export default function Stock() {
  const { state, restock, restore } = useCafe();
  const toast = useToast();
  const c = useThemeColors();
  const scheme = useAppColorScheme();
  const top = useTopInset();
  const bottom = useBottomClearance();
  const rows = [...state.ingredients].sort(
    (a, b) => Number(isLow(b)) - Number(isLow(a)) || a.name.localeCompare(b.name),
  );
  const low = rows.filter(isLow).length;

  function addPack(ing: Ingredient) {
    const before = state;
    tick();
    restock(ing.id, 1);
    toast.show({
      message: `Added ${amount(ing.packSize, ing.unit)} of ${ing.name}`,
      action: { label: "Undo", onPress: () => restore(before) },
    });
  }

  return (
    <FlatList
      className="flex-1 bg-background"
      data={rows}
      keyExtractor={(i) => i.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: top, paddingBottom: bottom, ...readable }}
      ListHeaderComponent={
        <View>
          <ScreenTitle
            trailing={
              <AddButton label="Add ingredient" onPress={() => router.push("/ingredient/new")} />
            }
          >
            Stock
          </ScreenTitle>
          {low > 0 ? (
            <Text
              className="px-margin pb-stack text-[15px] font-semibold"
              style={{ color: lowColor[scheme] }}
            >
              {low} running low
            </Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <View className="pt-pause">
          <EmptyState
            title="Nothing in stock yet"
            systemImage="shippingbox"
            description="Add the ingredients and supplies you buy."
            action={{ label: "Add an ingredient", onPress: () => router.push("/ingredient/new") }}
          />
        </View>
      }
      ItemSeparatorComponent={() => (
        <View style={{ height: hairline, backgroundColor: c.border, marginHorizontal: 20 }} />
      )}
      renderItem={({ item }) => {
        const lowNow = isLow(item);
        return (
          <View className="min-h-[68px] flex-row items-center gap-item px-margin">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${amount(item.stock, item.unit)} on hand${lowNow ? ", running low" : ""}`}
              onPress={() => router.push(`/ingredient/${item.id}`)}
              className="min-h-[68px] flex-1 flex-row items-center gap-item active:opacity-60"
            >
              <View className="flex-1">
                <Text className="text-[17px] font-semibold text-foreground">{item.name}</Text>
                {lowNow ? (
                  <View className="flex-row items-center gap-inline">
                    <SymbolView
                      {...symbolProps("exclamationmark.triangle.fill")}
                      size={14}
                      tintColor={lowColor[scheme]}
                    />
                    <Text className="text-[13px] font-semibold" style={{ color: lowColor[scheme] }}>
                      Low, reorder at {amount(item.lowAt, item.unit)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                className="font-figure text-[17px] text-foreground"
                style={{
                  fontVariant: ["tabular-nums"],
                  ...(lowNow ? { color: lowColor[scheme] } : null),
                }}
              >
                {amount(item.stock, item.unit)}
              </Text>
            </Pressable>
            <Button
              variant="tinted"
              onPress={() => addPack(item)}
              accessibilityLabel={`Add one pack of ${item.name}`}
            >
              + 1 pack
            </Button>
          </View>
        );
      }}
    />
  );
}
