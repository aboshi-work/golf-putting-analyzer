/**
 * ラウンド詳細。結論（損得・パット数の内訳）→ グリーンでの振り返り → カードと同じ並びの表。
 * 未入力のラウンドでは「カードを撮影」「手入力」を大きく出す。
 */
import { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { ScreenContainer } from "@/components/screen-container";
import { ConfirmBox } from "@/components/ui/confirm-box";
import { ErrorBanner } from "@/components/ui/error-banner";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { RoundResult, RoundTitle, useRoundView } from "@/components/round/round-view";
import { SyncLine } from "@/components/sync-line";
import { useColors } from "@/hooks/use-colors";
import { useBaseline } from "@/hooks/use-baseline";
import { shadowSm } from "@/lib/card-shadow";
import { hapticSuccess } from "@/lib/haptics";
import { deleteRound, getRound, getUserProfile, resetRoundHoles } from "@/lib/storage";
import type { Round } from "@/lib/types";

export default function RoundDetailScreen() {
  const router = useRouter();
  const { id, hole } = useLocalSearchParams<{ id: string; hole?: string }>();
  const colors = useColors();
  const { width: screenW } = useWindowDimensions();
  const contentW = Math.min(screenW, 760) - 48;

  const [round, setRound] = useState<Round | null>(null);
  const [handicap, setHandicap] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"delete" | "reset" | null>(null);
  const [baseline] = useBaseline(handicap);

  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let alive = true;
      setLoadError(null);
      Promise.all([getRound(id), getUserProfile().catch(() => null)])
        .then(([r, p]) => {
          if (!alive) return;
          if (r) setRound(r);
          else setLoadError("ラウンドが見つかりません");
          setHandicap(p?.handicap ?? null);
        })
        .catch((e) => alive && setLoadError(`読み込みに失敗しました（${e instanceof Error ? e.message : String(e)}）`));
      return () => {
        alive = false;
      };
    }, [id]),
  );

  const view = useRoundView(round, baseline);

  const onConfirm = async () => {
    if (!round || !confirm) return;
    if (confirm === "delete") {
      if (await deleteRound(round.id)) {
        hapticSuccess();
        router.back();
        return;
      }
      setConfirm(null);
      setActionError("削除できませんでした。電波のある所でもう一度お試しください。");
      return;
    }
    const reset = await resetRoundHoles(round.id);
    setConfirm(null);
    setActionError(reset ? null : "消去できませんでした。電波のある所でもう一度お試しください。");
    const r = await getRound(round.id);
    setRound(r);
  };

  if (loadError) {
    return (
      <ScreenContainer className="p-4">
        <Header onBack={() => router.back()} title="ラウンド" />
        <ErrorBanner message={loadError} />
      </ScreenContainer>
    );
  }
  if (!round || !view) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </ScreenContainer>
    );
  }

  const d = new Date(`${round.date}T00:00:00`);
  const empty = view.played === 0;

  return (
    <ScreenContainer>
      <ScrollView contentContainerStyle={{ alignItems: "center", paddingBottom: 40 }}>
        <View style={{ width: contentW, gap: 16 }}>
          <Header onBack={() => router.back()} title={`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`} />
          <SyncLine />
          <View>
            <RoundTitle round={round} />
            <View style={{ flexDirection: "row" }}>
              <Pressable
                onPress={() => router.push(`/new-round?edit=${round.id}` as never)}
                accessibilityRole="button"
                accessibilityLabel="天気・グリーン・パターなどのラウンド情報を編集"
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <Text style={{ color: colors.primary, fontSize: 14, fontWeight: "600" }}>情報を編集</Text>
              </Pressable>
            </View>
          </View>

          {empty ? (
            <View style={[{ backgroundColor: colors.surface, borderRadius: 6, padding: 20, borderWidth: 1, borderColor: colors.border, gap: 12 }, shadowSm]}>
              <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "600" }}>ホールの記録を入れましょう</Text>
              <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 22 }}>
                OUT カードと IN カードを開いて1枚ずつ撮影すると、18ホールをまとめて読み取ります。
              </Text>
              <BigButton icon="camera.fill" label="カードを撮影して読み取る" primary onPress={() => router.push(`/scan-card?roundId=${round.id}` as never)} />
              <BigButton icon="pencil" label="手で入力する" onPress={() => router.push(`/hole-input/${round.id}` as never)} />
            </View>
          ) : (
            <>
              <RoundResult
                round={round}
                view={view}
                baseline={baseline}
                initialHole={Number(hole) || undefined}
                onPressHole={(n) => router.push(`/hole-input/${round.id}?hole=${n}` as never)}
                actions={
              <View style={{ flexDirection: "row", gap: 10 }}>
                <SmallButton icon="camera.fill" label="カードを読み取る" onPress={() => router.push(`/scan-card?roundId=${round.id}` as never)} />
                <SmallButton icon="pencil" label="手入力で編集" onPress={() => router.push(`/hole-input/${round.id}` as never)} />
              </View>
                }
              />
            </>
          )}

          {actionError && <ErrorBanner message={actionError} />}
          {confirm ? (
            <ConfirmBox
              message={confirm === "delete" ? "このラウンドを削除しますか？" : "ホールの記録をすべて消しますか？"}
              detail="この操作は取り消せません"
              confirmLabel={confirm === "delete" ? "削除する" : "消去する"}
              onConfirm={() => void onConfirm()}
              onCancel={() => setConfirm(null)}
            />
          ) : (
            <View style={{ flexDirection: "row", gap: 16, justifyContent: "center", marginTop: 8 }}>
              {!empty && (
                <Pressable onPress={() => setConfirm("reset")} style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ color: colors.muted, fontSize: 15, fontWeight: "400" }}>記録をリセット</Text>
                </Pressable>
              )}
              <Pressable onPress={() => setConfirm("delete")} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ color: colors.error, fontSize: 15, fontWeight: "600" }}>ラウンドを削除</Text>
              </Pressable>
            </View>
          )}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

function Header({ onBack, title }: { onBack: () => void; title: string }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 8 }}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="戻る" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", marginLeft: -10 }}>
        <IconSymbol name="arrow.left" size={24} color={colors.foreground} />
      </Pressable>
      <Text style={{ color: colors.muted, fontSize: 15, fontWeight: "400" }}>{title}</Text>
    </View>
  );
}

function BigButton({ icon, label, onPress, primary }: { icon: "camera.fill" | "pencil"; label: string; onPress: () => void; primary?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: 54,
        paddingHorizontal: 16,
        borderRadius: 6,
        backgroundColor: primary ? colors.primary : colors.background,
        borderWidth: primary ? 0 : 1,
        borderColor: colors.border,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <IconSymbol name={icon} size={22} color={primary ? colors.onPrimary : colors.primary} />
      <Text style={{ color: primary ? colors.onPrimary : colors.foreground, fontSize: 17, fontWeight: primary ? "600" : "400" }}>{label}</Text>
    </Pressable>
  );
}

function SmallButton({ icon, label, onPress }: { icon: "camera.fill" | "pencil"; label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 48, borderRadius: 6, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 },
        shadowSm,
      ]}
    >
      <IconSymbol name={icon} size={20} color={colors.primary} />
      <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "400" }}>{label}</Text>
    </Pressable>
  );
}
