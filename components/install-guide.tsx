/**
 * 「ホーム画面に追加」の案内（Web をスマホで開いていて、まだ追加していないときだけ）。
 * Android はその場で追加の確認を出せる。iPhone は共有ボタンからしか追加できないので、手順を見せる。
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";

import { useColors } from "@/hooks/use-colors";

type InstallEvent = Event & { prompt: () => Promise<unknown> };
const HIDE_KEY = "putting_analyzer_install_hidden";

// このイベントは画面を開いてすぐ1回だけ届くので、部品の表示を待たずに受け取っておく
let installEvent: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installEvent = e as InstallEvent;
    listeners.forEach((l) => l());
  });
}

function phone(): "ios" | "android" | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  if (standalone) return null;
  const ua = navigator.userAgent;
  // iPad は Mac と名乗るので、指の数で見分ける
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : null;
}

const STEPS = {
  ios: ["Safari の共有ボタン（四角から上向きの矢印）を押す。見当たらなければ「…」の中にあります", "「ホーム画面に追加」を選ぶ", "右上の「追加」を押す", "ホーム画面のアイコンから開いて、もう一度ログインする"],
  android: ["Chrome の右上の「⋮」を押す", "「ホーム画面に追加」か「アプリをインストール」を選ぶ", "ホーム画面のアイコンから開く"],
};

/** dismissible = 「閉じる」で以後出さない（ホーム用）。設定ではいつでも見られる */
export function InstallGuide({ dismissible }: { dismissible?: boolean }) {
  const colors = useColors();
  const [os, setOs] = useState<"ios" | "android" | null>(null);
  const [hidden, setHidden] = useState(true);
  const [open, setOpen] = useState(false);
  const [, redraw] = useState(0);

  useEffect(() => {
    setOs(phone());
    if (dismissible) void AsyncStorage.getItem(HIDE_KEY).then((v) => setHidden(v === "1"));
    else setHidden(false);
    const l = () => redraw((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, [dismissible]);

  if (!os || hidden) return null;

  const add = async () => {
    if (!installEvent) return setOpen(!open);
    await installEvent.prompt();
    installEvent = null;
    setOs(phone());
  };

  return (
    <View style={{ borderTopWidth: 1, borderBottomWidth: dismissible ? 1 : 0, borderColor: colors.border, paddingTop: 16, marginBottom: dismissible ? 28 : 0 }}>
      <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }}>ホーム画面に追加して使う</Text>
      <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 24, marginTop: 4 }}>アイコンから全画面で開けます。電波の弱いコースでも記録できます。</Text>
      {open &&
        STEPS[os].map((s, i) => (
          <View key={s} style={{ flexDirection: "row", gap: 12, marginTop: 10 }}>
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600", width: 14 }}>{i + 1}</Text>
            <Text style={{ flex: 1, color: colors.foreground, fontSize: 16, lineHeight: 25 }}>{s}</Text>
          </View>
        ))}
      <View style={{ flexDirection: "row", gap: 24, marginTop: 4 }}>
        <TextLink label={installEvent ? "追加する" : open ? "手順を閉じる" : "追加のしかたを見る"} color={colors.primary} onPress={() => void add()} />
        {dismissible && (
          <TextLink
            label="今後は出さない"
            color={colors.muted}
            onPress={() => {
              setHidden(true);
              void AsyncStorage.setItem(HIDE_KEY, "1");
            }}
          />
        )}
      </View>
    </View>
  );
}

function TextLink({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color, fontSize: 15, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
