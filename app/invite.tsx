/**
 * 招待リンクを開いた画面（ログイン前でも開ける）。
 * 合言葉は URL の # の後ろにある。ログインで画面が移っても続けられるよう、端末に一時的に置く。
 */
import { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { GolfHero } from "@/components/green/golf-hero";
import { DEEP_GREEN, ON_GREEN } from "@/components/green/golf-hero-shared";
import { StartTitle } from "@/components/green/start-title";
import { ErrorBanner } from "@/components/ui/error-banner";
import { setDemoMode } from "@/lib/demo-mode";
import { startGoogleLogin } from "@/lib/google-login";
import { clearPendingInvite, getPendingInvite, setPendingInvite } from "@/lib/pending-invite";
import { useIsDemo, useSession } from "@/lib/session-context";
import { acceptInvite, previewInvite, withSan } from "@/lib/sharing";

type State = { kind: "loading" } | { kind: "ready"; token: string; owner: string } | { kind: "error"; message: string };

function tokenFromUrl(): string | null {
  if (Platform.OS !== "web" || typeof window === "undefined") return null;
  return new URLSearchParams(window.location.hash.slice(1)).get("t");
}

export default function InviteScreen() {
  const router = useRouter();
  const session = useSession();
  const isDemo = useIsDemo();
  const { width, height } = useWindowDimensions();
  const w = width > 0 ? width : 390;
  const h = height > 0 ? height : 844;
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = session !== undefined;
  const loggedIn = Boolean(session) && !isDemo;

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    (async () => {
      const token = tokenFromUrl() ?? (await getPendingInvite());
      if (!token) return alive && setState({ kind: "error", message: "招待リンクが見つかりません。送られてきたリンクをもう一度開いてください" });
      await setPendingInvite(token);
      try {
        const { ownerName } = await previewInvite(token);
        if (alive) setState({ kind: "ready", token, owner: withSan(ownerName) });
      } catch (e) {
        // 前に受け取った本人が、同じリンクを開き直した場合はそのまま見せる
        const again = loggedIn ? await acceptInvite(token).catch(() => null) : null;
        if (!alive) return;
        if (again) {
          await clearPendingInvite();
          router.replace(`/shared/${again.id}` as never);
          return;
        }
        // 受け取り済みの本人が未ログインで開いた可能性があるので、合言葉はログイン前なら残す
        if (loggedIn) await clearPendingInvite();
        setState({ kind: "error", message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [ready, loggedIn, router]);

  const accept = async () => {
    if (state.kind !== "ready") return;
    setBusy(true);
    setError(null);
    try {
      const { id } = await acceptInvite(state.token);
      await clearPendingInvite();
      router.replace(`/shared/${id}` as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };
  const google = async () => {
    setBusy(true);
    if (isDemo) await setDemoMode(false);
    const err = await startGoogleLogin();
    if (err) {
      setError(err);
      setBusy(false);
    }
  };
  const mail = async () => {
    if (isDemo) await setDemoMode(false);
    router.push("/login?mail=1" as never);
  };
  const leave = async () => {
    await clearPendingInvite();
    router.replace("/" as never);
  };

  const title = state.kind === "ready" ? `${state.owner}から\n招待が届いています` : state.kind === "error" ? "招待を開けません" : "招待を確認しています";
  const subtitle = state.kind === "ready" ? "パッティングの分析とラウンドを見られます。" : state.kind === "error" ? state.message : "";
  const link = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 50, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: ON_GREEN, fontSize: 16 }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: DEEP_GREEN }}>
      <GolfHero variant="start" width={w} height={h} label="朝のグリーン。旗の立つカップへボールが転がる" />
      <StartTitle width={w} height={h} title={title} subtitle={subtitle} />
      <SafeAreaView style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }} edges={["top", "bottom"]}>
        <View style={{ width: "100%", maxWidth: 440, paddingHorizontal: 24, paddingBottom: 16, gap: 4 }}>
          {error && (
            <View style={{ backgroundColor: "#FFFFFF", borderRadius: 8, marginBottom: 10 }}>
              <ErrorBanner message={error} />
            </View>
          )}
          {state.kind === "loading" && <ActivityIndicator color={ON_GREEN} style={{ marginBottom: 40 }} />}
          {state.kind === "ready" && (
            <Pressable
              onPress={() => void (loggedIn ? accept() : google())}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => ({ height: 56, borderRadius: 6, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", opacity: busy || pressed ? 0.8 : 1 })}
            >
              <Text style={{ color: "#111613", fontSize: 17, fontWeight: "600" }}>{loggedIn ? "受け取って見る" : "Googleでログインして見る"}</Text>
            </Pressable>
          )}
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {state.kind !== "loading" && !loggedIn ? link("メールでログイン", () => void mail()) : <View />}
            {state.kind !== "loading" && link(state.kind === "ready" ? "今はしない" : "トップへ", () => void leave())}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}
