import { FlatList, Text, View } from "react-native";

import {
  ScreenTitle,
  SectionTitle,
  useBottomClearance,
  useTopInset,
} from "@/components/cafe/parts";
import { EmptyState, Toggle, useNow } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { daySales, money, type OrderStatus, type Sale } from "@/lib/cafe";
import { success } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { hairline, useThemeColors } from "@/lib/theme";

const order: Record<OrderStatus, number> = { new: 0, preparing: 1, ready: 2, done: 3 };
const action: Record<OrderStatus, string> = {
  new: "Accept",
  preparing: "Mark ready",
  ready: "Picked up",
  done: "",
};
const said: Record<OrderStatus, string> = {
  new: "New",
  preparing: "Being made",
  ready: "Ready for pickup",
  done: "Picked up",
};
const done: Record<OrderStatus, string> = {
  new: "",
  preparing: "Order accepted",
  ready: "Marked ready",
  done: "Marked picked up",
};

function initials(name: string): string {
  return name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function ago(at: number, now: number): string {
  const mins = Math.max(0, Math.round((now - at) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export default function Orders() {
  const { state, advanceOrder, set, restore } = useCafe();
  const toast = useToast();
  const c = useThemeColors();
  const now = useNow("minute").getTime();
  const top = useTopInset();
  const bottom = useBottomClearance();

  const online = daySales(state.sales, now).filter((s) => s.source === "online");
  const open = online
    .filter((s) => s.status !== "done")
    .sort((a, b) => order[a.status] - order[b.status] || a.at - b.at);
  const finished = online.filter((s) => s.status === "done").sort((a, b) => b.at - a.at);
  const rows: (Sale | "finished")[] = [
    ...open,
    ...(finished.length ? (["finished", ...finished] as const) : []),
  ];

  function advance(sale: Sale) {
    const before = state;
    success();
    advanceOrder(sale.id);
    const nextStatus: OrderStatus =
      sale.status === "new" ? "preparing" : sale.status === "preparing" ? "ready" : "done";
    toast.show({
      message: done[nextStatus],
      action: { label: "Undo", onPress: () => restore(before) },
    });
  }

  return (
    <FlatList
      className="flex-1 bg-background"
      data={rows}
      keyExtractor={(r) => (r === "finished" ? r : r.id)}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingTop: top, paddingBottom: bottom, ...readable }}
      ListHeaderComponent={
        <View>
          <ScreenTitle>Orders</ScreenTitle>
          <View className="px-margin pb-item">
            <Toggle
              label="Taking website orders"
              detail={state.shopOpen ? undefined : "Customers see that ordering is closed"}
              value={state.shopOpen}
              onChange={(shopOpen) => set({ shopOpen })}
            />
          </View>
          {open.length === 0 ? (
            <View className="py-group">
              <EmptyState
                title="No orders waiting"
                systemImage="bag"
                description="Orders placed on your website arrive here."
              />
            </View>
          ) : null}
        </View>
      }
      renderItem={({ item, index }) => {
        if (item === "finished") return <SectionTitle>Picked up today</SectionTitle>;
        const isOpen = item.status !== "done";
        const prev = rows[index - 1];
        return (
          <View className="px-margin">
            {index > 0 && prev !== "finished" ? (
              <View style={{ height: hairline, backgroundColor: c.border, marginLeft: 56 }} />
            ) : null}
            <View className="flex-row gap-item py-item">
              <View className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary">
                <Text className="text-[15px] font-semibold text-foreground">
                  {initials(item.customer ?? "Guest")}
                </Text>
              </View>
              <View className="flex-1 gap-inline">
                <View className="flex-row items-baseline justify-between gap-stack">
                  <Text className="flex-1 text-[17px] font-semibold text-foreground">
                    {item.customer ?? "Guest"}
                  </Text>
                  <Text
                    className="font-figure text-[17px] text-foreground"
                    style={{ fontVariant: ["tabular-nums"] }}
                  >
                    {money(item.total, state.currency)}
                  </Text>
                </View>
                <Text className="text-[15px] text-muted-foreground">
                  {item.lines.map((l) => `${l.qty} × ${l.name}`).join("\n")}
                </Text>
                {isOpen ? (
                  <View className="flex-row items-center justify-between gap-item pt-stack">
                    <Text
                      className={
                        item.status === "new"
                          ? "flex-1 text-[15px] font-semibold text-primary"
                          : "flex-1 text-[15px] text-muted-foreground"
                      }
                    >
                      {said[item.status]}, {ago(item.at, now)}
                    </Text>
                    <Button
                      variant={item.status === "new" ? "default" : "tinted"}
                      onPress={() => advance(item)}
                      className="min-w-[120px]"
                    >
                      {action[item.status]}
                    </Button>
                  </View>
                ) : (
                  <Text className="text-[13px] text-muted-foreground">
                    Order {item.number}, {ago(item.at, now)}
                  </Text>
                )}
              </View>
            </View>
          </View>
        );
      }}
    />
  );
}
