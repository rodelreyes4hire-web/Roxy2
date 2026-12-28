import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, Text, View } from "react-native";

import {
  AddButton,
  ItemPhoto,
  ScreenTitle,
  useBottomClearance,
  useTopInset,
} from "@/components/cafe/parts";
import { EmptyState } from "@/components/native";
import { categories, foodCostShare, itemCost, money } from "@/lib/cafe";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { hairline, lowColor, radius, useAppColorScheme, useThemeColors } from "@/lib/theme";

export default function Menu() {
  const { state } = useCafe();
  const c = useThemeColors();
  const scheme = useAppColorScheme();
  const top = useTopInset();
  const bottom = useBottomClearance();
  const items = [...state.items].sort(
    (a, b) => categories.indexOf(a.category) - categories.indexOf(b.category),
  );

  return (
    <FlatList
      className="flex-1 bg-background"
      data={items}
      keyExtractor={(i) => i.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: top, paddingBottom: bottom, ...readable }}
      ListHeaderComponent={
        <ScreenTitle
          trailing={<AddButton label="Add menu item" onPress={() => router.push("/item/new")} />}
        >
          Menu
        </ScreenTitle>
      }
      ListEmptyComponent={
        <View className="pt-pause">
          <EmptyState
            title="No menu yet"
            systemImage="cup.and.saucer"
            description="Add what you sell, with its price and recipe."
            action={{ label: "Add an item", onPress: () => router.push("/item/new") }}
          />
        </View>
      }
      ItemSeparatorComponent={() => (
        <View
          style={{
            height: hairline,
            backgroundColor: c.border,
            marginLeft: 20 + 64 + 12,
            marginRight: 20,
          }}
        />
      )}
      renderItem={({ item }) => {
        const share = foodCostShare(itemCost(item, state.ingredients), item.price);
        const over = share > state.targetFoodCost;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.name}, ${money(item.price, state.currency)}`}
            onPress={() => router.push(`/item/${item.id}`)}
            className="min-h-[80px] flex-row items-center gap-item px-margin py-stack active:bg-secondary"
          >
            <ItemPhoto item={item} size={64} radius={radius.control} />
            <View className="flex-1">
              <Text className="text-[17px] font-semibold text-foreground">{item.name}</Text>
              <Text className="text-[15px] text-muted-foreground">
                {item.online ? item.category : `${item.category}, not on website`}
              </Text>
            </View>
            <View className="items-end">
              <Text
                className="font-figure text-[17px] text-foreground"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {money(item.price, state.currency)}
              </Text>
              {item.recipe.length > 0 ? (
                <Text
                  className="text-[13px] text-muted-foreground"
                  style={over ? { color: lowColor[scheme], fontWeight: "600" } : undefined}
                >
                  {Math.round(share * 100)}% cost
                </Text>
              ) : null}
            </View>
            <SymbolView {...symbolProps("chevron.right")} size={16} tintColor={c.mutedForeground} />
          </Pressable>
        );
      }}
    />
  );
}
