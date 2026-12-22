/** 招待する。名前と見せる範囲を決めてリンクを作り、共有する */
import { useEffect, useState } from "react";
import { Platform, Share, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";

import { PrimaryButton, ScopeRows, SharingPage, TextButton } from "@/components/sharing/parts";
import { ErrorBanner } from "@/components/ui/error-banner";
import { useColors } from "@/hooks/use-colors";
import { useIsDemo } from "@/lib/session-context";
import { createShare } from "@/lib/sharing";
import { getUserProfile } from "@/lib/storage";

const canShare = () => Platform.OS !== "web" || (typeof navigator !== "undefined" && typeof navigator.share === "function");

export default function NewShareScreen() {
  const colors = useColors();
  const router = useRouter();
  const isDemo = useIsDemo();
  const [label, setLabel] = useState("");
  const [scope, setScope] = useState({ showCourse: true, showFeel: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [noName, setNoName] = useState(false);

  useEffect(() => {
    getUserProfile()
      .then((p) => setNoName(!p?.name?.trim()))
      .catch(() => undefined);
  }, []);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/sharing" as never));

  const create = async () => {
    setBusy(true);
    setError(null);
    try {
      setUrl((await createShare({ label: label.trim(), ...scope })).url);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    const message = `パッティングの分析を見てもらうための招待です（1人だけ・7日間使えます）\n${url}`;
    // 送り先を選ばずに閉じたときもエラーになるので、何もしない
    await Share.share({ message }).catch(() => undefined);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url!);
      setCopied(true);
    } catch {
      setError("コピーできませんでした。上のリンクを長押しして選んでください");
    }
  };

  if (url) {
    return (
      <SharingPage title="リンクができました" onBack={back}>
        <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 24, marginTop: 8 }}>
          {`${label.trim()}に送ってください。使えるのは1人だけ、7日間です。このリンクは今しか表示されません。`}
        </Text>
        <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 24, backgroundColor: colors.surface, borderRadius: 6, padding: 16, marginVertical: 20, ...(Platform.OS === "web" ? ({ wordBreak: "break-all" } as object) : null) }}>
          {url}
        </Text>
        {isDemo && <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 22, marginBottom: 16 }}>デモのため、このリンクは実際には使えません。</Text>}
        {error && <ErrorBanner message={error} style={{ marginBottom: 16 }} />}
        {canShare() ? <PrimaryButton label="LINEやメールで送る" onPress={() => void send()} /> : <PrimaryButton label={copied ? "コピーしました" : "リンクをコピーする"} onPress={() => void copy()} />}
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
          {canShare() && Platform.OS === "web" ? <TextButton label={copied ? "コピーしました" : "リンクをコピーする"} onPress={() => void copy()} /> : <View />}
          <TextButton label="完了" onPress={back} />
        </View>
      </SharingPage>
    );
  }

  return (
    <SharingPage title="招待する" onBack={back}>
      <Text style={{ color: colors.muted, fontSize: 14, marginTop: 20, marginBottom: 6 }}>相手の名前（自分用のメモ）</Text>
      <TextInput
        value={label}
        onChangeText={setLabel}
        maxLength={64}
        placeholder="例: 佐藤コーチ"
        placeholderTextColor={colors.muted}
        accessibilityLabel="相手の名前"
        style={{ minHeight: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 6, paddingHorizontal: 14, fontSize: 16, color: colors.foreground, backgroundColor: colors.background }}
      />
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 19, fontWeight: "600", marginTop: 32, marginBottom: 12 }}>
        見せるもの
      </Text>
      <ScopeRows {...scope} onChange={(p) => setScope((s) => ({ ...s, ...p }))} />
      {noName && (
        <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 22, marginTop: 12 }}>
          あなたの名前が未設定です。先に設定の「基本情報」で入れておくと、誰からの招待か相手に伝わります。
        </Text>
      )}
      {error && <ErrorBanner message={error} style={{ marginTop: 16 }} />}
      <View style={{ marginTop: 28 }}>
        <PrimaryButton label={busy ? "作っています" : "招待リンクを作る"} disabled={busy || !label.trim()} onPress={() => void create()} />
      </View>
    </SharingPage>
  );
}
