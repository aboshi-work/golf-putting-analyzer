import { Platform, Pressable, Text, View } from "react-native";
import { Tabs, Redirect, usePathname, useRouter } from "expo-router";
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useColors } from "@/hooks/use-colors";
import { DEEP_GREEN, ON_GREEN } from "@/components/green/golf-hero-shared";
import { setDemoMode } from "@/lib/demo-mode";
import { hapticLight } from "@/lib/haptics";
import { useIsDemo, useSession } from "@/lib/session-context";

const TABS = [
  { routeName: "index", label: "ホーム" },
  { routeName: "rounds", label: "履歴" },
  { routeName: null, label: "撮影" },
  { routeName: "analytics", label: "分析" },
  { routeName: "profile", label: "設定" },
];

export default function TabLayout() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const session = useSession();
  const isDemo = useIsDemo();
  const router = useRouter();
  const onHome = usePathname() === "/";

  if (session === undefined) return null;
  if (!session) return <Redirect href="/login" />;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* デモ中の帯。ホームでは上の写真とつながるように深緑にする */}
      {isDemo && (
        <Pressable
          onPress={() => void setDemoMode(false)}
          accessibilityRole="button"
          accessibilityLabel="デモを終了してスタート画面へ戻る"
          style={{ paddingTop: Platform.OS === "web" ? 0 : insets.top, minHeight: 36, alignItems: "center", justifyContent: "center", backgroundColor: onHome ? DEEP_GREEN : colors.surface }}
        >
          <Text style={{ color: onHome ? ON_GREEN : colors.muted, fontSize: 13 }}>デモを表示中　終了する</Text>
        </Pressable>
      )}

      <Tabs
        screenOptions={{ headerShown: false }}
        tabBar={(props) => <TabBar {...props} onScan={() => router.push("/scan-card" as never)} />}
      >
        <Tabs.Screen name="index" options={{ title: "ホーム" }} />
        <Tabs.Screen name="rounds" options={{ title: "履歴" }} />
        <Tabs.Screen name="analytics" options={{ title: "分析" }} />
        <Tabs.Screen name="profile" options={{ title: "設定" }} />
      </Tabs>
    </View>
  );
}

/** 画面の下の帯。中央の「撮影」だけは画面の切り替えではなく、撮影画面を開く */
function TabBar({ state, navigation, onScan }: BottomTabBarProps & { onScan: () => void }) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const activeName = state.routes[state.index]?.name;
  return (
    <View style={{ backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.border, alignItems: "center", paddingBottom: Platform.OS === "web" ? 8 : insets.bottom }}>
      <View style={{ width: "100%", maxWidth: 520, flexDirection: "row", paddingHorizontal: 8 }}>
        {TABS.map((t) => {
          const active = t.routeName !== null && activeName === t.routeName;
          return (
            <Pressable
              key={t.label}
              onPress={() => {
                if (active) return;
                hapticLight();
                if (t.routeName === null) onScan();
                else navigation.navigate(t.routeName);
              }}
              accessibilityRole={t.routeName === null ? "button" : "tab"}
              accessibilityLabel={t.routeName === null ? "カードを撮影して記録する" : t.label}
              accessibilityState={{ selected: active }}
              style={({ pressed }) => ({ flex: 1, minHeight: 54, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}
            >
              <Text style={{ color: t.routeName === null ? colors.primary : active ? colors.foreground : colors.muted, fontSize: 15, fontWeight: active || t.routeName === null ? "600" : "400" }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
