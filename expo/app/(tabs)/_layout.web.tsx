import { Tabs } from "expo-router/js-tabs";
import { SymbolView } from "expo-symbols";

import { FloatingTabBar } from "@/components/floating-tab-bar";
import { useCafe } from "@/lib/store";
import { tabs } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";

export default function TabsLayout() {
  const c = useThemeColors();
  const waiting = useCafe().state.sales.filter(
    (s) => s.source === "online" && s.status === "new",
  ).length;
  return (
    <Tabs
      screenOptions={{ headerShown: false, tabBarActiveTintColor: c.primary }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarBadge: tab.name === "orders" && waiting > 0 ? waiting : undefined,
            tabBarIcon: ({ color, size }) => (
              <SymbolView name={{ web: tab.md }} tintColor={color} size={size} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
