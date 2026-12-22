/** 相手のデータを見ている間、自分のデータと取り違えないように上に出す帯 */
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DEEP_GREEN, ON_GREEN } from "@/components/green/golf-hero-shared";

export function SharedBand({ owner, action, onPress }: { owner: string; action: string; onPress: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ paddingTop: insets.top > 16 ? insets.top : 0, backgroundColor: DEEP_GREEN, alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: 760, paddingHorizontal: 24, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <Text numberOfLines={1} style={{ flex: 1, color: ON_GREEN, fontSize: 15 }}>{`${owner}のデータを見ています`}</Text>
        <Pressable onPress={onPress} accessibilityRole="button" style={{ minHeight: 48, minWidth: 44, justifyContent: "center", alignItems: "flex-end" }}>
          <Text style={{ color: ON_GREEN, fontSize: 15, fontWeight: "600" }}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}
