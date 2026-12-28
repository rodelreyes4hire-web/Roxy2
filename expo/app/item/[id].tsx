import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Field, FigureRow, ItemPhoto } from "@/components/cafe/parts";
import { MenuButton, SegmentedControl, Toggle } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  type Category,
  categories,
  foodCostShare,
  itemCost,
  type MenuItem,
  money,
  newId,
  parseNumber,
  suggestedPrice,
} from "@/lib/cafe";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { lowColor, radius, useAppColorScheme, useThemeColors } from "@/lib/theme";

type DraftLine = { ingredientId: string; text: string };

export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, saveItem, removeItem, restore } = useCafe();
  const toast = useToast();
  const c = useThemeColors();
  const scheme = useAppColorScheme();
  const insets = useSafeAreaInsets();
  const existing = state.items.find((i) => i.id === id);

  const [name, setName] = useState(existing?.name ?? "");
  const [price, setPrice] = useState(existing ? String(existing.price) : "");
  const [category, setCategory] = useState<Category>(existing?.category ?? "Coffee");
  const [online, setOnline] = useState(existing?.online ?? true);
  const [recipe, setRecipe] = useState<DraftLine[]>(
    existing?.recipe.map((r) => ({ ingredientId: r.ingredientId, text: String(r.qty) })) ?? [],
  );
  const [nameMissing, setNameMissing] = useState(false);

  const draft: MenuItem = {
    id: existing?.id ?? "new",
    name: name.trim(),
    category,
    price: parseNumber(price),
    image: existing?.image,
    online,
    recipe: recipe.map((r) => ({ ingredientId: r.ingredientId, qty: parseNumber(r.text) })),
  };
  const cost = itemCost(draft, state.ingredients);
  const share = foodCostShare(cost, draft.price);
  const over = draft.price > 0 && share > state.targetFoodCost + 0.0001;
  const unused = state.ingredients.filter((i) => !recipe.some((r) => r.ingredientId === i.id));

  function save() {
    if (!draft.name) {
      setNameMissing(true);
      return;
    }
    saveItem({ ...draft, id: existing?.id ?? newId("item") });
    router.back();
    toast.show({ message: `${draft.name} saved`, symbol: "checkmark" });
  }

  function remove() {
    if (!existing) return;
    const before = state;
    removeItem(existing.id);
    router.back();
    toast.show({
      message: `${existing.name} removed`,
      action: { label: "Undo", onPress: () => restore(before) },
    });
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="bg-background"
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          padding: 20,
          paddingBottom: insets.bottom + 32,
          gap: 16,
          ...readable,
        }}
      >
        {existing?.image ? (
          <View className="items-center">
            <ItemPhoto item={existing} size={132} radius={radius.card} />
          </View>
        ) : null}
        <Field
          label="Name"
          value={name}
          onChangeText={(t) => {
            setName(t);
            setNameMissing(false);
          }}
          placeholder="Spanish Latte"
          autoFocus={!existing}
          autoCapitalize="words"
        />
        {nameMissing ? (
          <Text className="text-[13px] text-destructive">
            Give the item a name so it can be rung up.
          </Text>
        ) : null}
        <Field
          label={`Price (${state.currency})`}
          value={price}
          onChangeText={setPrice}
          placeholder="150"
          keyboardType="decimal-pad"
        />
        <View className="gap-inline">
          <Text className="text-[13px] text-muted-foreground">Kind</Text>
          <SegmentedControl
            options={categories.map((k) => ({ label: k, value: k }))}
            value={category}
            onChange={setCategory}
          />
        </View>
        <Toggle label="Show on the website" value={online} onChange={setOnline} />

        <View className="gap-stack pt-inset">
          <Text accessibilityRole="header" className="font-figure text-[22px] text-foreground">
            Recipe for one
          </Text>
          {recipe.map((line) => {
            const ing = state.ingredients.find((i) => i.id === line.ingredientId);
            if (!ing) return null;
            return (
              <View key={line.ingredientId} className="flex-row items-center gap-stack">
                <Text className="flex-1 text-[17px] text-foreground">{ing.name}</Text>
                <Input
                  className="w-[84px] text-right text-[17px]"
                  value={line.text}
                  keyboardType="decimal-pad"
                  accessibilityLabel={`${ing.name} amount in ${ing.unit}`}
                  onChangeText={(text) =>
                    setRecipe((r) =>
                      r.map((x) => (x.ingredientId === line.ingredientId ? { ...x, text } : x)),
                    )
                  }
                />
                <Text className="w-[24px] text-[15px] text-muted-foreground">{ing.unit}</Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Take ${ing.name} out of the recipe`}
                  onPress={() =>
                    setRecipe((r) => r.filter((x) => x.ingredientId !== line.ingredientId))
                  }
                  className="h-[44px] w-[44px] items-center justify-center active:opacity-60"
                >
                  <SymbolView
                    {...symbolProps("xmark.circle.fill")}
                    size={22}
                    tintColor={c.mutedForeground}
                  />
                </Pressable>
              </View>
            );
          })}
          {state.ingredients.length === 0 ? (
            <Text className="text-[15px] text-muted-foreground">
              Add ingredients in Stock first, then build the recipe here.
            </Text>
          ) : unused.length > 0 ? (
            <View className="min-h-[44px] flex-row items-center">
              <MenuButton
                label="Add an ingredient"
                systemImage="plus"
                actions={unused.map((i) => ({
                  label: i.name,
                  onPress: () =>
                    setRecipe((r) => [
                      ...r,
                      { ingredientId: i.id, text: i.unit === "pc" ? "1" : "" },
                    ]),
                }))}
              />
            </View>
          ) : null}
        </View>

        {recipe.length > 0 ? (
          <View style={{ borderRadius: radius.card }} className="bg-card p-inset">
            <FigureRow label="Costs to make" value={money(cost, state.currency)} />
            <FigureRow
              label="Share of the price"
              value={draft.price > 0 ? `${Math.round(share * 100)}%` : "Set a price"}
              tone={over ? lowColor[scheme] : undefined}
            />
            <FigureRow strong label="You keep" value={money(draft.price - cost, state.currency)} />
            {over ? (
              <Text className="pt-stack text-[15px]" style={{ color: lowColor[scheme] }}>
                {money(suggestedPrice(cost, state.targetFoodCost), state.currency)} would bring
                ingredients to {Math.round(state.targetFoodCost * 100)}% of the price.
              </Text>
            ) : null}
          </View>
        ) : null}

        <View className="gap-stack pt-inset">
          <Button onPress={save} className="min-h-[52px]">
            {existing ? "Save" : "Add to menu"}
          </Button>
          {existing ? (
            <Pressable
              accessibilityRole="button"
              onPress={remove}
              className="min-h-[44px] items-center justify-center active:opacity-60"
            >
              <Text className="text-[17px] text-destructive">Remove from menu</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
