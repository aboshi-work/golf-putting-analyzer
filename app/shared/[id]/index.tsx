/** 見せてもらっている相手の分析とラウンド（見るだけ） */
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AnalysisView } from "@/components/analysis/analysis-view";
import { RoundRow } from "@/components/round/round-row";
import { TextButton } from "@/components/sharing/parts";
import { SharedBand } from "@/components/sharing/shared-band";
import { ConfirmBox } from "@/components/ui/confirm-box";
import { ErrorBanner } from "@/components/ui/error-banner";
import { useColors } from "@/hooks/use-colors";
import { defaultBaseline } from "@/hooks/use-baseline";
import { holeObservations, roundSgSeries, type BaselineId } from "@/lib/putting-stats";
import { getSharedData, leaveShare, withSan, type SharedData } from "@/lib/sharing";
import { LABELS } from "@/lib/types";

export default function SharedScreen() {
  const colors = useColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const contentW = Math.min(width, 760) - 48;
  const id = Number(useLocalSearchParams<{ id: string }>().id);
  const [data, setData] = useState<SharedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"analysis" | "rounds">("analysis");
  // 比べる相手は、この画面の中だけで切り替える（自分の設定は変えない）
  const [picked, setPicked] = useState<BaselineId | null>(null);
  const [confirm, setConfirm] = useState(false);
  const baseline = picked ?? defaultBaseline(data?.handicap);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getSharedData(id)
        .then((d) => {
          if (!alive) return;
          setData(d);
          setError(null);
        })
        .catch((e) => {
          if (!alive) return;
          setData(null); // 取り消されたあとに、前の内容を残さない
          setError(e instanceof Error ? e.message : String(e));
        });
      return () => {
        alive = false;
      };
    }, [id]),
  );

  const bySg = useMemo(() => new Map(roundSgSeries(holeObservations(data?.rounds ?? [], baseline)).map((s) => [s.roundId, s])), [data, baseline]);
  const close = () => (router.canGoBack() ? router.back() : router.replace("/sharing" as never));
  const leave = async () => {
    try {
      await leaveShare(id);
      close();
    } catch (e) {
      setConfirm(false);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SharedBand owner={data ? withSan(data.ownerName) : "相手"} action="閉じる" onPress={close} />
      {error && <ErrorBanner message={error} style={{ margin: 24 }} />}
      {!data && !error && <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 80 }} />}
      {data && (
        <View style={{ flex: 1 }}>
          {/* 切り替えても、分析で選んだ期間やタブを保つ */}
          <View style={{ flex: 1, display: tab === "analysis" ? "flex" : "none" }}>
            <AnalysisView readOnly rounds={data.rounds} baseline={baseline} setBaseline={setPicked} />
          </View>
          {tab === "rounds" && (
            <ScrollView contentContainerStyle={{ alignItems: "center", paddingBottom: 40 }}>
              <View style={{ width: contentW, paddingTop: 14 }}>
                <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 28, lineHeight: 40, fontWeight: "600", marginBottom: 12 }}>
                  ラウンド
                </Text>
                {data.rounds.length === 0 && <Text style={{ color: colors.muted, fontSize: 16, lineHeight: 25 }}>ラウンドがまだありません。</Text>}
                {data.rounds.map((r) => (
                  <RoundRow
                    key={r.id}
                    round={r}
                    sg={bySg.get(r.id)}
                    meta={[LABELS.weather[r.weather], LABELS.grassType[r.grassType], r.stimpmeter ? `${r.stimpmeter}ft` : null, r.putterName || null].filter(Boolean).join("・")}
                    onPress={() => router.push(`/shared/${id}/round/${r.id}` as never)}
                  />
                ))}
                <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 16 }}>
                  {confirm ? (
                    <ConfirmBox message="見せてもらうのをやめますか？" detail="もう一度見るには、新しい招待が必要です" confirmLabel="やめる" onConfirm={() => void leave()} onCancel={() => setConfirm(false)} />
                  ) : (
                    <TextButton danger label="見せてもらうのをやめる" onPress={() => setConfirm(true)} />
                  )}
                </View>
              </View>
            </ScrollView>
          )}
          <View accessibilityRole="tablist" style={{ flexDirection: "row", justifyContent: "center", borderTopWidth: 1, borderTopColor: colors.border, paddingBottom: Platform.OS === "web" ? 8 : insets.bottom }}>
            {(
              [
                { id: "analysis", label: "分析" },
                { id: "rounds", label: "ラウンド" },
              ] as const
            ).map((t) => (
              <Pressable key={t.id} onPress={() => setTab(t.id)} accessibilityRole="tab" accessibilityState={{ selected: tab === t.id }} style={{ flex: 1, maxWidth: 260, minHeight: 54, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: tab === t.id ? colors.foreground : colors.muted, fontSize: 15, fontWeight: tab === t.id ? "600" : "400" }}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
