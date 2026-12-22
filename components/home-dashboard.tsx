// ホーム画面。
//  - 上は画面幅いっぱいの深緑。ゴルフ場の 3D の上に「直近5ラウンドの損得」を細く大きな数字で出す
//  - 下は白地。基本の数字 → 伸びしろ → 最近のラウンド
import { useMemo } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { GolfHero } from "@/components/green/golf-hero";
import { DEEP_GREEN, ON_GREEN, ON_GREEN_MUTED, SCENE_SHADE } from "@/components/green/golf-hero-shared";
import { formatStrokes, useHeroNumber } from "@/components/analysis/ui";
import { RoundRow } from "@/components/round/round-row";
import { NUM_LIGHT } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import {
  BASELINES,
  holeObservations,
  practicePriorities,
  roundSgSeries,
  sgSummary,
  type BaselineId,
} from "@/lib/putting-stats";
import { Round, UserProfile } from "@/lib/types";

type Props = {
  rounds: Round[];
  profile: UserProfile | null;
  baseline: BaselineId;
  isDemo?: boolean;
  /** オフラインで端末に保留中のホール保存件数（ラウンド単位） */
  pendingSaves?: number;
  refreshing: boolean;
  onRefresh: () => void;
  onNewRound: () => void;
  onScan: () => void;
  onPrintCard: () => void;
  onOpenAnalytics: () => void;
  onOpenRounds: () => void;
  onOpenRound: (id: string) => void;
  onExitDemo?: () => void;
};

