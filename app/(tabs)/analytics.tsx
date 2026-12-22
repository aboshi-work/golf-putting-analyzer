/**
 * 分析タブ（v3）。ストロークス・ゲインド（SG）を軸に「どこで何打失っているか」を見せる。
 *
 *   概要: 基準に対して1ラウンド何打の得/損か（距離の難しさと腕前に分解）・練習の優先順位・推移
 *   距離: 距離帯別の SG・距離別カップイン率・ロングパットの寄せ
 *   ライン: グリーンマップ（3D）・傾斜×曲がり・詳しい記録
 *   条件: 何のパット別・パター/速さ/芝/コース別
 * 集計ロジックは lib/putting-stats.ts、考え方は docs/ANALYTICS.md。
 */
import { useCallback, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useRouter } from "expo-router";

import { ScreenContainer } from "@/components/screen-container";
import { SERIF_FONT } from "@/constants/theme";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { GreenMapCard } from "@/components/analysis/green-map-card";
import { DivergingBars, LineHeatmap, MakeCurveChart, SplitMeter, TrendChart, useDivergingColors } from "@/components/analysis/charts";
import { Card, Chip, Note, SectionTitle, Segmented, StatTile, formatStrokes } from "@/components/analysis/ui";
import { useColors } from "@/hooks/use-colors";
import { useBaseline } from "@/hooks/use-baseline";
import { getRoundsWithHoles, getUserProfile } from "@/lib/storage";
import {
  BASELINES,
  detailStats,
  greenPoints,
  groupSg,
  holeObservations,
  lagStats,
  lineStats,
  makeCurve,
  missTendency,
  practicePriorities,
  puttForStats,
  puttsPerGir,
  roundSgSeries,
  sgSummary,
  stimpBand,
  type BaselineId,
  type DetailStats,
} from "@/lib/putting-stats";
import { LABELS, type Round, type ScoreResult } from "@/lib/types";

type Period = "last5" | "3m" | "1y" | "all";

const PERIODS: { value: Period; label: string }[] = [
  { value: "last5", label: "直近5R" },
  { value: "3m", label: "3ヶ月" },
  { value: "1y", label: "1年" },
  { value: "all", label: "全期間" },
];

const PUTT_FOR_SHORT: Record<ScoreResult, string> = {
  eagle: "イーグル",
  birdie: "バーディ",
  par: "パー",
  bogey: "ボギー",
  double_bogey_plus: "ダボ以上",
};

function filterRounds(rounds: Round[], period: Period): Round[] {
  const played = rounds.filter((r) => r.holes.some((h) => h.totalPutts > 0));
  const sorted = [...played].sort((a, b) => b.date.localeCompare(a.date));
  if (period === "last5") return sorted.slice(0, 5);
  if (period === "all") return sorted;
  const now = new Date();
  const cutoff = period === "3m" ? new Date(now.getFullYear(), now.getMonth() - 3, now.getDate()) : new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
  const ymd = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
  return sorted.filter((r) => r.date >= ymd);
}

