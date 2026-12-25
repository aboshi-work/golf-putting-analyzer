/**
 * ラウンド詳細の表示（題名・損得・グリーンでの振り返り・ホールの表）。
 * 自分のラウンドと、見せてもらっている相手のラウンド（編集の入口なし）で共通。
 */
import { useMemo, type ReactNode } from "react";
import { Text, View, useWindowDimensions } from "react-native";

import { useDivergingColors } from "@/components/analysis/charts";
import { formatStrokes, useHeroNumber } from "@/components/analysis/ui";
import { HoleTable } from "@/components/round/hole-table";
import { RoundReplay } from "@/components/round/round-replay";
import { NUM_LIGHT, SERIF_FONT } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { BASELINES, holeObservations, roundSgDisplay, sgSummary, type BaselineId } from "@/lib/putting-stats";
import { LABELS, type Round } from "@/lib/types";

export function useRoundView(round: Round | null, baseline: BaselineId) {
  return useMemo(() => {
    if (!round) return null;
    const holes = holeObservations([round], baseline);
    const sgByHole = new Map(holes.map((h) => [h.hole.holeNumber, h.sg]));
    return {
      holes,
      sg: sgSummary(holes),
      sgByHole,
      played: holes.length,
      putts: holes.reduce((s, h) => s + h.total, 0),
      one: holes.filter((h) => h.total === 1).length,
      three: holes.filter((h) => h.total >= 3).length,
    };
  }, [round, baseline]);
}

export type RoundViewData = NonNullable<ReturnType<typeof useRoundView>>;

export function RoundTitle({ round }: { round: Round }) {
  const colors = useColors();
  const facts = [
    round.stimpmeter ? `${round.stimpmeter}ft` : null,
    round.grassType ? LABELS.grassType[round.grassType] : null,
    round.putterName || null,
    round.weather ? LABELS.weather[round.weather] : null,
  ].filter(Boolean);
  return (
    <>
      <Text accessibilityRole="header" style={{ color: colors.foreground, fontFamily: SERIF_FONT, fontSize: 26, fontWeight: "600", letterSpacing: 0.2 }}>
        {round.courseName || "コース名は非公開"}
      </Text>
      <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 4 }}>{facts.join("・")}</Text>
    </>
  );
}

export function RoundResult({
  round,
  view,
  baseline,
  actions,
  onPressHole,
  initialHole,
}: {
  round: Round;
  view: RoundViewData;
  baseline: BaselineId;
  /** 結果の下に置くボタン（自分のラウンドだけ） */
  actions?: ReactNode;
  onPressHole?: (holeNumber: number) => void;
  /** 最初に開いておくホール */
  initialHole?: number;
}) {
  const { width: screenW } = useWindowDimensions();
  const colors = useColors();
  const pal = useDivergingColors();
  const heroNumber = useHeroNumber();
  const shown = roundSgDisplay(view.sg.sgPer18, view.sg.holes);
  return (
    <>
              <View>
                <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "400" }}>{`${BASELINES[baseline].label}と比べて（${view.played}H）`}</Text>
                <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
                  <Text style={{ color: view.sg.sgPer18 >= 0 ? pal.gain : pal.loss, ...heroNumber }}>{formatStrokes(shown.value)}</Text>
                  <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: "400" }}>{shown.unit}</Text>
                </View>
                <View style={{ flexDirection: "row", marginTop: 12 }}>
                  <Mini label="パット" value={`${view.putts}`} />
                  <Mini label="期待値" value={((view.sg.expectedPer18 * view.played) / 18).toFixed(1)} />
                  <Mini label="1パット" value={`${view.one}`} />
                  <Mini label="3パット" value={`${view.three}`} color={view.three > 0 ? pal.loss : undefined} />
                </View>
                <Text style={{ color: colors.muted, fontSize: 13, marginTop: 10, lineHeight: 20 }}>
                  期待値＝同じ1st パットの距離から{BASELINES[baseline].short}が打った場合のパット数
                </Text>
              </View>

              {actions}

              <View style={{ marginHorizontal: -24, marginTop: 8 }}>
                <RoundReplay holes={view.holes} width={Math.min(screenW, 760)} initialHole={initialHole} />
              </View>

              {[
                { title: "OUT（1〜9）", holes: round.holes.filter((h) => h.holeNumber <= 9) },
                { title: "IN（10〜18）", holes: round.holes.filter((h) => h.holeNumber >= 10) },
              ].map((g) => (
                <HoleTable
                  key={g.title}
                  title={g.title}
                  holes={g.holes}
                  sgByHole={view.sgByHole}
                  onPressHole={onPressHole}
                />
              ))}
    </>
  );
}

function Mini({ label, value, color }: { label: string; value: string; color?: string }) {
  const colors = useColors();
  return (
    <View style={{ flex: 1 }}>
      <Text style={{ color: colors.muted, fontSize: 14 }}>{label}</Text>
      <Text style={{ color: color ?? colors.foreground, fontSize: 28, letterSpacing: -0.8, ...NUM_LIGHT }}>{value}</Text>
    </View>
  );
}
