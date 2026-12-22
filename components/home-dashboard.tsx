// ホーム画面。
//  - 画面幅いっぱいの 3D グリーンに「直近5ラウンドの損得」を大きく重ねる
//  - その下に 撮影ボタン → 基本の数字と直近10ラウンドの棒 → 伸びしろ → 最近のラウンド
import { useMemo } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, Line, LinearGradient, Rect, Stop } from "react-native-svg";

import { GreenScene } from "@/components/green/green-scene";
import { STAGE } from "@/components/green/green-types";
import { useDivergingColors } from "@/components/analysis/charts";
import { Card, formatStrokes } from "@/components/analysis/ui";
import { RoundRow } from "@/components/round/round-row";
import { IconSymbol } from "@/components/ui/icon-symbol";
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
  profile,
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
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: rawW } = useWindowDimensions();
  const screenW = rawW > 0 ? rawW : 390;
  const contentW = Math.min(screenW, 760) - 32;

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
      last10: series.slice(-10),
    };
  }, [played, baseline]);

  const hour = new Date().getHours();
  const greeting = hour < 11 ? "おはようございます" : hour < 18 ? "こんにちは" : "こんばんは";
  const name = profile?.name ? `${profile.name}さん` : "ようこそ";
  const heroW = Math.min(screenW, 760);
  const heroH = Math.min(420, Math.max(320, heroW * 0.88));
  const hasData = stats.recent.holes > 0;

  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 112, alignItems: "center" }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
    >
      {/* ─── 画面幅いっぱいの 3D グリーンと、直近の損得 ─── */}
      <View style={{ width: heroW, height: heroH, backgroundColor: STAGE.bgBottom, overflow: "hidden" }}>
        <GreenScene mode="hero" height={heroH} radius={0} accessibilityLabel="グリーン上でボールが曲がりながらカップに入るアニメーション" />
        {/* 文字を読みやすくするための、下に向かって暗くなる面 */}
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0 }}>
          <Svg width={heroW} height={heroH * 0.7}>
            <Defs>
              <LinearGradient id="heroShade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={STAGE.bgBottom} stopOpacity={0} />
                <Stop offset="0.6" stopColor={STAGE.bgBottom} stopOpacity={0.72} />
                <Stop offset="1" stopColor={STAGE.bgBottom} stopOpacity={0.94} />
              </LinearGradient>
            </Defs>
            <Rect x={0} y={0} width={heroW} height={heroH * 0.7} fill="url(#heroShade)" />
          </Svg>
        </View>
        <Text
          pointerEvents="none"
          numberOfLines={1}
          style={{ position: "absolute", left: 20, right: 20, top: insets.top + 14, color: STAGE.text, fontSize: 16, fontWeight: "600" }}
        >
          {`${greeting}、${name}`}
        </Text>
        <View pointerEvents="none" style={{ position: "absolute", left: 20, right: 20, bottom: 18 }}>
          {hasData ? (
            <>
              <Text style={{ color: STAGE.text, fontSize: 15, fontWeight: "600" }}>直近5ラウンドの損得</Text>
              <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                <Text style={{ color: STAGE.text, fontSize: 76, lineHeight: 88, fontWeight: "700", letterSpacing: -3, fontVariant: ["tabular-nums"] }}>
                  {formatStrokes(stats.recent.sgPer18)}
                </Text>
                <Text style={{ color: STAGE.text, fontSize: 17, fontWeight: "600" }}>打 / ラウンド</Text>
              </View>
              <Text style={{ color: STAGE.textMuted, fontSize: 14 }}>{`${BASELINES[baseline].label}との差`}</Text>
            </>
          ) : (
            <Text style={{ color: STAGE.text, fontSize: 22, fontWeight: "700", lineHeight: 32 }}>
              カードに書いて撮るだけ。{"\n"}どの距離で何打失っているかが分かります。
            </Text>
          )}
        </View>
      </View>

      <View style={{ width: contentW, gap: 28, paddingTop: 20 }}>
        {pendingSaves > 0 && (
          <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 23, backgroundColor: `${colors.warning}1F`, borderRadius: 10, padding: 14 }}>
            {`未送信の入力が${pendingSaves}ラウンド分あります。接続が戻ると自動で送信します（下に引いて再試行）。`}
          </Text>
        )}

        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable
            onPress={onScan}
            accessibilityRole="button"
            style={({ pressed }) => ({ flex: 1, minHeight: 56, borderRadius: 14, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, opacity: pressed ? 0.85 : 1 })}
          >
            <IconSymbol name="camera.fill" size={22} color={colors.onPrimary} />
            <Text style={{ color: colors.onPrimary, fontSize: 17, fontWeight: "700" }}>カードを撮影</Text>
          </Pressable>
          <Pressable
            onPress={onPrintCard}
            accessibilityRole="button"
            style={({ pressed }) => ({ minHeight: 56, borderRadius: 14, paddingHorizontal: 20, justifyContent: "center", backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}
          >
            <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }}>カードを印刷</Text>
          </Pressable>
        </View>

        {hasData && (
          <View>
            <View style={{ flexDirection: "row" }}>
              <Stat label="パット数" value={stats.recent.actualPer18.toFixed(1)} />
              <Stat label="1パット率" value={stats.onePuttRate.toFixed(0)} unit="%" />
              <Stat label="3パット" value={stats.threePuttsPerRound.toFixed(1)} unit="回" />
            </View>
            {stats.last10.length > 1 && <RecentBars items={stats.last10.map((r) => ({ id: r.roundId, value: r.sgPer18 }))} width={contentW} />}
          </View>
        )}

        {/* ─── 今の練習テーマ ─── */}
        {stats.top && (
          <Pressable onPress={onOpenAnalytics} accessibilityRole="button" style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Card>
              <Text style={{ color: colors.muted, fontSize: 15, fontWeight: "600" }}>いちばんの伸びしろ</Text>
              <Text style={{ color: colors.foreground, fontSize: 24, fontWeight: "700", letterSpacing: -0.4, marginTop: 4, lineHeight: 34 }}>{stats.top.title}</Text>
              <Text style={{ color: colors.foreground, fontSize: 16, marginTop: 4, lineHeight: 25 }}>
                {`1ラウンドあたり約${stats.top.strokesPer18.toFixed(1)}打。${stats.top.evidence}`}
              </Text>
              <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600", marginTop: 12 }}>練習メニューを見る</Text>
            </Card>
          </Pressable>
        )}

        {/* ─── 最近のラウンド ─── */}
        <Card style={{ paddingTop: 24 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 20, fontWeight: "700", letterSpacing: -0.3 }}>
              最近のラウンド
            </Text>
            {played.length > 3 && (
              <Pressable onPress={onOpenRounds} accessibilityRole="button" hitSlop={8} style={{ minHeight: 44, justifyContent: "center" }}>
                <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>すべて見る</Text>
              </Pressable>
            )}
          </View>
          {rounds.length === 0 ? (
            <Text style={{ color: colors.muted, fontSize: 16, marginTop: 10, lineHeight: 25 }}>
              まだラウンドがありません。カードを印刷して、次のラウンドで書いてみましょう。
            </Text>
          ) : (
            rounds.slice(0, 3).map((r) => <RoundRow key={r.id} round={r} sg={stats.bySg.get(r.id)} onPress={() => onOpenRound(r.id)} />)
          )}
        </Card>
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
        <Text style={{ color: colors.foreground, fontSize: 30, fontWeight: "700", letterSpacing: -0.8, fontVariant: ["tabular-nums"] }}>{value}</Text>
        {unit ? <Text style={{ color: colors.muted, fontSize: 15, marginLeft: 2 }}>{unit}</Text> : null}
      </View>
    </View>
  );
}

