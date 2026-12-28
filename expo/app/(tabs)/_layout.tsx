import { NativeTabs } from "expo-router/native-tabs";

import { usePlatformTabsOptions } from "@/components/native";
import { useCafe } from "@/lib/store";
import { accentTint, tabs } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";

export default function TabsLayout() {
  const options = usePlatformTabsOptions();
  const c = useThemeColors();
  const waiting = useCafe().state.sales.filter(
    (s) => s.source === "online" && s.status === "new",
  ).length;
  return (
    <NativeTabs
      {...options}
      tintColor={c.primary}
      indicatorColor={accentTint}
      labelVisibilityMode="labeled"
    >
      {tabs.map((tab) => (
        <NativeTabs.Trigger key={tab.name} name={tab.name}>
          <NativeTabs.Trigger.Icon sf={tab.sf} md={tab.md} />
          <NativeTabs.Trigger.Label>{tab.title}</NativeTabs.Trigger.Label>
          {tab.name === "orders" && waiting > 0 ? (
            <NativeTabs.Trigger.Badge>{String(waiting)}</NativeTabs.Trigger.Badge>
          ) : null}
        </NativeTabs.Trigger>
      ))}
    </NativeTabs>
  );
}
