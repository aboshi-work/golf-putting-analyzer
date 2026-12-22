import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";

import { SERIF_FONT } from "@/constants/theme";
import { ScreenContainer } from "@/components/screen-container";
import { RoundRow } from "@/components/round/round-row";
import { useDivergingColors } from "@/components/analysis/charts";
import { Chip, formatStrokes } from "@/components/analysis/ui";
import { useColors } from "@/hooks/use-colors";
import { useBaseline } from "@/hooks/use-baseline";
import { BASELINES, holeObservations, roundSgSeries, sgSummary } from "@/lib/putting-stats";
import { getRoundsWithHoles, getUserProfile, syncPendingHoleSaves } from "@/lib/storage";
import { LABELS, type Round } from "@/lib/types";

export default function RoundsScreen() {
  const router = useRouter();
  const colors = useColors();
  const pal = useDivergingColors();
  const { width: rawScreenW } = useWindowDimensions();
  const contentW = Math.min(rawScreenW > 0 ? rawScreenW : 390, 760) - 32;

  const [rounds, setRounds] = useState<Round[]>([]);
  const [handicap, setHandicap] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [courseFilter, setCourseFilter] = useState<string>("all");
  const [baseline] = useBaseline(handicap);

  const loadRounds = useCallback(async () => {
    await syncPendingHoleSaves().catch(() => undefined);
    const [data, profile] = await Promise.all([
      getRoundsWithHoles(),
      getUserProfile().catch(() => null),
    ]);
    setRounds(data);
    setHandicap(profile?.handicap ?? null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadRounds().finally(() => setLoading(false));
    }, [loadRounds]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadRounds();
    setRefreshing(false);
  }, [loadRounds]);

  const courses = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rounds) {
      if (r.courseName) counts.set(r.courseName, (counts.get(r.courseName) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([name]) => name);
  }, [rounds]);

  const hasCompetition = useMemo(
    () => rounds.some((r) => r.roundType === "competition" || r.roundType === "club_competition"),
    [rounds],
  );

  const filtered = useMemo(() => {
    if (courseFilter === "all") return rounds;
    if (courseFilter === "__comp__") {
      return rounds.filter((r) => r.roundType === "competition" || r.roundType === "club_competition");
    }
    return rounds.filter((r) => r.courseName === courseFilter);
  }, [rounds, courseFilter]);

  const stats = useMemo(() => {
    const holes = holeObservations(filtered, baseline);
    const series = roundSgSeries(holes);
    const bySg = new Map(series.map((s) => [s.roundId, s]));
    const summary = sgSummary(holes);
    return { bySg, summary };
  }, [filtered, baseline]);

  if (loading) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={{ alignItems: "center", paddingBottom: 112 }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        <View style={{ width: contentW, gap: 16, paddingTop: 12 }}>
          {/* ヘッダー */}
          <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontFamily: SERIF_FONT, fontSize: 28, fontWeight: "700", letterSpacing: -0.5 }}>
              ラウンド履歴
            </Text>
            {rounds.length > 0 && (
              <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {`${filtered.length}ラウンド`}
              </Text>
            )}
          </View>

          {rounds.length === 0 ? (
            <View style={{ paddingVertical: 48, alignItems: "center" }}>
              <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "700" }}>まだラウンドがありません</Text>
              <Text style={{ color: colors.muted, fontSize: 16, marginTop: 8, textAlign: "center", lineHeight: 25 }}>下の「＋」から記録を始められます</Text>
            </View>
          ) : (
            <>
              {/* 絞り込み */}
              {(courses.length > 1 || hasCompetition) && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row", gap: 8 }}>
                  <Chip label={`すべて（${rounds.length}）`} selected={courseFilter === "all"} onPress={() => setCourseFilter("all")} />
                  {hasCompetition && (
                    <Chip label="競技・月例" selected={courseFilter === "__comp__"} onPress={() => setCourseFilter("__comp__")} />
                  )}
                  {courses.map((c) => (
                    <Chip key={c} label={c} selected={courseFilter === c} onPress={() => setCourseFilter(c)} />
                  ))}
                </ScrollView>
              )}

              {stats.summary.holes > 0 && (
                <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 23, fontVariant: ["tabular-nums"] }}>
                  {`平均 ${stats.summary.actualPer18.toFixed(1)}パット・損得 `}
                  <Text style={{ color: stats.summary.sgPer18 >= 0 ? pal.gain : pal.loss, fontWeight: "700" }}>{formatStrokes(stats.summary.sgPer18)}</Text>
                  {`打/ラウンド（${BASELINES[baseline].short}比）`}
                </Text>
              )}

              <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
                {filtered.map((item) => (
                  <RoundRow
                    key={item.id}
                    round={item}
                    sg={stats.bySg.get(item.id)}
                    meta={[LABELS.weather[item.weather], LABELS.grassType[item.grassType], item.stimpmeter ? `${item.stimpmeter}ft` : null, item.putterName || null].filter(Boolean).join("・")}
                    onPress={() => router.push(`/round/${item.id}` as never)}
                  />
                ))}
              </View>
            </>
          )}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}
