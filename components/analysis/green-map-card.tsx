/**
 * 「グリーンマップ」: 1st パットを打った位置を、カップを中心に真上から見た図に並べる。
 * 色は1色。緑＝1パット、灰＝2パット、黒＝3パット以上（濃い黒が固まる所が苦手な場所）。
 */
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Circle, G, Line, Text as SvgText } from "react-native-svg";

import { MAX_RADIUS_M, OUTCOME_LABEL, RING_METERS, pointXZ, type Outcome } from "@/components/green/green-types";
import { useColors } from "@/hooks/use-colors";
import type { GreenPoint } from "@/lib/putting-stats";
import { useDivergingColors } from "./charts";
import { SectionTitle } from "./ui";

const UD_JA = { flat: "平ら", uphill: "上り", downhill: "下り", up_down: "上→下", down_up: "下→上" } as const;
const LR_JA = { straight: "まっすぐ", left: "左に曲がる", right: "右に曲がる", left_right: "左→右", right_left: "右→左" } as const;
/** 重ねる順。少なくて大事な 3パット以上を一番上に */
const ORDER: Outcome[] = ["two", "one", "three"];

function describe(p: GreenPoint): string {
  const d = new Date(`${p.date}T00:00:00`);
  const line = [p.lineUD ? UD_JA[p.lineUD] : null, p.lineLR ? LR_JA[p.lineLR] : null].filter(Boolean).join("・");
  const result =
    p.outcome === "one"
      ? "1パットで沈めた"
      : `${p.leaveMeters != null ? `${p.leaveMeters}m ${p.missLength === "short" ? "ショート" : p.missLength === "long" ? "オーバー" : "残り"}` : "外れ"} → ${OUTCOME_LABEL[p.outcome]}`;
  return `${d.getMonth() + 1}/${d.getDate()} ${p.holeNumber}番　${p.meters}m${line ? `（${line}）` : ""}　${result}`;
}

export function GreenMapCard({ points, title = "グリーンマップ" }: { points: GreenPoint[]; title?: string }) {
  const colors = useColors();
  const pal = useDivergingColors();
  const [w, setW] = useState(0);
  const [visible, setVisible] = useState<Outcome[]>(["one", "two", "three"]);
  const [selected, setSelected] = useState<GreenPoint | null>(null);
  const counts = useMemo(() => {
    const c = { one: 0, two: 0, three: 0 } as Record<Outcome, number>;
    for (const p of points) c[p.outcome]++;
    return c;
  }, [points]);
  const fill: Record<Outcome, string> = { one: pal.gain, two: pal.lossBar, three: colors.foreground };
  const toggle = (o: Outcome) =>
    setVisible((v) => (v.includes(o) ? (v.length > 1 ? v.filter((x) => x !== o) : v) : [...v, o]));

  const size = Math.min(w, 480);
  const c = size / 2;
  const scale = (c - 22) / (MAX_RADIUS_M + 0.5);
  const xy = (p: GreenPoint) => {
    const { x, z } = pointXZ(p);
    return { x: c + x * scale, y: c + z * scale };
  };
  const dot = points.length > 60 ? 2.8 : 4.2;

  const onPress = (e: { nativeEvent: { locationX: number; locationY: number } }) => {
    const { locationX, locationY } = e.nativeEvent;
    let best: GreenPoint | null = null;
    let dist = 24; // 指で押すので、近くの点なら拾う
    for (const p of points) {
      if (!visible.includes(p.outcome)) continue;
      const q = xy(p);
      const d = Math.hypot(q.x - locationX, q.y - locationY);
      if (d < dist) {
        dist = d;
        best = p;
      }
    }
    setSelected(best);
  };

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <SectionTitle title={title} subtitle="1st パットを打った位置。中心がカップです" />
      {size > 0 && (
        <Pressable
          onPress={onPress}
          accessibilityRole="image"
          accessibilityLabel={`グリーンマップ。1パット${counts.one}回、2パット${counts.two}回、3パット以上${counts.three}回`}
          style={{ width: size, height: size, alignSelf: "center" }}
        >
          <Svg width={size} height={size} pointerEvents="none">
            {RING_METERS.map((m) => (
              <G key={m}>
                <Circle cx={c} cy={c} r={m * scale} stroke={colors.border} strokeWidth={1} fill="none" />
              </G>
            ))}
            <SvgText x={c} y={12} fill={colors.muted} fontSize={12} textAnchor="middle">下りのパット</SvgText>
            <SvgText x={c} y={size - 3} fill={colors.muted} fontSize={12} textAnchor="middle">上りのパット</SvgText>
            {ORDER.filter((o) => visible.includes(o)).flatMap((o) =>
              points
                .filter((p) => p.outcome === o)
                .map((p, i) => {
                  const q = xy(p);
                  return <Circle key={`${o}${i}`} cx={q.x} cy={q.y} r={o === "three" ? dot + 0.6 : dot} fill={fill[o]} stroke={colors.background} strokeWidth={0.8} />;
                }),
            )}
            {/* 距離の目盛り。点に隠れないように上に重ね、地の色で縁取る */}
            {RING_METERS.map((m) =>
              [true, false].map((halo) => (
                <SvgText key={`${m}${halo}`} x={c} y={c - m * scale - 3} textAnchor="middle" fontSize={11} fill={halo ? colors.background : colors.muted} stroke={halo ? colors.background : "none"} strokeWidth={halo ? 4 : 0}>
                  {`${m}m`}
                </SvgText>
              )),
            )}
            {selected && (
              <G>
                <Line x1={xy(selected).x} y1={xy(selected).y} x2={c} y2={c} stroke={colors.foreground} strokeWidth={1} />
                <Circle cx={xy(selected).x} cy={xy(selected).y} r={9} stroke={colors.foreground} strokeWidth={1.5} fill="none" />
              </G>
            )}
            <Circle cx={c} cy={c} r={4.5} fill={colors.background} stroke={colors.foreground} strokeWidth={1.5} />
          </Svg>
        </Pressable>
      )}
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 20, textAlign: "center", marginTop: 6 }}>右側＝左に曲がるライン　左側＝右に曲がるライン</Text>
      <View style={{ flexDirection: "row", marginTop: 12 }}>
        {(["one", "two", "three"] as Outcome[]).map((o) => {
          const on = visible.includes(o);
          return (
            <Pressable
              key={o}
              onPress={() => toggle(o)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, opacity: on ? 1 : 0.4 }}
            >
              <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: fill[o] }} />
              <Text style={{ color: colors.foreground, fontSize: 14, textDecorationLine: on ? "none" : "line-through" }}>{`${o === "three" ? "3パット〜" : OUTCOME_LABEL[o]} ${counts[o]}`}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={{ color: selected ? colors.foreground : colors.muted, fontSize: 15, lineHeight: 23, minHeight: 46, marginTop: 6 }}>
        {selected ? describe(selected) : "点を押すと、そのパットの詳細が出ます"}
      </Text>
    </View>
  );
}
