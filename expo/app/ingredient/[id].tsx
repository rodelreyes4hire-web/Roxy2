import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Field, FigureRow } from "@/components/cafe/parts";
import { SegmentedControl } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { type Ingredient, money, newId, parseNumber, type Unit, unitCost } from "@/lib/cafe";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { radius } from "@/lib/theme";

const units: { label: string; value: Unit }[] = [
  { label: "Grams", value: "g" },
  { label: "Millilitres", value: "ml" },
  { label: "Pieces", value: "pc" },
];

export default function IngredientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, saveIngredient, removeIngredient, restore } = useCafe();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const existing = state.ingredients.find((i) => i.id === id);

  const [name, setName] = useState(existing?.name ?? "");
  const [unit, setUnit] = useState<Unit>(existing?.unit ?? "g");
  const [packSize, setPackSize] = useState(existing ? String(existing.packSize) : "");
  const [packCost, setPackCost] = useState(existing ? String(existing.packCost) : "");
  const [stock, setStock] = useState(existing ? String(existing.stock) : "");
  const [lowAt, setLowAt] = useState(existing ? String(existing.lowAt) : "");
  const [nameMissing, setNameMissing] = useState(false);

  const draft: Ingredient = {
    id: existing?.id ?? "new",
    name: name.trim(),
    unit,
    packSize: parseNumber(packSize),
    packCost: parseNumber(packCost),
    stock: parseNumber(stock),
    lowAt: parseNumber(lowAt),
  };
  const usedIn = existing
    ? state.items.filter((i) => i.recipe.some((r) => r.ingredientId === existing.id))
    : [];

  function save() {
    if (!draft.name) {
      setNameMissing(true);
      return;
    }
    saveIngredient({ ...draft, id: existing?.id ?? newId("ing") });
    router.back();
    toast.show({ message: `${draft.name} saved`, symbol: "checkmark" });
  }

  function remove() {
    if (!existing) return;
    const before = state;
    removeIngredient(existing.id);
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
        <Field
          label="Name"
          value={name}
          onChangeText={(t) => {
            setName(t);
            setNameMissing(false);
          }}
          placeholder="Fresh milk"
          autoFocus={!existing}
        />
        {nameMissing ? (
          <Text className="text-[13px] text-destructive">
            Give the ingredient a name so recipes can use it.
          </Text>
        ) : null}
        <View className="gap-inline">
          <Text className="text-[13px] text-muted-foreground">Measured in</Text>
          <SegmentedControl options={units} value={unit} onChange={setUnit} />
        </View>
        <View className="flex-row gap-item">
          <Field
            className="flex-1"
            label="One pack holds"
            value={packSize}
            onChangeText={setPackSize}
            placeholder="1000"
            keyboardType="decimal-pad"
            suffix={unit}
          />
          <Field
            className="flex-1"
            label={`One pack costs (${state.currency})`}
            value={packCost}
            onChangeText={setPackCost}
            placeholder="98"
            keyboardType="decimal-pad"
          />
        </View>
        <View className="flex-row gap-item">
          <Field
            className="flex-1"
            label="On hand now"
            value={stock}
            onChangeText={setStock}
            placeholder="0"
            keyboardType="decimal-pad"
            suffix={unit}
          />
          <Field
            className="flex-1"
            label="Warn me at"
            value={lowAt}
            onChangeText={setLowAt}
            placeholder="0"
            keyboardType="decimal-pad"
            suffix={unit}
          />
        </View>
        <View style={{ borderRadius: radius.card }} className="bg-card p-inset">
          <FigureRow
            strong
            label={`Cost per ${unit}`}
            value={draft.packSize > 0 ? money(unitCost(draft), state.currency) : "Fill in the pack"}
          />
          {usedIn.length > 0 ? (
            <Text className="pt-stack text-[15px] text-muted-foreground">
              Used in {usedIn.map((i) => i.name).join(", ")}
            </Text>
          ) : null}
        </View>
        <View className="gap-stack pt-inset">
          <Button onPress={save} className="min-h-[52px]">
            {existing ? "Save" : "Add to stock"}
          </Button>
          {existing ? (
            <Pressable
              accessibilityRole="button"
              onPress={remove}
              className="min-h-[44px] items-center justify-center active:opacity-60"
            >
              <Text className="text-[17px] text-destructive">Remove from stock</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