export default function AnalyticsScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width: screenW } = useWindowDimensions();
  const contentW = Math.min(screenW, 760) - 32;
  const chartW = contentW;

  const [rounds, setRounds] = useState<Round[]>([]);
  const [handicap, setHandicap] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<Period>("all");
  const [baseline, setBaseline] = useBaseline(handicap);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([getRoundsWithHoles(), getUserProfile().catch(() => null)])
        .then(([r, p]) => {
          if (!alive) return;
          setRounds(r);
          setHandicap(p?.handicap ?? null);
        })
        .catch((e) => console.warn("[analytics] load failed", e))
        .finally(() => alive && setLoading(false));
      return () => {
        alive = false;
      };
    }, []),
  );

  const data = useMemo(() => {
    const scoped = filterRounds(rounds, period);
    const holes = holeObservations(scoped, baseline);
    return {
      scoped,
      holes,
      sg: sgSummary(holes),
      curve: makeCurve(holes, baseline),
      lag: lagStats(holes),
      lines: lineStats(holes),
      miss: missTendency(holes),
      puttFor: puttForStats(holes),
      gir: puttsPerGir(holes),
      trend: roundSgSeries(holes),
      priorities: practicePriorities(holes, baseline),
      points: greenPoints(holes),
      putters: groupSg(holes, (r) => r.putterName || null),
      speeds: groupSg(holes, (r) => stimpBand(r.stimpmeter)),
      grass: groupSg(holes, (r) => (r.grassType ? LABELS.grassType[r.grassType] : null)),
      courses: groupSg(holes, (r) => r.courseName || null),
      detail: detailStats(holes),
    };
  }, [rounds, period, baseline]);

  const base = BASELINES[baseline];

  const scrollRef = useRef<ScrollView>(null);
  const [view, setView] = useState<ViewId>("overview");
  const [tabsY, setTabsY] = useState(0);

  if (loading) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </ScreenContainer>
    );
  }

  /** 表示を切り替える。下のほうを見ていたら、切り替えた表示の先頭まで戻す */
  const changeView = (v: ViewId) => {
    setView(v);
    scrollRef.current?.scrollTo({ y: tabsY, animated: false });
  };
  const has = data.sg.holes > 0;

  return (
    <ScreenContainer>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{ paddingBottom: 116, alignItems: "center" }}
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={has ? [1] : undefined}
      >
        {/* 固定する見出しは onLayout の y が 0 になるので、手前の高さからタブの位置を測る */}
        <View onLayout={(e) => setTabsY(e.nativeEvent.layout.height)} style={{ width: contentW, gap: 16, paddingTop: 14, paddingBottom: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Text accessibilityRole="header" style={{ color: colors.foreground, fontFamily: SERIF_FONT, fontSize: 28, fontWeight: "700", letterSpacing: 0.2 }}>
              分析
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Pressable
                onPress={() => router.push(`/report?period=${period}&baseline=${baseline}` as never)}
                accessibilityRole="button"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  minHeight: 36,
                  paddingHorizontal: 10,
                  borderRadius: 18,
                  backgroundColor: colors.surface,
                }}
              >
                <IconSymbol name="doc.text" size={16} color={colors.primary} />
                <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: "700" }}>診断レポート</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push("/guide" as never)}
                accessibilityRole="link"
                style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 36, paddingHorizontal: 4 }}
              >
                <IconSymbol name="info.circle" size={17} color={colors.primary} />
                <Text style={{ color: colors.primary, fontSize: 14, fontWeight: "700" }}>見方</Text>
              </Pressable>
            </View>
          </View>

          <View style={{ gap: 10 }}>
            <Segmented options={PERIODS} value={period} onChange={setPeriod} />
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "700" }}>比べる相手</Text>
              {(Object.keys(BASELINES) as BaselineId[]).map((b) => (
                <Chip key={b} label={BASELINES[b].short} selected={baseline === b} onPress={() => setBaseline(b)} />
              ))}
            </View>
          </View>

          {!has && <EmptyState onNew={() => router.push("/new-round" as never)} />}
        </View>

        {has && (
          <View style={{ width: "100%", alignItems: "center", backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View accessibilityRole="tablist" style={{ width: contentW, flexDirection: "row" }}>
              {VIEWS.map((v) => {
                const active = v.id === view;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => changeView(v.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    style={{ flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderBottomWidth: 2, borderBottomColor: active ? colors.foreground : "transparent" }}
                  >
                    <Text style={{ color: active ? colors.foreground : colors.muted, fontSize: 16, fontWeight: active ? "700" : "600" }}>{v.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {has && (
          <View style={{ width: contentW, gap: 20, paddingTop: 20 }}>
            {view === "overview" && (
              <>
                <SgHero sg={data.sg} baselineLabel={base.label} rounds={data.scoped.length} />
                <PrioritiesCard priorities={data.priorities} baselineLabel={base.short} />
                <Card>
                  <SectionTitle title="ラウンドごとの推移" subtitle={`1ラウンド（18H換算）あたりの損得・${base.short}比`} />
                  <TrendChart
                    width={chartW}
                    points={data.trend.map((t) => ({
                      label: t.label,
                      value: t.sgPer18,
                      detail: `${t.label} ${t.courseName}：${formatStrokes(t.sgPer18)}打 ／ ${t.putts}パット（${t.holes}H）・3パット${t.threePutts}回`,
                    }))}
                  />
                </Card>
              </>
            )}
            {view === "distance" && (
              <>
                <Card first>
                  <SectionTitle title="どの距離で得/損しているか" subtitle={`1打ごとの損得を打つ前の距離で分けて合計（1ラウンドあたり・${base.short}比）`} />
                  <DivergingBars
                    width={chartW}
                    rows={data.sg.byBand.map((b) => ({ label: b.band.label.replace(/（.*）/, ""), value: b.sgPer18 }))}
                  />
                  <Note>
                    {data.sg.byBand.map((b) => `${b.band.label} ${b.putts}打`).join(" ／ ")}
                  </Note>
                </Card>
                <Card>
                  <SectionTitle title="距離別カップイン率" subtitle="1st に限らず全パット。破線は比べる相手の目安" />
                  <MakeCurveChart
                    width={chartW}
                    baselineLabel={base.label}
                    points={data.curve.map((c) => ({
                      label: c.band.label,
                      short: Number.isFinite(c.band.max) ? `〜${c.band.max}` : `${c.band.min}〜`,
                      attempts: c.attempts,
                      makes: c.makes,
                      rate: c.rate,
                      low: c.ci.low,
                      high: c.ci.high,
                      baseline: c.baseline,
                    }))}
                  />
                  <Note>縦の線は「本当の実力はこの範囲にありそう」という95%の幅。回数が少ないほど長くなります。</Note>
                </Card>
                <LagCard lag={data.lag} />
              </>
            )}
            {view === "line" && (
              <>
                <GreenMapCard points={data.points} />
                <LineCard lines={data.lines} miss={data.miss} chartW={chartW} baselineShort={base.short} />
                <DetailCard detail={data.detail} chartW={chartW} baselineShort={base.short} />
              </>
            )}
            {view === "conditions" && (
              <>
                <PuttForCard stats={data.puttFor} gir={data.gir} />
                <ConditionsCard
                  chartW={chartW}
                  groups={[
                    { title: "パター別", rows: data.putters },
                    { title: "グリーンの速さ別", rows: data.speeds },
                    { title: "芝の種類別", rows: data.grass },
                    { title: "コース別", rows: data.courses },
                  ]}
                />
              </>
            )}
            <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
                基準: {base.label}（{base.note}）。{data.sg.holes}ホール・{data.sg.rounds}ラウンドを集計。距離の記入があるホールだけが対象です。
              </Text>
          </View>
        )}
      </ScrollView>
    </ScreenContainer>
  );
}

type ViewId = "overview" | "distance" | "line" | "conditions";
/** 分析の表示。1ページに11項目を縦に並べていたのを、見たいことで4つに分けた */
const VIEWS: { id: ViewId; label: string }[] = [
  { id: "overview", label: "概要" },
  { id: "distance", label: "距離" },
  { id: "line", label: "ライン" },
  { id: "conditions", label: "条件" },
];

const MISS_DIR_LABEL: Record<number, string> = { 1: "手前", 2: "左", 3: "左奥", 4: "右奥", 5: "右" };

/** 手入力の「詳しく（任意）」で入れた項目の傾向 */
function DetailCard({ detail, chartW, baselineShort }: { detail: DetailStats; chartW: number; baselineShort: string }) {
  const colors = useColors();
  if (detail.recordedPutts === 0 && detail.byApproach.length === 0) {
    return (
      <Card>
        <SectionTitle title="詳しい記録の傾向" subtitle="外れた方向・タッチ・メンタル・2段のライン・乗せたショットの距離" />
        <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 22 }}>
          手入力の各パットにある「詳しく（任意）」で記録すると、外れ方の癖や、タッチ・メンタルによる損得がここに出ます。
        </Text>
      </Card>
    );
  }
  const md = detail.missDir;
  const pct = (n: number) => (md.total ? Math.round((n / md.total) * 100) : 0);
  const top = md.total
    ? ([1, 2, 3, 4, 5] as const).reduce((a, b) => (md.counts[b] > md.counts[a] ? b : a), 1 as 1 | 2 | 3 | 4 | 5)
    : null;
  const DirCell = ({ n }: { n: 1 | 2 | 3 | 4 | 5 }) => {
    const p = pct(md.counts[n]);
    const strong = top === n;
    return (
      <View style={{ width: 88, paddingVertical: 6, borderRadius: 12, alignItems: "center", backgroundColor: strong ? `${colors.warning}33` : colors.background, borderWidth: 1, borderColor: strong ? colors.warning : colors.border }}>
        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "600" }}>{MISS_DIR_LABEL[n]}</Text>
        <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{`${p}%`}</Text>
      </View>
    );
  };
  return (
    <Card>
      <SectionTitle title="詳しい記録の傾向" subtitle={`手入力の「詳しく」で記録した ${detail.recordedPutts} 打。損得は距離の違いを補正済み（${baselineShort}比・1打あたり）`} />

      {md.total > 0 && (
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "700" }}>{`外れた方向（${md.total}回）`}</Text>
          <View style={{ alignItems: "center", gap: 6 }}>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <DirCell n={3} />
              <DirCell n={4} />
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <DirCell n={2} />
              <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.foreground }} />
              <DirCell n={5} />
            </View>
            <DirCell n={1} />
          </View>
          {top && <Note>{`いちばん多いのは「${MISS_DIR_LABEL[top]}」（${pct(md.counts[top])}%）。カップを上から見て、下が自分側です。`}</Note>}
        </View>
      )}

      {detail.byTouch.length > 0 && (
        <View style={{ gap: 6, marginTop: 14 }}>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "700" }}>タッチ別（1 弱い ⇔ 5 強い）</Text>
          <DivergingBars width={chartW} rows={detail.byTouch.map((r) => ({ label: `${r.label}（${r.putts}）`, value: r.sgPerPutt }))} />
        </View>
      )}

      {detail.byMental.length > 0 && (
        <View style={{ gap: 6, marginTop: 14 }}>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "700" }}>メンタル別（1 ポジティブ ⇔ 5 ネガティブ）</Text>
          <DivergingBars width={chartW} rows={detail.byMental.map((r) => ({ label: `${r.label}（${r.putts}）`, value: r.sgPerPutt }))} />
        </View>
      )}

      {detail.twoStage.length > 0 && (
        <View style={{ gap: 6, marginTop: 14 }}>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "700" }}>2段のライン（7m以内）</Text>
          <DivergingBars width={chartW} rows={detail.twoStage.map((r) => ({ label: `${r.label}（${r.putts}）`, value: r.sgPerPutt }))} />
        </View>
      )}

      {detail.byApproach.length > 0 && (
        <View style={{ gap: 8, marginTop: 14 }}>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "700" }}>乗せたショットの距離別</Text>
          {detail.byApproach.map((r) => (
            <View key={r.label} style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600", width: 96 }}>{r.label}</Text>
              <Text style={{ color: colors.muted, fontSize: 14, flex: 1 }}>{`1st 平均 ${r.avgFirstMeters.toFixed(1)}m・${r.holes}H`}</Text>
              <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] }}>{`${formatStrokes(r.sgPerHole, 2)}打/H`}</Text>
            </View>
          ))}
          <Note>乗せたショットが近いほど 1st は短くなるのが普通です。距離の割に損をしている帯は、ショットではなくパットの課題です。</Note>
        </View>
      )}
      <Note>回数が少ないうちは参考程度に見てください。</Note>
    </Card>
  );
}

