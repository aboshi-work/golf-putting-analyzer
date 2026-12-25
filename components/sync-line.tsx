/** 送信の状態の1行。何も無いときは出さない。受け取ってもらえない記録は、本人が選んで消せる */
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ConfirmBox } from "@/components/ui/confirm-box";
import { useColors } from "@/hooks/use-colors";
import { useSyncStatus } from "@/hooks/use-sync-status";
import { discardProblem, flush } from "@/lib/sync";

export function SyncLine() {
  const colors = useColors();
  const { unsent, sending, offline, problem } = useSyncStatus();
  const [confirm, setConfirm] = useState(false);
  if (!unsent && !offline && !problem) return null;

  const text = problem
    ? "サーバーに受け取ってもらえない記録があります。元のラウンドが、別の端末で消された可能性があります。"
    : unsent
      ? `${unsent}。このスマホには保存済みです。電波が戻ると自動で送ります。`
      : "サーバーにつながりません。つながるまで、このスマホに残っている記録だけを表示します。";

  return (
    <View accessibilityLiveRegion="polite" style={{ borderLeftWidth: 2, borderLeftColor: colors.warning, paddingLeft: 12, marginBottom: 20 }}>
      <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 24 }}>{text}</Text>
      {(unsent || problem) && !confirm && (
        <View style={{ flexDirection: "row", gap: 24 }}>
          <Link label={sending ? "送信中…" : "今すぐ送る"} color={colors.primary} disabled={sending} onPress={() => void flush()} />
          {problem && <Link label="この記録をスマホから消す" color={colors.error} onPress={() => setConfirm(true)} />}
        </View>
      )}
      {confirm && (
        <ConfirmBox
          message="送れなかった記録を消しますか？"
          detail="この操作は取り消せません"
          confirmLabel="消す"
          onConfirm={() => void discardProblem().then(() => setConfirm(false))}
          onCancel={() => setConfirm(false)}
          style={{ marginTop: 10 }}
        />
      )}
    </View>
  );
}

function Link({ label, color, disabled, onPress }: { label: string; color: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed || disabled ? 0.6 : 1 })}>
      <Text style={{ color, fontSize: 15, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
