import { FlatList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FigureRow, SectionTitle } from "@/components/cafe/parts";
import { daySales, money, type Payment, salesTotal, startOfDay } from "@/lib/cafe";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { hairline, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

const DAYS = 14;
const letters = ["S", "M", "T", "W", "T", "F", "S"];

export default function Sales() {
  const { state } = useCafe();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const now = Date.now();
  const today = daySales(state.sales, now);
  const total = salesTotal(today);
  const days = Array.from({ length: DAYS }, (_, i) => {
    const day = startOfDay(now) - (DAYS - 1 - i) * 86400000;
    return { day, total: salesTotal(daySales(state.sales, day)) };
  });
  const peak = Math.max(1, ...days.map((d) => d.total));
  const by = (p: Payment) => salesTotal(today.filter((s) => s.payment === p));
  const online = salesTotal(today.filter((s) => s.source === "online"));

  return (
    <FlatList
      className="flex-1 bg-background"
      data={[...today].reverse()}
      keyExtractor={(s) => s.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingBottom: insets.bottom + 24, ...readable }}
      ListHeaderComponent={
        <View>
          <View className="px-margin pt-item">
            <Text className="text-[15px] text-muted-foreground">
              Today, {today.length} {today.length === 1 ? "order" : "orders"}
            </Text>
            <Text
              className="font-display text-foreground"
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                fontSize: 56,
                lineHeight: 66,
                letterSpacing: -1.5,
                fontVariant: ["tabular-nums"],
              }}
            >
              {money(total, state.currency)}
            </Text>
          </View>
          <View
            accessible
            accessibilityLabel={`Sales for the last ${DAYS} days. Best day ${money(peak, state.currency)}.`}
            className="flex-row items-end gap-inline px-margin pt-inset"
            style={{ height: 132 }}
          >
            {days.map((d, i) => (
              <View key={d.day} className="flex-1 items-center gap-inline">
                <View
                  style={{
                    height: Math.max(3, (d.total / peak) * 88),
                    borderRadius: 5,
                    width: "100%",
                  }}
                  className={cn(i === DAYS - 1 ? "bg-primary" : "bg-primary/25")}
                />
                <Text className="text-[13px] text-muted-foreground">
                  {letters[new Date(d.day).getDay()]}
                </Text>
              </View>
            ))}
          </View>
          <View className="px-margin pt-group">
            <FigureRow label="Cash" value={money(by("Cash"), state.currency)} />
            <FigureRow label="GCash" value={money(by("GCash"), state.currency)} />
            <FigureRow label="Card" value={money(by("Card"), state.currency)} />
            <FigureRow label="From the website" value={money(online, state.currency)} />
          </View>
          {today.length > 0 ? <SectionTitle>Today's orders</SectionTitle> : null}
        </View>
      }
      ListEmptyComponent={
        <Text className="px-margin pt-group text-[15px] text-muted-foreground">
          No sales yet today. They appear here as you charge orders on the till.
        </Text>
      }
      ItemSeparatorComponent={() => (
        <View style={{ height: hairline, backgroundColor: c.border, marginHorizontal: 20 }} />
      )}
      renderItem={({ item: s }) => (
        <View className="min-h-[60px] flex-row items-center gap-item px-margin py-stack">
          <View className="flex-1">
            <Text className="text-[17px] text-foreground">
              {s.lines.map((l) => `${l.qty} × ${l.name}`).join(", ")}
            </Text>
            <Text className="text-[13px] text-muted-foreground">
              {new Date(s.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })},{" "}
              {s.source === "online" ? `website, ${s.customer ?? "guest"}` : s.payment}
            </Text>
          </View>
          <Text
            className="font-figure text-[17px] text-foreground"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {money(s.total, state.currency)}
          </Text>
        </View>
      )}
    />
  );
}