// ─── 結論カード ─────────────────────────────────────────────────────────────

function SgHero({ sg, baselineLabel, rounds }: { sg: ReturnType<typeof sgSummary>; baselineLabel: string; rounds: number }) {
  const colors = useColors();
  const pal = useDivergingColors();
  const good = sg.sgPer18 >= 0;
  const skill = -sg.sgPer18;
  const even = Math.abs(sg.sgPer18) < 0.15;
  return (
    <View>
      <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "600" }}>{`${baselineLabel}と比べて（${rounds}ラウンド）`}</Text>
      <View style={{ flexDirection: "row", alignItems: "baseline", marginTop: 2, gap: 8 }}>
        <Text style={{ color: even ? colors.foreground : good ? pal.gain : pal.loss, fontSize: 68, lineHeight: 80, fontWeight: "700", letterSpacing: -2.5, fontVariant: ["tabular-nums"] }}>
          {formatStrokes(sg.sgPer18)}
        </Text>
        <Text style={{ color: colors.foreground, fontSize: 17, fontWeight: "600" }}>打 / ラウンド</Text>
      </View>
      <Text style={{ color: colors.foreground, fontSize: 17, lineHeight: 26 }}>
        {even
          ? "パッティングはほぼ同じ腕前です"
          : good
            ? `パッティングで1ラウンド約${sg.sgPer18.toFixed(1)}打を稼いでいます`
            : `パッティングで1ラウンド約${(-sg.sgPer18).toFixed(1)}打を失っています`}
      </Text>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 24 }}>
        <Big value={sg.actualPer18.toFixed(1)} label="実際のパット数" />
        <Op>=</Op>
        <Big value={sg.expectedPer18.toFixed(1)} label="距離の難しさ" />
        <Op>{skill >= 0 ? "+" : "−"}</Op>
        <Big value={Math.abs(skill).toFixed(1)} label="腕前の差" color={skill > 0 ? pal.loss : pal.gain} />
      </View>
      <Text style={{ color: colors.muted, fontSize: 13, marginTop: 14, lineHeight: 20 }}>
        「距離の難しさ」は、同じ1st パットの距離から{baselineLabel}が打った場合のパット数。パット数が多くても、アプローチが遠いせいなら腕前の問題ではありません。
      </Text>
    </View>
  );
}

