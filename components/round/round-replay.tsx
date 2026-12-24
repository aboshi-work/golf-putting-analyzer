/**
 * ラウンドの振り返り。ホールを選ぶと、そのホールのパットをグリーンの上で転がして見せる。
 * 位置は、カードに書いた距離・傾斜・曲がり・短/長から決めた目安（lib/green-geometry.ts）。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Pressable, ScrollView, Text, View } from "react-native";
import { Circle, G, Path, Text as SvgText } from "react-native-svg";

import { formatStrokes } from "@/components/analysis/ui";
import { Ball, ON_TURF, PuttingGreen, RingLabels, SideLabels, greenScale } from "@/components/green/putting-green";
import { NUM_LIGHT } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { puttTrack, type TrackLeg } from "@/lib/green-geometry";
import { hapticLight } from "@/lib/haptics";
import type { HoleObs, PuttObs } from "@/lib/putting-stats";

const PUTT_FOR = { eagle: "イーグルパット", birdie: "バーディパット", par: "パーパット", bogey: "ボギーパット", double_bogey_plus: "ダボ以上のパット" } as const;
const UD = { flat: "平ら", uphill: "上り", downhill: "下り", up_down: "上って下る", down_up: "下って上る" } as const;
const LR = { straight: "まっすぐ", left: "左に曲がる", right: "右に曲がる", left_right: "左から右", right_left: "右から左" } as const;
const BALL = 15;

function lineText(p: PuttObs): string {
  return [p.lineUD ? UD[p.lineUD] : null, p.lineLR ? LR[p.lineLR] : null].filter(Boolean).join("・");
}

function resultText(p: PuttObs): string {
  if (p.holed) return "カップイン";
  const rest = p.leaveMeters != null ? `${p.leaveMeters}m ` : "";
  return p.missLength === "short" ? `${rest}ショート` : p.missLength === "long" ? `${rest}オーバー` : rest ? `${rest}残り` : "外れ";
}

/** 番号の丸が重なったら、少しずつ離す（位置はもともと目安なので、読めることを優先する） */
function spread<T extends { x: number; y: number }>(points: T[], gap: number): T[] {
  const out = points.map((p) => ({ ...p }));
  for (let round = 0; round < 60; round++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const [a, b] = [out[i], out[j]];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d >= gap) continue;
        const [ux, uy] = d > 0.01 ? [(b.x - a.x) / d, (b.y - a.y) / d] : [1, 0];
        const push = (gap - d) / 2;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return out;
}

/** 同じ距離・同じラインのホールが重ならないよう、ホール番号で向きを少しずらす */
const turnOf = (holeNumber: number) => (((holeNumber * 7) % 18) / 17 - 0.5) * 0.55;

