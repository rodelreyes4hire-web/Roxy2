import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { signIn, signOut, useLovableSession } from "@/lib/lovable-auth-phone";
import { useCafe } from "@/lib/store";

const ISSUER = (process.env.EXPO_PUBLIC_LOVABLE_AUTH_ISSUER ?? "").replace(/\/+$/, "");

function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-[44px] items-center justify-center px-stack active:opacity-60"
    >
      <Text className="text-[15px] font-semibold text-primary">{label}</Text>
    </Pressable>
  );
}

/** Who is using the app, with the ways out: sign out and the account page, or sign in when only looking around. */
export function Account() {
  const { mode, leaveExamples } = useCafe();
  const session = useLovableSession();
  const [accountURL, setAccountURL] = useState<string | null>(null);

  useEffect(() => {
    if (!ISSUER) return;
    fetch(`${ISSUER}/.well-known/openid-configuration`)
      .then((response) => response.json())
      .then((discovery) =>
        setAccountURL(
          typeof discovery.account_endpoint === "string" ? discovery.account_endpoint : null,
        ),
      )
      .catch(() => setAccountURL(null));
  }, []);

  if (mode === "trying") {
    return (
      <View className="flex-row items-center justify-between gap-item px-margin">
        <Text className="flex-1 text-[13px] text-muted-foreground">
          Examples on this phone only
        </Text>
        <LinkButton
          label="Sign in"
          onPress={() => {
            signIn()
              .then((user) => (user ? leaveExamples() : undefined))
              .catch(() => leaveExamples());
          }}
        />
      </View>
    );
  }
  if (session.status !== "signedIn") return null;
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-x-item px-margin">
      <Text className="min-w-[120px] flex-1 text-[13px] text-muted-foreground" numberOfLines={1}>
        {session.user.name ?? session.user.email ?? "Signed in"}
      </Text>
      <View className="flex-row">
        {accountURL ? (
          <LinkButton
            label="Account"
            onPress={() => void WebBrowser.openBrowserAsync(accountURL)}
          />
        ) : null}
        <LinkButton label="Sign out" onPress={() => void signOut()} />
      </View>
    </View>
  );
}
