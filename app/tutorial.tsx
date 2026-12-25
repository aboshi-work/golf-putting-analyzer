/** 使い方の動画。題名を押すと、その場で再生する。動画を見られないときのために、同じ手順を文字でも出す */
import { useRef, useState } from "react";
import { Image, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";

import { ScreenContainer } from "@/components/screen-container";
import { TUTORIAL_POSTER } from "@/components/tutorial/tutorial-media";
import { TutorialVideo } from "@/components/tutorial/tutorial-video";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { SERIF_FONT } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { TUTORIALS } from "@/lib/tutorials";

export default function TutorialScreen() {
  const router = useRouter();
  const colors = useColors();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const contentW = Math.min(screenW, 720) - 32;
  // 操作のボタンまで1画面に入る高さ
  const videoH = Math.round(Math.min((contentW * 16) / 9, Math.max(360, screenH - 210)));
  const [open, setOpen] = useState<number | null>(null);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const scroller = useRef<ScrollView>(null);
  const item = open === null ? null : TUTORIALS[open];
  const next = open === null ? undefined : TUTORIALS[open + 1];

  const play = (i: number | null) => {
    setOpen(i);
    setEnded(false);
    setFailed(false);
    scroller.current?.scrollTo({ y: 0, animated: false });
  };

  return (
    <ScreenContainer edges={["top", "left", "right", "bottom"]}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 6 }}>
        <Pressable
          onPress={() => (item ? play(null) : router.canGoBack() ? router.back() : router.replace("/" as never))}
          accessibilityRole="button"
          accessibilityLabel={item ? "動画の一覧へ戻る" : "戻る"}
          style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
        >
          <IconSymbol name="arrow.left" size={24} color={colors.foreground} />
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={1} style={{ flex: 1, color: colors.foreground, fontFamily: SERIF_FONT, fontSize: 19, fontWeight: "600" }}>
          {item ? item.title : "使い方の動画"}
        </Text>
      </View>
      <ScrollView ref={scroller} contentContainerStyle={{ alignItems: "center", paddingBottom: 40 }}>
        <View style={{ width: contentW, paddingTop: 6 }}>
          {item ? (
            <>
              {failed ? (
                <View style={{ borderLeftWidth: 2, borderLeftColor: colors.warning, paddingLeft: 12, marginVertical: 12 }}>
                  <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 26 }}>動画を読み込めません。電波のある所で開いてください。手順は下で読めます。</Text>
                </View>
              ) : (
                <View style={{ alignItems: "center" }}>
                  <TutorialVideo id={item.id} title={item.title} width={Math.round((videoH * 9) / 16)} height={videoH} onEnd={() => setEnded(true)} onError={() => setFailed(true)} />
                </View>
              )}
              <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
                <BigButton label={item.tryLabel} onPress={() => router.push(item.to as never)} filled={!ended || !next} />
                {next && <BigButton label="次の動画" onPress={() => play(open! + 1)} filled={ended} />}
              </View>
              <View style={{ gap: 12, marginTop: 28 }}>
                {item.steps.map((s, i) => (
                  <View key={s} style={{ flexDirection: "row", gap: 12 }}>
                    <Text style={{ width: 16, color: colors.primary, fontSize: 16, lineHeight: 27, fontWeight: "600" }}>{i + 1}</Text>
                    <Text style={{ flex: 1, color: colors.foreground, fontSize: 16, lineHeight: 27 }}>{s}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <>
              <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 26, marginBottom: 10 }}>どれも30秒以内です。声はなく、字幕と効果音だけで分かります。</Text>
              {TUTORIALS.map((t, i) => (
                <Pressable
                  key={t.id}
                  onPress={() => play(i)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.title}　${t.seconds}秒の動画を再生`}
                  style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 14, borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 })}
                >
                  <View style={{ width: 90, height: 120, borderRadius: 6, overflow: "hidden", backgroundColor: colors.surface }}>
                    <Image source={TUTORIAL_POSTER[t.id]} style={{ width: 90, height: 120 }} resizeMode="cover" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "600", lineHeight: 28 }}>{t.title}</Text>
                    <Text style={{ color: colors.muted, fontSize: 15, marginTop: 4 }}>{`${t.seconds}秒`}</Text>
                    <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600", marginTop: 8 }}>再生する</Text>
                  </View>
                </Pressable>
              ))}
              <Pressable onPress={() => router.push("/guide" as never)} accessibilityRole="button" style={{ minHeight: 56, justifyContent: "center", borderTopWidth: 1, borderTopColor: colors.border }}>
                <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>分析の数字の見方を読む</Text>
              </Pressable>
            </>
          )}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

function BigButton({ label, onPress, filled }: { label: string; onPress: () => void; filled: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: 6, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center", backgroundColor: filled ? colors.primary : "transparent", opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={{ color: filled ? colors.onPrimary : colors.primary, fontSize: 16, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