export function RoundReplay({ holes, width, initialHole }: { holes: HoleObs[]; width: number; initialHole?: number }) {
  const colors = useColors();
  const items = useMemo(
    () =>
      holes
        .filter((h) => h.firstMeters != null && h.putts.length > 0)
        .sort((a, b) => a.hole.holeNumber - b.hole.holeNumber)
        .map((h) => ({ obs: h, n: h.hole.holeNumber, legs: puttTrack(h.putts, turnOf(h.hole.holeNumber)) })),
    [holes],
  );
  const [picked, setPicked] = useState<number | null>(initialHole ?? null);
  /** 同じホールをもう一度転がすための番号 */
  const [take, setTake] = useState(0);
  const at = items.findIndex((x) => x.n === picked);
  const current = at >= 0 ? items[at] : null;

  const height = Math.min(width, 420);
  const longest = Math.max(...(current ? [current] : items).map((x) => x.obs.firstMeters ?? 0));
  // 選んだホールの長さに合わせて寄る。短いパットも見える大きさにする
  const max = current ? Math.max(4, longest * 1.12) : Math.max(12, longest);
  const rings = (max <= 8 ? [1, 2, 4, 6] : [2, 5, 10, 20]).filter((m) => m < max * 0.92);
  const scale = greenScale(width, height, max);
  if (items.length === 0) return null;
  const markers = current ? [] : spread(items.map((x) => ({ n: x.n, total: x.obs.total, ...scale.toPx(x.legs[0].points[0]) })), 26);

  const choose = (n: number | null) => {
    hapticLight();
    setPicked(n);
    setTake((t) => t + 1);
  };
  const step = (d: 1 | -1) => choose(items[(at + d + items.length) % items.length].n);

  const pressGreen = (e: { nativeEvent: { locationX: number; locationY: number } }) => {
    if (current) return choose(current.n);
    let best: { n: number; d: number } | null = null;
    for (const m of markers) {
      const d = Math.hypot(m.x - e.nativeEvent.locationX, m.y - e.nativeEvent.locationY);
      if (d < 30 && (!best || d < best.d)) best = { n: m.n, d };
    }
    if (best) choose(best.n);
  };

  return (
    <View>
      <Pressable onPress={pressGreen} accessibilityRole="button" accessibilityLabel={current ? `${current.n}番ホールをもう一度転がす` : "ホールを選ぶ"}>
        <View pointerEvents="none">
          <PuttingGreen
            width={width}
            height={height}
            scale={scale}
            rings={rings}
            label={current ? `${current.n}番ホールの${current.obs.total}パットの球筋` : `${items.length}ホールぶんの、1打目を打った位置`}
            overlay={
              <>
                <SideLabels />
                {current && <RollingBall key={`${current.n}-${take}`} legs={current.legs} toPx={scale.toPx} />}
              </>
            }
          >
            {current
              ? current.legs.map((leg, i) => <Track key={i} leg={leg} order={i} toPx={scale.toPx} />)
              : markers.map((m) => {
                  const three = m.total >= 3;
                  const one = m.total === 1;
                  return (
                    <G key={m.n}>
                      <Circle cx={m.x} cy={m.y} r={12} fill={one ? "#FFFFFF" : three ? "#0A0F0C" : "#0E4A34"} stroke="#FFFFFF" strokeOpacity={three ? 0.9 : 0.55} strokeWidth={1.2} />
                      <SvgText x={m.x} y={m.y + 4.5} fontSize={13} fontWeight="600" textAnchor="middle" fill={one ? "#111613" : ON_TURF}>{`${m.n}`}</SvgText>
                    </G>
                  );
                })}
            <RingLabels scale={scale} rings={rings} />
          </PuttingGreen>
        </View>
      </Pressable>

      <HoleStrip items={items.map((x) => ({ n: x.n, total: x.obs.total }))} picked={current?.n ?? null} onPick={choose} />

      <View style={{ paddingHorizontal: 24, minHeight: 132 }} accessibilityLiveRegion="polite">
        {current ? (
          <>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "600" }}>{`${current.n}番　${current.obs.total}パット`}</Text>
                <Text style={{ color: colors.muted, fontSize: 14, marginTop: 2 }}>
                  {[current.obs.puttFor ? PUTT_FOR[current.obs.puttFor] : null, current.obs.sg != null ? `損得 ${formatStrokes(current.obs.sg, 2)}打` : null].filter(Boolean).join("・")}
                </Text>
              </View>
              <TextButton label="前" hint="前のホール" onPress={() => step(-1)} />
              <TextButton label="次" hint="次のホール" onPress={() => step(1)} />
            </View>
            <View style={{ marginTop: 8 }}>
              {current.obs.putts.map((p, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "baseline", gap: 10, minHeight: 32 }}>
                  <Text style={{ color: colors.foreground, fontSize: 21, letterSpacing: -0.5, width: 62, ...NUM_LIGHT }}>{`${p.meters}m`}</Text>
                  <Text style={{ flex: 1, color: colors.muted, fontSize: 15 }}>{lineText(p)}</Text>
                  <Text style={{ color: colors.foreground, fontSize: 15 }}>{resultText(p)}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <>
            <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 25, marginTop: 8 }}>番号を押すと、そのホールのパットが転がります。</Text>
            <View style={{ flexDirection: "row", gap: 18, marginTop: 8 }}>
              <Key fill="#FFFFFF" label="1パット" />
              <Key fill="#0E4A34" label="2パット" />
              <Key fill="#0A0F0C" label="3パット以上" />
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const PUTT_COLOR = ["#FFFFFF", "#FFE3A3", "#FFB98A"];

function Track({ leg, order, toPx }: { leg: TrackLeg; order: number; toPx: (p: { x: number; y: number }) => { x: number; y: number } }) {
  const pts = leg.points.map(toPx);
  const color = PUTT_COLOR[Math.min(order, 2)];
  return (
    <G>
      <Path d={pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")} stroke={color} strokeWidth={2.4} strokeOpacity={0.9} strokeLinecap="round" fill="none" />
      <Circle cx={pts[0].x} cy={pts[0].y} r={5} fill={color} stroke="#08110C" strokeOpacity={0.5} strokeWidth={1} />
    </G>
  );
}

/** 打つ → 減速して止まる を、打数ぶん続ける。「視差効果を減らす」の端末では、最後の位置に置くだけ */
function RollingBall({ legs, toPx }: { legs: TrackLeg[]; toPx: (p: { x: number; y: number }) => { x: number; y: number } }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    let alive = true;
    const rolls = legs.flatMap((leg, i) => {
      const a = leg.points[0];
      const b = leg.points[leg.points.length - 1];
      const meters = Math.hypot(a.x - b.x, a.y - b.y);
      return [
        Animated.delay(i === 0 ? 350 : 420),
        Animated.timing(progress, { toValue: i + 1, duration: Math.min(2400, 650 + meters * 150), easing: Easing.out(Easing.quad), useNativeDriver: false }),
      ];
    });
    const run = Animated.sequence(rolls);
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!alive) return;
        if (reduce) progress.setValue(legs.length);
        else run.start();
      });
    return () => {
      alive = false;
      run.stop();
    };
  }, [legs, progress]);

  const inputRange: number[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  legs.forEach((leg, i) =>
    leg.points.forEach((pt, k) => {
      if (i > 0 && k === 0) return; // 前の1打の終わりと同じ位置
      const p = toPx(pt);
      inputRange.push(i + k / (leg.points.length - 1));
      xs.push(p.x - BALL);
      ys.push(p.y - BALL);
    }),
  );
  const n = legs.length;
  const holed = legs[n - 1].holed;
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        opacity: holed ? progress.interpolate({ inputRange: [0, n - 0.02, n], outputRange: [1, 1, 0] }) : 1,
        transform: [{ translateX: progress.interpolate({ inputRange, outputRange: xs }) }, { translateY: progress.interpolate({ inputRange, outputRange: ys }) }],
      }}
    >
      <Ball size={BALL} />
    </Animated.View>
  );
}

