import { router } from "expo-router";
import { Pressable, SectionList, Text, View } from "react-native";

import {
  ScreenTitle,
  SectionTitle,
  useBottomClearance,
  useTopInset,
} from "@/components/cafe/parts";
import { EmptyState, SegmentedControl } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  amount,
  foodCostShare,
  type Ingredient,
  itemCost,
  type MenuItem,
  money,
  suggestedPrice,
  unitCost,
} from "@/lib/cafe";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { hairline, lowColor, useAppColorScheme, useThemeColors } from "@/lib/theme";

const targets = [
  { label: "25%", value: "0.25" },
  { label: "30%", value: "0.3" },
  { label: "35%", value: "0.35" },
];

type Row = { kind: "item"; item: MenuItem } | { kind: "ingredient"; ing: Ingredient };

export default function Costs() {
  const { state, set, saveItem, restore } = useCafe();
  const toast = useToast();
  const c = useThemeColors();
  const scheme = useAppColorScheme();
  const top = useTopInset();
  const bottom = useBottomClearance();
  const target = state.targetFoodCost;

  const items: Row[] = state.items
    .filter((i) => i.recipe.length > 0)
    .map((item) => ({ kind: "item" as const, item }))
    .sort(
      (a, b) =>
        foodCostShare(itemCost(b.item, state.ingredients), b.item.price) -
        foodCostShare(itemCost(a.item, state.ingredients), a.item.price),
    );
  const ingredients: Row[] = state.ingredients.map((ing) => ({ kind: "ingredient" as const, ing }));
  const sections = [
    { title: "What each item costs to make", data: items },
    { title: "Ingredient prices", data: ingredients },
  ].filter((s) => s.data.length > 0);

  function raise(item: MenuItem, price: number) {
    const before = state;
    saveItem({ ...item, price });
    toast.show({
      message: `${item.name} is now ${money(price, state.currency)}`,
      action: { label: "Undo", onPress: () => restore(before) },
    });
  }

  return (
    <SectionList
      className="flex-1 bg-background"
      sections={sections}
      keyExtractor={(r) => (r.kind === "item" ? r.item.id : r.ing.id)}
      stickySectionHeadersEnabled={false}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: top, paddingBottom: bottom, ...readable }}
      ListHeaderComponent={
        <View>
          <ScreenTitle>Costs</ScreenTitle>
          <View className="gap-stack px-margin">
            <Text className="text-[15px] text-muted-foreground">
              Ingredients should take no more than this share of the price
            </Text>
            <SegmentedControl
              options={targets}
              value={String(target)}
              onChange={(v) => set({ targetFoodCost: Number(v) })}
            />
          </View>
        </View>
      }
      ListEmptyComponent={
        <View className="pt-pause">
          <EmptyState
            title="Nothing to cost yet"
            systemImage="tag"
            description="Add ingredients in Stock and a recipe to each menu item."
          />
        </View>
      }
      renderSectionHeader={({ section }) => <SectionTitle>{section.title}</SectionTitle>}
      ItemSeparatorComponent={() => (
        <View style={{ height: hairline, backgroundColor: c.border, marginHorizontal: 20 }} />
      )}
      renderItem={({ item: row }) => {
        if (row.kind === "ingredient") {
          const { ing } = row;
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/ingredient/${ing.id}`)}
              className="min-h-[60px] flex-row items-center justify-between gap-item px-margin active:bg-secondary"
            >
              <View className="flex-1">
                <Text className="text-[17px] text-foreground">{ing.name}</Text>
                <Text className="text-[13px] text-muted-foreground">
                  {money(ing.packCost, state.currency)} for {amount(ing.packSize, ing.unit)}
                </Text>
              </View>
              <Text
                className="font-figure text-[17px] text-foreground"
                style={{ fontVariant: ["tabular-nums"] }}
              >
                {money(unitCost(ing), state.currency)} per {ing.unit}
              </Text>
            </Pressable>
          );
        }
        const { item } = row;
        const cost = itemCost(item, state.ingredients);
        const share = foodCostShare(cost, item.price);
        const over = share > target + 0.0001;
        const better = suggestedPrice(cost, target);
        const tone = over ? lowColor[scheme] : c.primary;
        return (
          <View className="gap-stack px-margin py-item">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name}: costs ${money(cost, state.currency)} to make, sells for ${money(item.price, state.currency)}, ${Math.round(share * 100)} percent`}
              onPress={() => router.push(`/item/${item.id}`)}
              className="gap-stack active:opacity-60"
            >
              <View className="flex-row items-baseline justify-between gap-item">
                <Text className="flex-1 text-[17px] font-semibold text-foreground">
                  {item.name}
                </Text>
                <Text
                  className="font-display text-[22px]"
                  style={{ color: tone, fontVariant: ["tabular-nums"] }}
                >
                  {Math.round(share * 100)}%
                </Text>
              </View>
              <View className="h-[8px] overflow-hidden rounded-full bg-secondary">
                <View
                  style={{ width: `${Math.min(100, share * 100)}%`, backgroundColor: tone }}
                  className="h-[8px] rounded-full"
                />
              </View>
              <Text className="text-[15px] text-muted-foreground">
                {money(cost, state.currency)} to make, sells for {money(item.price, state.currency)}
              </Text>
            </Pressable>
            {over ? (
              <View className="flex-row items-center justify-between gap-item">
                <Text className="flex-1 text-[15px] text-foreground">
                  {money(better, state.currency)} would bring it to {Math.round(target * 100)}%
                </Text>
                <Button variant="tinted" onPress={() => raise(item, better)}>
                  {`Set ${money(better, state.currency)}`}
                </Button>
              </View>
            ) : null}
          </View>
        );
      }}
    />
  );
}
