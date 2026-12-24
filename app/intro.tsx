/** アプリの紹介動画。ログインしなくても見られる（ログイン画面の「紹介動画」から） */
import { useState } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { DEEP_GREEN, ON_GREEN } from "@/components/green/golf-hero-shared";
import { TutorialVideo } from "@/components/tutorial/tutorial-video";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { setDemoMode } from "@/lib/demo-mode";
import { useSession } from "@/lib/session-context";

export default function IntroScreen() {
  const router = useRouter();
  const session = useSession();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [failed, setFailed] = useState(false);
  // 上の「閉じる」と下のボタンを引いた残りに、縦長の動画を収める
  const videoH = Math.round(Math.min(((width - 32) * 16) / 9, height - insets.top - insets.bottom - 140));
  const close = () => (router.canGoBack() ? router.back() : router.replace("/" as never));

  return (
    <View style={{ flex: 1, backgroundColor: DEEP_GREEN }}>
      <SafeAreaView style={{ flex: 1, alignItems: "center" }} edges={["top", "bottom"]}>
        <View style={{ width: "100%", maxWidth: 560, flexDirection: "row", paddingHorizontal: 8, paddingTop: 4 }}>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="戻る" style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}>
            <IconSymbol name="arrow.left" size={24} color={ON_GREEN} />
          </Pressable>
        </View>
        <View style={{ flex: 1, justifyContent: "center" }}>
          {failed ? (
            <Text style={{ color: ON_GREEN, fontSize: 17, lineHeight: 28, paddingHorizontal: 24 }}>動画を読み込めません。電波のある所で開いてください。</Text>
          ) : (
            <TutorialVideo id="intro" title="パッティング分析の紹介" width={Math.round((videoH * 9) / 16)} height={videoH} onEnd={() => undefined} onError={() => setFailed(true)} />
          )}
        </View>
        <View style={{ width: "100%", maxWidth: 440, flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12 }}>
          {session ? (
            <Choice label="ホームへ" onPress={() => router.replace("/" as never)} filled />
          ) : (
            <>
              <Choice label="デモを触ってみる" onPress={() => void setDemoMode(true).then(() => router.replace("/" as never))} />
              <Choice label="はじめる" onPress={close} filled />
            </>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}

function Choice({ label, onPress, filled }: { label: string; onPress: () => void; filled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: 6, borderWidth: 1, borderColor: filled ? "#FFFFFF" : ON_GREEN, backgroundColor: filled ? "#FFFFFF" : "transparent", alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={{ color: filled ? "#111613" : ON_GREEN, fontSize: 16, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