function Big({ value, label, color }: { value: string; label: string; color?: string }) {
  const colors = useColors();
  return (
    <View style={{ alignItems: "center" }}>
      <Text style={{ color: color ?? colors.foreground, fontSize: 28, fontWeight: "700", letterSpacing: -0.6, fontVariant: ["tabular-nums"] }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>{label}</Text>
    </View>
  );
}

function Op({ children }: { children: string }) {
  const colors = useColors();
  return <Text style={{ color: colors.muted, fontSize: 22, marginBottom: 18 }}>{children}</Text>;
}

// ─── 練習の優先順位 ─────────────────────────────────────────────────────────

function PrioritiesCard({ priorities, baselineLabel }: { priorities: ReturnType<typeof practicePriorities>; baselineLabel: string }) {
  const colors = useColors();
  return (
    <Card>
      <SectionTitle title="練習の優先順位" subtitle={`${baselineLabel}と比べて失っている打数が大きい順`} />
      {priorities.length === 0 ? (
        <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 24 }}>
          目立って失っている分野はありません。この調子で記録を続けると、弱点がはっきりしてきます。
        </Text>
      ) : (
        <View>
          {priorities.map((p, i) => (
            <View
              key={p.id}
              style={{
                flexDirection: "row",
                gap: 14,
                paddingTop: i === 0 ? 2 : 16,
                marginTop: i === 0 ? 0 : 16,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: colors.border,
              }}
            >
              <Text
                style={{
                  width: 24,
                  color: colors.muted,
                  fontFamily: SERIF_FONT,
                  fontSize: 20,
                  fontWeight: "700",
                  lineHeight: 28,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {i + 1}
              </Text>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ color: colors.foreground, fontFamily: SERIF_FONT, fontSize: 17, fontWeight: "700", flex: 1 }}>{p.title}</Text>
                  <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
                    {`${p.strokesPer18.toFixed(1)}打/R`}
                  </Text>
                </View>
                <Text style={{ color: colors.muted, fontSize: 14, marginTop: 3 }}>{p.evidence}</Text>
                <Text style={{ color: colors.foreground, fontSize: 15, lineHeight: 24, marginTop: 8 }}>
                  <Text style={{ color: colors.primary, fontWeight: "700" }}>練習　</Text>
                  {p.drill}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

// ─── ロングパット ──────────────────────────────────────────────────────────

function LagCard({ lag }: { lag: ReturnType<typeof lagStats> }) {
  const colors = useColors();
  if (lag.attempts === 0) return null;
  return (
    <Card>
      <SectionTitle title="ロングパットの寄せ（6m以上）" subtitle={`${lag.attempts}回の 1st パット`} />
      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
        <StatTile label="平均の残り" value={lag.avgLeave.toFixed(1)} unit="m" note={`元の距離の${(lag.leaveRatio * 100).toFixed(0)}%`} />
        <StatTile label="1m以内に寄った" value={lag.within1m.toFixed(0)} unit="%" />
        <StatTile label="3パット率" value={lag.threePuttRate.toFixed(0)} unit="%" tone={lag.threePuttRate > 15 ? "bad" : "neutral"} />
      </View>
      {lag.shortRate != null && lag.missRecorded >= 5 && (
        <View style={{ marginTop: 16 }}>
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "700", marginBottom: 8 }}>外れたときの向き（{lag.missRecorded}回）</Text>
          <SplitMeter left={lag.shortRate} right={100 - lag.shortRate} leftLabel="ショート" rightLabel="オーバー" />
          <Note>
            {lag.shortRate >= 60
              ? "ショートが多めです。カップの40cm先に止めるつもりで打つと、入る確率も上がります。"
              : lag.shortRate <= 35
                ? "オーバーが多めです。返しのパットが長く残っていないか、残り距離と合わせて確認しましょう。"
                : "ショートとオーバーのバランスは良好です。"}
          </Note>
        </View>
      )}
      <View style={{ marginTop: 14, gap: 6 }}>
        {lag.byBand.filter((b) => b.attempts > 0).map((b) => (
          <View key={b.band.key} style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: colors.foreground, fontSize: 15 }}>{b.band.label}</Text>
            <Text style={{ color: colors.muted, fontSize: 15, fontVariant: ["tabular-nums"] }}>
              {`残り ${b.avgLeave.toFixed(1)}m ・ 3パット ${b.threePuttRate.toFixed(0)}% ・ ${b.attempts}回`}
            </Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

// ─── ライン別 ──────────────────────────────────────────────────────────────

function LineCard({ lines, miss, chartW, baselineShort }: { lines: ReturnType<typeof lineStats>; miss: ReturnType<typeof missTendency>; chartW: number; baselineShort: string }) {
  const colors = useColors();
  const ud = ["flat", "uphill", "downhill"] as const;
  const lr = ["straight", "left", "right"] as const;
  const total = ud.reduce((s, k) => s + lines.ud[k].putts, 0);
  if (total === 0) return null;
  return (
    <Card>
      <SectionTitle title="ライン別の得意・苦手" subtitle={`7m以内のパットの1打あたり損得（距離の違いは補正済み・${baselineShort}比）`} />
      <LineHeatmap
        width={chartW}
        rows={["平ら", "上り", "下り"]}
        cols={["まっすぐ", "左へ", "右へ"]}
        cells={ud.map((u) => lr.map((l) => ({ value: lines.matrix[u][l].sgPerPutt, n: lines.matrix[u][l].putts })))}
      />
      {miss.recorded >= 5 && (
        <View style={{ marginTop: 16, gap: 6 }}>
          <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "700" }}>1st が外れたときショートした割合</Text>
          {ud.map((k) =>
            miss.byUD[k].recorded > 0 ? (
              <View key={k} style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ color: colors.foreground, fontSize: 15 }}>{{ flat: "平ら", uphill: "上り", downhill: "下り" }[k]}</Text>
                <Text style={{ color: colors.muted, fontSize: 15, fontVariant: ["tabular-nums"] }}>
                  {`${miss.byUD[k].shortRate.toFixed(0)}%（${miss.byUD[k].recorded}回）`}
                </Text>
              </View>
            ) : null,
          )}
        </View>
      )}
      <Note>数字は1回あたりの損得（打）。回数が10回未満のマスは参考程度に見てください。</Note>
    </Card>
  );
}

// ─── 何のパット別 ──────────────────────────────────────────────────────────

function PuttForCard({ stats, gir }: { stats: ReturnType<typeof puttForStats>; gir: ReturnType<typeof puttsPerGir> }) {
  const colors = useColors();
  if (stats.length === 0) return null;
  return (
    <Card first>
      <SectionTitle title="何のパットだったか" subtitle="スコアがかかったパットの決定率" />
      <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        {gir.holes > 0 && <StatTile label="パーオン時" value={gir.avg.toFixed(2)} unit="打" note={`平均・${gir.holes}ホール`} />}
        {stats.find((s) => s.puttFor === "birdie") && (
          <StatTile label="バーディ奪取率" value={stats.find((s) => s.puttFor === "birdie")!.conversion.toFixed(0)} unit="%" note="1パットで成功" />
        )}
        {stats.find((s) => s.puttFor === "par") && (
          <StatTile label="パーセーブ率" value={stats.find((s) => s.puttFor === "par")!.conversion.toFixed(0)} unit="%" note="1パットで成功" />
        )}
      </View>
      <View style={{ flexDirection: "row", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: colors.border }}>
        {["", "回数", "平均距離", "1パット", "3パット"].map((h, i) => (
          <Text key={h || i} style={{ flex: i === 0 ? 1.3 : 1, color: colors.muted, fontSize: 13, fontWeight: "700", textAlign: i === 0 ? "left" : "right" }}>
            {h}
          </Text>
        ))}
      </View>
      {stats.map((s) => (
        <View key={s.puttFor} style={{ flexDirection: "row", paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <Text style={{ flex: 1.3, color: colors.foreground, fontSize: 15, fontWeight: "700" }}>{PUTT_FOR_SHORT[s.puttFor]}</Text>
          {[`${s.holes}`, `${s.avgFirstMeters.toFixed(1)}m`, `${s.conversion.toFixed(0)}%`, `${s.threePuttRate.toFixed(0)}%`].map((v, i) => (
            <Text key={i} style={{ flex: 1, color: colors.foreground, fontSize: 15, textAlign: "right", fontVariant: ["tabular-nums"] }}>
              {v}
            </Text>
          ))}
        </View>
      ))}
    </Card>
  );
}

// ─── 条件別 ────────────────────────────────────────────────────────────────

function ConditionsCard({ groups, chartW }: { groups: { title: string; rows: ReturnType<typeof groupSg> }[]; chartW: number }) {
  const colors = useColors();
  const [open, setOpen] = useState(0);
  const usable = groups.filter((g) => g.rows.length > 0);
  if (usable.length === 0) return null;
  const g = usable[Math.min(open, usable.length - 1)];
  return (
    <Card>
      <SectionTitle title="条件別の比較" subtitle="1ラウンドあたりの損得。1st パットの距離の違いを補正しているので、パター同士も公平に比べられます" />
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        {usable.map((x, i) => (
          <Chip key={x.title} label={x.title} selected={g === x} onPress={() => setOpen(i)} />
        ))}
      </View>
      <DivergingBars width={chartW} rows={g.rows.slice(0, 6).map((r) => ({ label: r.label, value: r.sgPer18 }))} digits={1} />
      <View style={{ marginTop: 8, gap: 4 }}>
        {g.rows.slice(0, 6).map((r) => (
          <Text key={r.label} style={{ color: colors.muted, fontSize: 13 }}>
            {`${r.label}：${r.rounds}ラウンド・${r.puttsPer18.toFixed(1)}パット/R`}
          </Text>
        ))}
      </View>
    </Card>
  );
}

function EmptyState({ onNew }: { onNew: () => void }) {
  const colors = useColors();
  return (
    <Card first style={{ alignItems: "center", paddingVertical: 32 }}>
      <IconSymbol name="chart.bar.fill" size={40} color={colors.muted} />
      <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "600", marginTop: 12 }}>まだ分析できるデータがありません</Text>
      <Text style={{ color: colors.muted, fontSize: 15, textAlign: "center", marginTop: 6, lineHeight: 22 }}>
        パッティングカードに記入してラウンドを記録すると、{"\n"}ここに損得と練習の優先順位が表示されます。
      </Text>
      <Pressable onPress={onNew} style={{ marginTop: 16, backgroundColor: colors.primary, borderRadius: 14, paddingHorizontal: 20, minHeight: 48, justifyContent: "center" }}>
        <Text style={{ color: colors.onPrimary, fontSize: 16, fontWeight: "600" }}>ラウンドを記録する</Text>
      </Pressable>
    </Card>
  );
}
