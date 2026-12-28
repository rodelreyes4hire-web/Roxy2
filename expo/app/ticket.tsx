import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Field, ItemPhoto } from "@/components/cafe/parts";
import { EmptyState, HeaderActions, SegmentedControl } from "@/components/native";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { linesCount, linesTotal, money, type Payment, phoneGroups, ticketLines } from "@/lib/cafe";
import { success, tick } from "@/lib/haptics";
import { readable } from "@/lib/layout";
import { useCafe } from "@/lib/store";
import { symbolProps } from "@/lib/symbols";
import { hairline, radius, useThemeColors } from "@/lib/theme";

const payments: { label: string; value: Payment }[] = [
  { label: "Cash", value: "Cash" },
  { label: "GCash", value: "GCash" },
  { label: "Card", value: "Card" },
];

function QtyButton({
  icon,
  label,
  onPress,
}: {
  icon: "plus" | "minus";
  label: string;
  onPress: () => void;
}) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-[44px] w-[44px] items-center justify-center rounded-full bg-secondary active:opacity-60"
    >
      <SymbolView {...symbolProps(icon)} size={20} tintColor={c.foreground} />
    </Pressable>
  );
}

export default function Ticket() {
  const { state, addToTicket, clearTicket, charge, restore, set } = useCafe();
  const toast = useToast();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const [payment, setPayment] = useState<Payment>("Cash");
  const [editing, setEditing] = useState(false);
  const [number, setNumber] = useState(state.gcashNumber ?? "");
  const [holder, setHolder] = useState(state.gcashName ?? "");
  const lines = ticketLines(state.ticket, state.items);
  const askGcash = payment === "GCash" && (editing || !state.gcashNumber);

  function saveGcash() {
    const digits = number.replace(/\D/g, "");
    if (digits.length < 10) return;
    set({ gcashNumber: digits, gcashName: holder.trim() || undefined });
    setEditing(false);
  }

  const total = linesTotal(lines);
  const count = linesCount(lines);

  const [busy, setBusy] = useState(false);
  const [payFailed, setPayFailed] = useState(false);

  async function pay() {
    if (busy) return;
    setBusy(true);
    setPayFailed(false);
    try {
      const sale = await charge(payment);
      if (!sale) return;
      success();
      router.replace(`/receipt/${sale.id}`);
    } catch {
      setPayFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    const before = state;
    clearTicket();
    router.back();
    toast.show({
      message: "Order cleared",
      action: { label: "Undo", onPress: () => restore(before) },
    });
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className="bg-background"
    >
      {lines.length > 0 ? (
        <HeaderActions
          actions={[{ icon: "trash", label: "Clear order", onPress: clear }]}
          tint={c.primary}
        />
      ) : null}
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={lines}
        keyExtractor={(l) => l.itemId}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingBottom: 24, ...readable }}
        ItemSeparatorComponent={() => (
          <View
            style={{
              height: hairline,
              backgroundColor: c.border,
              marginLeft: 20 + 56 + 12,
              marginRight: 20,
            }}
          />
        )}
        ListEmptyComponent={
          <View className="pt-pause">
            <EmptyState
              title="Nothing on this order"
              systemImage="cup.and.saucer"
              description="Tap items on the till to add them."
              action={{ label: "Back to the till", onPress: () => router.back() }}
            />
          </View>
        }
        renderItem={({ item: line }) => {
          const item = state.items.find((i) => i.id === line.itemId);
          return (
            <View className="min-h-[76px] flex-row items-center gap-item px-margin py-stack">
              <ItemPhoto item={item ?? { name: line.name }} size={56} radius={radius.control} />
              <View className="flex-1">
                <Text className="text-[17px] font-semibold text-foreground">{line.name}</Text>
                <Text
                  className="font-figure text-[15px] text-muted-foreground"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {money(line.price * line.qty, state.currency)}
                </Text>
              </View>
              <View className="flex-row items-center gap-stack">
                <QtyButton
                  icon="minus"
                  label={`One less ${line.name}`}
                  onPress={() => {
                    tick();
                    addToTicket(line.itemId, -1);
                  }}
                />
                <Text
                  className="min-w-[24px] text-center font-display text-[17px] text-foreground"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {line.qty}
                </Text>
                <QtyButton
                  icon="plus"
                  label={`One more ${line.name}`}
                  onPress={() => {
                    tick();
                    addToTicket(line.itemId, 1);
                  }}
                />
              </View>
            </View>
          );
        }}
      />
      {lines.length > 0 ? (
        <View
          style={{ paddingBottom: insets.bottom + 16, ...readable }}
          className="gap-inset px-margin pt-item"
        >
          <View className="gap-stack">
            <Text className="text-[13px] text-muted-foreground">Paid with</Text>
            <SegmentedControl options={payments} value={payment} onChange={setPayment} />
          </View>
          {payment === "GCash" ? (
            askGcash ? (
              <View className="gap-item">
                <Field
                  label="Your GCash number"
                  value={number}
                  onChangeText={setNumber}
                  placeholder="0917 123 4567"
                  keyboardType="phone-pad"
                  textContentType="telephoneNumber"
                />
                <Field
                  label="Name on the account"
                  value={holder}
                  onChangeText={setHolder}
                  placeholder="Shown to the customer"
                  autoCapitalize="words"
                />
                {number.length > 0 && number.replace(/\D/g, "").length < 10 ? (
                  <Text className="text-[13px] text-destructive">
                    A GCash number has 11 digits, like 0917 123 4567.
                  </Text>
                ) : null}
                <Button variant="tinted" onPress={saveGcash}>
                  Save GCash number
                </Button>
              </View>
            ) : (
              <View
                style={{ borderRadius: radius.card }}
                className="flex-row items-center gap-item bg-card p-inset"
              >
                <View className="flex-1">
                  <Text className="text-[13px] text-muted-foreground">
                    Customer sends {money(total, state.currency)} to
                  </Text>
                  <Text
                    selectable
                    className="font-display text-foreground"
                    style={{ fontSize: 28, lineHeight: 34, fontVariant: ["tabular-nums"] }}
                  >
                    {phoneGroups(state.gcashNumber ?? "")}
                  </Text>
                  {state.gcashName ? (
                    <Text className="text-[15px] text-muted-foreground">{state.gcashName}</Text>
                  ) : null}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Change GCash number"
                  onPress={() => setEditing(true)}
                  className="min-h-[44px] items-center justify-center px-stack active:opacity-60"
                >
                  <Text className="text-[15px] font-semibold text-primary">Change</Text>
                </Pressable>
              </View>
            )
          ) : null}
          {payFailed ? (
            <Text className="text-center text-[15px] text-destructive">
              The sale wasn't recorded. Check your connection and try again.
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            accessibilityLabel={`Charge ${money(total, state.currency)}, ${payment}`}
            onPress={pay}
            style={{ minHeight: 60, borderRadius: radius.card }}
            className="flex-row items-center justify-between bg-primary px-margin active:opacity-90"
          >
            <Text className="text-[17px] font-semibold text-primary-foreground">
              {count} {count === 1 ? "item" : "items"}
            </Text>
            <Text
              className="font-display text-[22px] text-primary-foreground"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {busy ? "Recording" : payment === "GCash" ? "Received" : "Charge"}{" "}
              {money(total, state.currency)}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