export function HomeDashboard({
  rounds,
  baseline,
  pendingSaves = 0,
  refreshing,
  onRefresh,
  onScan,
  onPrintCard,
  onOpenAnalytics,
  onOpenRounds,
  onOpenRound,
}: Props) {
  const heroNumber = useHeroNumber();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: rawW } = useWindowDimensions();
  const screenW = rawW > 0 ? rawW : 390;
  const contentW = Math.min(screenW, 760) - 48;

  const played = useMemo(
    () => rounds.filter((r) => r.holes.some((h) => h.totalPutts > 0)).sort((a, b) => b.date.localeCompare(a.date)),
    [rounds],
  );
  const stats = useMemo(() => {
    const recent = played.slice(0, 5);
    const holes = holeObservations(recent, baseline);
    const all = holeObservations(played, baseline);
    const series = roundSgSeries(all);
    const bySg = new Map(series.map((s) => [s.roundId, s]));
    return {
      recent: sgSummary(holes),
      threePuttsPerRound: holes.length ? (holes.filter((h) => h.total >= 3).length / holes.length) * 18 : 0,
      top: practicePriorities(all, baseline)[0] ?? null,
      bySg,
      onePuttRate: holes.length ? (holes.filter((h) => h.total === 1).length / holes.length) * 100 : 0,
    };
  }, [played, baseline]);

  const heroH = Math.min(460, Math.max(400, screenW * 1.08));
  const hasData = stats.recent.holes > 0;

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 40, alignItems: "center" }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      <View style={{ width: screenW, height: heroH, backgroundColor: DEEP_GREEN, alignItems: "center", justifyContent: "flex-end" }}>
        <GolfHero variant="home" width={screenW} height={heroH} label="グリーンの上を、ボールがカップへ転がっていく" />
        <Svg pointerEvents="none" width={screenW} height={heroH} style={{ position: "absolute", left: 0, top: 0 }}>
          <Defs>
            <LinearGradient id="homeShade" x1="0.7" y1="0.36" x2="0.18" y2="1">
              <Stop offset={0} stopColor={SCENE_SHADE} stopOpacity={0} />
              <Stop offset={0.5} stopColor={SCENE_SHADE} stopOpacity={0.6} />
              <Stop offset={1} stopColor={SCENE_SHADE} stopOpacity={0.8} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={screenW} height={heroH} fill="url(#homeShade)" />
        </Svg>
        <View pointerEvents="none" style={{ width: contentW, paddingTop: insets.top, paddingBottom: 28 }}>
          {hasData ? (
            <>
              <Text style={{ color: ON_GREEN, fontSize: 16, fontWeight: "600" }}>直近5ラウンドの損得</Text>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, marginTop: 4 }}>
                <Text style={{ color: ON_GREEN, ...heroNumber }}>
                  {formatStrokes(stats.recent.sgPer18)}
                </Text>
                <Text style={{ color: ON_GREEN, fontSize: 15 }}>打 / ラウンド</Text>
              </View>
              <Text style={{ color: ON_GREEN_MUTED, fontSize: 15, marginTop: 2 }}>{`${BASELINES[baseline].label}との差`}</Text>
            </>
          ) : (
            <Text style={{ color: ON_GREEN, fontSize: 24, fontWeight: "600", lineHeight: 38 }}>
              カードに書いて、撮るだけ。{"\n"}何打失っているかが分かります。
            </Text>
          )}
        </View>
      </View>

      <View style={{ width: contentW, paddingTop: 26 }}>
        {pendingSaves > 0 && (
          <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 24, borderLeftWidth: 2, borderLeftColor: colors.warning, paddingLeft: 12, marginBottom: 24 }}>
            {`未送信の入力が${pendingSaves}ラウンド分あります。接続が戻ると自動で送信します（下に引いて再試行）。`}
          </Text>
        )}

        {hasData && (
          <View style={{ flexDirection: "row" }}>
            <Stat label="パット数" value={stats.recent.actualPer18.toFixed(1)} />
            <Stat label="1パット率" value={stats.onePuttRate.toFixed(0)} unit="%" />
            <Stat label="3パット" value={stats.threePuttsPerRound.toFixed(1)} unit="回" />
          </View>
        )}

        {stats.top && (
          <Pressable onPress={onOpenAnalytics} accessibilityRole="button" style={({ pressed }) => ({ paddingTop: 34, paddingBottom: 30, opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: colors.muted, fontSize: 14 }}>いちばんの伸びしろ</Text>
            <Text style={{ color: colors.foreground, fontSize: 24, fontWeight: "600", marginTop: 4, lineHeight: 36 }}>{stats.top.title}</Text>
            <Text style={{ color: colors.foreground, fontSize: 16, marginTop: 2, lineHeight: 26 }}>
              {`1ラウンドあたり約${stats.top.strokesPer18.toFixed(1)}打`}
            </Text>
            <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "600", marginTop: 12 }}>練習メニューを見る</Text>
          </Pressable>
        )}

        {rounds.length === 0 ? (
          <View style={{ gap: 12 }}>
            <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 27 }}>
              まずカードを印刷して、次のラウンドで書いてください。書き終えたら撮影すると、自動で記録になります。
            </Text>
            <Pressable
              onPress={onPrintCard}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 54, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 })}
            >
              <Text style={{ color: colors.onPrimary, fontSize: 16, fontWeight: "600" }}>カードを印刷する</Text>
            </Pressable>
            <Pressable onPress={onScan} accessibilityRole="button" style={{ minHeight: 48, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>書いたカードを撮影する</Text>
            </Pressable>
          </View>
        ) : (
          <View>
            {rounds.slice(0, 5).map((r) => (
              <RoundRow key={r.id} compact round={r} sg={stats.bySg.get(r.id)} onPress={() => onOpenRound(r.id)} />
            ))}
            <Pressable onPress={onOpenRounds} accessibilityRole="button" style={{ minHeight: 54, justifyContent: "center", borderTopWidth: 1, borderTopColor: colors.border }}>
              <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "600" }}>すべてのラウンド</Text>
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  const colors = useColors();
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ color: colors.muted, fontSize: 14 }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "baseline", marginTop: 2 }}>
        <Text style={{ color: colors.foreground, fontSize: 32, letterSpacing: -1.2, ...NUM_LIGHT }}>{value}</Text>
        {unit ? <Text style={{ color: colors.foreground, fontSize: 14, marginLeft: 3 }}>{unit}</Text> : null}
      </View>
    </View>
  );
}