/** 直近10ラウンドの損得。中央の線より上が得、下が損 */
function RecentBars({ items, width }: { items: { id: string; value: number }[]; width: number }) {
  const colors = useColors();
  const pal = useDivergingColors();
  const H = 84;
  const max = Math.max(1, ...items.map((i) => Math.abs(i.value)));
  const slot = width / items.length;
  const barW = Math.min(26, slot * 0.62);
  return (
    <View style={{ marginTop: 22 }}>
      <Svg width={width} height={H} accessibilityLabel={`直近${items.length}ラウンドの損得。古い順に ${items.map((i) => formatStrokes(i.value)).join("、")}`}>
        {items.map((it, i) => {
          const h = Math.max(2, (Math.abs(it.value) / max) * (H / 2 - 2));
          return (
            <Rect key={it.id} x={slot * i + (slot - barW) / 2} y={it.value >= 0 ? H / 2 - h : H / 2} width={barW} height={h} rx={3} fill={it.value >= 0 ? pal.gain : pal.loss} />
          );
        })}
        <Line x1={0} x2={width} y1={H / 2} y2={H / 2} stroke={colors.border} strokeWidth={1} />
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
        <Text style={{ color: colors.muted, fontSize: 13 }}>{`${items.length}ラウンド前`}</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>上が得・下が損</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>最新</Text>
      </View>
    </View>
  );
}
