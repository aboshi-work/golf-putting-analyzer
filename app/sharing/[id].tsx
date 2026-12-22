/** 見せる範囲の変更と、取り消し */
import { useCallback, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { ScopeRows, SharingPage, TextButton } from "@/components/sharing/parts";
import { ConfirmBox } from "@/components/ui/confirm-box";
import { ErrorBanner } from "@/components/ui/error-banner";
import { useColors } from "@/hooks/use-colors";
import { listShares, revokeShare, updateShare, type ShareOut, type ShareScope } from "@/lib/sharing";

export default function EditShareScreen() {
  const colors = useColors();
  const router = useRouter();
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [share, setShare] = useState<ShareOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/sharing" as never));
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  useFocusEffect(
    useCallback(() => {
      listShares()
        .then((l) => {
          const s = l.find((x) => x.id === id);
          if (s) setShare(s);
          else setError("見つからないか、取り消されています");
        })
        .catch(fail);
    }, [id]),
  );

  const change = async (patch: Partial<ShareScope>) => {
    const before = share!;
    setShare({ ...before, ...patch });
    setError(null);
    try {
      await updateShare(id, patch);
    } catch (e) {
      setShare(before); // 保存できていないのに、隠したように見せない
      fail(e);
    }
  };
  const revoke = async () => {
    try {
      await revokeShare(id);
      back();
    } catch (e) {
      setConfirm(false);
      fail(e);
    }
  };

  return (
    <SharingPage title={share?.label ?? "見せる相手"} onBack={back}>
      {error && <ErrorBanner message={error} style={{ marginTop: 16 }} />}
      {!share && !error && <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />}
      {share && (
        <>
          <View style={{ marginTop: 20 }}>
            <ScopeRows showCourse={share.showCourse} showFeel={share.showFeel} onChange={(p) => void change(p)} />
          </View>
          <View style={{ marginTop: 32 }}>
            {confirm ? (
              <ConfirmBox message={`${share.label}に見せるのをやめますか？`} detail="相手は次に開いたときから見られなくなります" confirmLabel="見せるのをやめる" cancelLabel="キャンセル" onConfirm={() => void revoke()} onCancel={() => setConfirm(false)} />
            ) : (
              <TextButton danger label="見せるのをやめる" onPress={() => setConfirm(true)} />
            )}
          </View>
        </>
      )}
    </SharingPage>
  );
}