function HoleStrip({ items, picked, onPick }: { items: { n: number; total: number }[]; picked: number | null; onPick: (n: number | null) => void }) {
  const colors = useColors();
  const ref = useRef<ScrollView>(null);
  useEffect(() => {
    const i = items.findIndex((x) => x.n === picked);
    if (i >= 0) ref.current?.scrollTo({ x: Math.max(0, (i - 2) * 46), animated: true });
  }, [picked, items]);
  const cell = (key: string, active: boolean, main: string, sub: string, label: string, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: active }} style={{ minWidth: 46, minHeight: 58, alignItems: "center", justifyContent: "center", borderBottomWidth: 2, borderBottomColor: active ? colors.foreground : "transparent" }}>
      <Text style={{ color: active ? colors.foreground : colors.muted, fontSize: 13, fontWeight: active ? "600" : "400" }}>{main}</Text>
      <Text style={{ color: colors.foreground, fontSize: 20, lineHeight: 26, ...NUM_LIGHT }}>{sub}</Text>
    </Pressable>
  );
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14 }}>
        {cell("all", picked == null, "全部", `${items.reduce((s, x) => s + x.total, 0)}`, "全ホールを表示", () => onPick(null))}
        {items.map((x) => cell(`${x.n}`, picked === x.n, `${x.n}番`, `${x.total}`, `${x.n}番ホール、${x.total}パット`, () => onPick(x.n)))}
      </ScrollView>
    </View>
  );
}

function TextButton({ label, hint, onPress }: { label: string; hint: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={hint} style={({ pressed }) => ({ minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.5 : 1 })}>
      <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

function Key({ fill, label }: { fill: string; label: string }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: fill, borderWidth: 1, borderColor: colors.muted }} />
      <Text style={{ color: colors.muted, fontSize: 14 }}>{label}</Text>
    </View>
  );
}
