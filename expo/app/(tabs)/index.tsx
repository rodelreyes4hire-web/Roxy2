import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";

import {
  ItemPhoto,
  ScreenTitle,
  useBottomClearance,
  usePinnedBottom,
  useTopInset,
} from "@/components/cafe/parts";
import { Account } from "@/components/cafe/Account";
import { EmptyState } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { useToast, useToastClearance } from "@/components/ui/Toast";
import {
  type Category,
  categories,
  daySales,
  linesCount,
  linesTotal,
  type MenuItem,
  money,
  salesTotal,
  servingsLeft,
  ticketLines,
} from "@/lib/cafe";
import { impact, tick } from "@/lib/haptics";
import { READABLE_WIDTH } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { lowColor, radius, space, useAppColorScheme, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const BAR = 60;

export default function Till() {
  const { state, addToTicket, clearExamples } = useCafe();
  const [confirming, setConfirming] = useState(false);
  const toast = useToast();
  const c = useThemeColors();
  const scheme = useAppColorScheme();
  const top = useTopInset();
  const clearance = useBottomClearance();
  const pinned = usePinnedBottom();
  const { width } = useWindowDimensions();
  const [cat, setCat] = useState<"All" | Category>("All");

  const column = Math.min(width, READABLE_WIDTH);
  const columns = column >= 560 ? 3 : 2;
  const tile = (column - space.margin * 2 - space.item * (columns - 1)) / columns;

  const lines = ticketLines(state.ticket, state.items);
  const count = linesCount(lines);
  const total = linesTotal(lines);
  const today = salesTotal(daySales(state.sales, Date.now()));
  const shown = state.items.filter((i) => cat === "All" || i.category === cat);
  const used = categories.filter((k) => state.items.some((i) => i.category === k));
  useToastClearance(count > 0 ? BAR + space.item : 0);

  function startFresh() {
    setConfirming(false);
    clearExamples();
    toast.show({ message: "Examples cleared", symbol: "checkmark" });
  }

  function renderTile({ item }: { item: MenuItem }) {
    const inTicket = state.ticket[item.id] ?? 0;
    const left = servingsLeft(item, state.ingredients) - inTicket;
    const stockNote = left <= 0 ? "Stock says none left" : left <= 5 ? `${left} left` : undefined;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${item.name}, ${money(item.price, state.currency)}${inTicket ? `, ${inTicket} on the order` : ""}`}
        onPress={() => {
          tick();
          addToTicket(item.id);
        }}
        style={{ width: tile }}
        className="gap-stack active:opacity-70"
      >
        <View>
          <ItemPhoto item={item} radius={radius.card} />
          {inTicket > 0 ? (
            <View
              className="absolute right-stack top-stack min-w-[32px] items-center justify-center rounded-full bg-primary px-stack"
              style={{ height: 32 }}
            >
              <Text className="font-display text-[17px] text-primary-foreground">{inTicket}</Text>
            </View>
          ) : null}
        </View>
        <View>
          <Text className="text-[17px] font-semibold text-foreground">{item.name}</Text>
          <View className="flex-row items-baseline justify-between gap-stack">
            <Text
              className="font-figure text-[15px] text-muted-foreground"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {money(item.price, state.currency)}
            </Text>
            {stockNote ? (
              <Text className="text-[13px] font-semibold" style={{ color: lowColor[scheme] }}>
                {stockNote}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        key={columns}
        data={shown}
        keyExtractor={(i) => i.id}
        numColumns={columns}
        renderItem={renderTile}
        contentInsetAdjustmentBehavior="automatic"
        columnWrapperStyle={{ gap: space.item, paddingHorizontal: space.margin }}
        contentContainerStyle={{
          paddingTop: top,
          paddingBottom: clearance + (count > 0 ? BAR + space.inset : 0),
          gap: space.margin,
          width: "100%",
          maxWidth: READABLE_WIDTH,
          alignSelf: "center",
        }}
        ListHeaderComponent={
          <View>
            <ScreenTitle
              trailing={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Today's sales, ${money(today, state.currency)}`}
                  onPress={() => router.push("/sales")}
                  className="min-h-[44px] items-end justify-end active:opacity-60"
                >
                  <Text className="text-[13px] text-muted-foreground">Today</Text>
                  <Text
                    className="font-figure text-[22px] text-primary"
                    style={{ lineHeight: 28, fontVariant: ["tabular-nums"] }}
                  >
                    {money(today, state.currency)}
                  </Text>
                </Pressable>
              }
            >
              Till
            </ScreenTitle>
            {used.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: space.margin, gap: space.stack }}
              >
                {(["All", ...used] as const).map((k) => (
                  <Pressable
                    key={k}
                    accessibilityRole="button"
                    accessibilityState={{ selected: cat === k }}
                    onPress={() => {
                      tick();
                      setCat(k);
                    }}
                    className={cn(
                      "min-h-[44px] items-center justify-center rounded-full px-inset",
                      cat === k ? "bg-foreground" : "bg-secondary active:opacity-70",
                    )}
                  >
                    <Text
                      className={cn(
                        "text-[15px] font-semibold",
                        cat === k ? "text-background" : "text-foreground",
                      )}
                    >
                      {k}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View className="pt-pause">
            <EmptyState
              title="No menu yet"
              systemImage="cup.and.saucer"
              description="What you sell shows up here, ready to ring up."
              action={{ label: "Add your first item", onPress: () => router.push("/item/new") }}
            />
          </View>
        }
        ListFooterComponent={
          <View className="gap-stack pt-item">
            {state.examples ? (
              confirming ? (
                <View className="gap-stack px-margin">
                  <Text className="text-[15px] text-foreground">
                    Remove the example menu, stock and sales? This can't be undone.
                  </Text>
                  <View className="flex-row gap-item">
                    <Button
                      variant="tinted"
                      className="flex-1"
                      onPress={() => setConfirming(false)}
                    >
                      Keep them
                    </Button>
                    <Pressable
                      accessibilityRole="button"
                      onPress={startFresh}
                      className="min-h-[44px] flex-1 items-center justify-center rounded-control bg-destructive active:opacity-80"
                    >
                      <Text className="text-[17px] font-semibold text-destructive-foreground">
                        Remove
                      </Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View className="flex-row items-center justify-between gap-item px-margin">
                  <Text className="flex-1 text-[13px] text-muted-foreground">
                    Example menu, stock and sales
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setConfirming(true)}
                    className="min-h-[44px] items-center justify-center px-stack active:opacity-60"
                  >
                    <Text className="text-[15px] font-semibold text-primary">Start fresh</Text>
                  </Pressable>
                </View>
              )
            ) : null}
            <Account />
          </View>
        }
      />
      {count > 0 ? (
        <View
          pointerEvents="box-none"
          style={{ position: "absolute", left: 0, right: 0, bottom: pinned, alignItems: "center" }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Charge ${money(total, state.currency)} for ${count} ${count === 1 ? "item" : "items"}`}
            onPress={() => {
              impact();
              router.push("/ticket");
            }}
            style={{
              minHeight: BAR,
              width: column - space.margin * 2,
              borderRadius: radius.card,
              shadowColor: c.foreground,
              shadowOpacity: scheme === "dark" ? 0 : 0.22,
              shadowRadius: 14,
              shadowOffset: { width: 0, height: 6 },
              elevation: 6,
            }}
            className="flex-row items-center justify-between bg-primary px-margin active:opacity-90"
          >
            <Text className="text-[17px] font-semibold text-primary-foreground">
              {count} {count === 1 ? "item" : "items"}
            </Text>
            <Text
              className="font-display text-[22px] text-primary-foreground"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              Charge {money(total, state.currency)}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
