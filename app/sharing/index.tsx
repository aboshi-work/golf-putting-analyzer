/** 見せる相手の一覧と、見せてもらっている人の一覧（設計: docs/SHARING.md） */
import { useCallback, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";

import { PrimaryButton, Row, SharingPage, TextButton } from "@/components/sharing/parts";
import { ConfirmBox } from "@/components/ui/confirm-box";
import { ErrorBanner } from "@/components/ui/error-banner";
import { useColors } from "@/hooks/use-colors";
import { listReceived, listShares, revokeShare, withSan, type ShareIn, type ShareOut } from "@/lib/sharing";

const md = (iso: string) => {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

function outNote(s: ShareOut): string {
  if (s.status === "expired") return "期限切れ。もう一度招待してください";
  if (s.status === "pending") return `招待中・あと${Math.max(1, Math.ceil((new Date(s.expiresAt).getTime() - Date.now()) / 86400000))}日で無効`;
  const hidden = [s.showCourse ? null : "コース名", s.showFeel ? null : "メンタルとタッチ"].filter(Boolean).join("・");
  const who = [s.acceptedAt ? `${md(s.acceptedAt)}から` : null, s.viewerName ? `登録名 ${s.viewerName}` : null].filter(Boolean).join("・");
  return `${who}\n${hidden ? `${hidden}は見せない` : "すべて見せる"}`;
}

export default function SharingScreen() {
  const colors = useColors();
  const router = useRouter();
  const [out, setOut] = useState<ShareOut[] | null>(null);
  const [received, setReceived] = useState<ShareIn[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, r] = await Promise.all([listShares(), listReceived()]);
      setOut(o);
      setReceived(r);
      setError(null);
    } catch (e) {
      setError(`読み込みに失敗しました（${e instanceof Error ? e.message : String(e)}）`);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const cancel = async (id: number) => {
    setCancelId(null);
    try {
      await revokeShare(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    await load();
  };

  return (
    <SharingPage title="見せる相手" onBack={() => (router.canGoBack() ? router.back() : router.replace("/profile" as never))}>
      <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 24, marginTop: 8, marginBottom: 20 }}>
        招待した人だけが、あなたの分析とラウンドを見られます。相手は見るだけで、書き換えはできません。
      </Text>
      {error && <ErrorBanner message={error} style={{ marginBottom: 16 }} />}
      {!out && !error && <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />}
      {out?.map((s, i) => (
        <View key={s.id}>
          <Row
            title={s.label}
            note={outNote(s)}
            last={i === out.length - 1}
            right={
              s.status === "active" ? (
                <TextButton label="変更" onPress={() => router.push(`/sharing/${s.id}` as never)} />
              ) : (
                <TextButton label={s.status === "expired" ? "消す" : "取り消す"} onPress={() => setCancelId(s.id)} />
              )
            }
          />
          {cancelId === s.id && (
            <ConfirmBox message={`${s.label}への招待を取り消しますか？`} detail="送ったリンクは使えなくなります" confirmLabel="取り消す" cancelLabel="やめる" onConfirm={() => void cancel(s.id)} onCancel={() => setCancelId(null)} style={{ marginVertical: 12 }} />
          )}
        </View>
      ))}
      {out && (
        <View style={{ marginTop: out.length ? 24 : 0 }}>
          <PrimaryButton label="招待する" onPress={() => router.push("/sharing/new" as never)} />
        </View>
      )}

      {received.length > 0 && (
        <View style={{ marginTop: 48 }}>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 19, fontWeight: "600", marginBottom: 14 }}>
            見せてもらっている人
          </Text>
          {received.map((s, i) => (
            <Row
              key={s.id}
              title={withSan(s.ownerName)}
              note={[s.handicap != null ? `HC ${s.handicap}` : null, s.latestDate ? `最新 ${md(s.latestDate)}` : "ラウンドはまだありません"].filter(Boolean).join("・")}
              last={i === received.length - 1}
              right={<TextButton label="見る" onPress={() => router.push(`/shared/${s.id}` as never)} />}
            />
          ))}
        </View>
      )}
    </SharingPage>
  );
}
