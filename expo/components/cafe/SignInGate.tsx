import { Image } from "expo-image";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { readable } from "@/lib/layout";
import { LovableAuthError, signIn, useLovableSession } from "@/lib/lovable-auth-phone";
import { useCafe } from "@/lib/store";
import { radius } from "@/lib/theme";

function messageFor(error: unknown): string {
  if (!(error instanceof LovableAuthError)) return "Something went wrong. Try again.";
  switch (error.code) {
    case "web_preview":
      return "Your browser blocked the sign-in window. Allow pop-ups, then try again.";
    case "native_module_missing":
      return "This version of the app is older than sign-in. Install the latest version, then try again.";
    case "not_configured":
      return "Sign-in is not set up in this version of the app.";
    case "network":
      return "Could not reach the sign-in service. Check your connection, then try again.";
    default:
      return "Sign-in did not complete. Try again.";
  }
}

/** Covers the app until staff sign in, or choose to look around with examples kept on this phone. */
export function SignInGate() {
  const { mode, tryExamples, loading, failed, reload } = useCafe();
  const session = useLovableSession();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  if (mode === "trying" || (mode === "shared" && !loading && !failed)) return null;

  const shownError = error ?? (session.status === "signedOut" ? session.error : null);

  return (
    <View
      style={[
        StyleSheet.absoluteFill,
        { paddingTop: insets.top, paddingBottom: insets.bottom + 16 },
      ]}
      className="bg-background"
    >
      <View style={readable} className="flex-1 justify-between px-margin">
        <View className="flex-1 items-center justify-center gap-inset">
          <Image
            source={require("../../assets/icon.png")}
            style={{ width: 96, height: 96, borderRadius: radius.card }}
            accessibilityLabel=""
          />
          <Text
            className="text-center font-display text-primary"
            style={{ fontSize: 44, lineHeight: 52, letterSpacing: -1 }}
          >
            Roxpresso
          </Text>
          {mode === "loading" || loading ? <ActivityIndicator /> : null}
          {failed ? (
            <Text className="text-center text-[17px] text-foreground">
              Couldn't open your cafe. Check your connection.
            </Text>
          ) : null}
          {mode === "signedOut" ? (
            <Text className="text-center text-[17px] text-muted-foreground">
              Till, orders, menu, stock and costs for your team.
            </Text>
          ) : null}
        </View>
        {failed ? (
          <Button onPress={reload} className="min-h-[56px] rounded-card">
            Try again
          </Button>
        ) : mode === "signedOut" ? (
          <View className="gap-stack">
            {shownError ? (
              <Text className="text-center text-[15px] text-destructive">
                {messageFor(shownError)}
              </Text>
            ) : null}
            <Button
              disabled={busy}
              className="min-h-[56px] rounded-card"
              onPress={() => {
                // Called straight from the tap, so the browser allows the sign-in window.
                setBusy(true);
                setError(null);
                signIn()
                  .catch(setError)
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? "Signing in…" : "Sign in"}
            </Button>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={tryExamples}
              className="min-h-[48px] items-center justify-center active:opacity-60"
            >
              <Text className="text-[17px] text-primary">Look around with examples</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}
