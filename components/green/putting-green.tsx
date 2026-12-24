/**
 * 真上から見たグリーン。記録・振り返り・分析の図の下地に使う。
 * 芝は Blender で描いた絵（scripts/hero/green-top.py）。カップ・距離の輪・ボールはこの上に重ねる。
 */
import { Image } from "expo-image";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, Ellipse, G, Path, RadialGradient, Rect, Stop, Text as SvgText } from "react-native-svg";

import { metersOfRatio, ratioOfMeters, type GreenSpot, type GreenXY } from "@/lib/green-geometry";

const TURF = require("@/assets/images/green-top.webp");
/** 芝の上の文字と線。絵の明るさは表示モードで変わらないので、テーマの色は使わない */
export const ON_TURF = "#FFFFFF";
const TURF_SHADE = "#08110C";

export type GreenScale = {
  cx: number;
  cy: number;
  /** いちばん外の輪の半径（px） */
  radius: number;
  max: number;
  /** カップからの位置（m）→ 画面の位置（px） */
  toPx: (p: GreenXY) => { x: number; y: number };
  /** 画面の位置（px）→ カップからの位置 */
  toSpot: (px: number, py: number) => GreenSpot;
};

export function greenScale(width: number, height: number, max: number): GreenScale {
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) / 2 - 26;
  return {
    cx,
    cy,
    radius,
    max,
    toPx: ({ x, y }) => {
      const m = Math.hypot(x, y);
      if (m === 0) return { x: cx, y: cy };
      const r = (ratioOfMeters(m, max) * radius) / m;
      return { x: cx + x * r, y: cy + y * r };
    },
    toSpot: (px, py) => {
      const dx = px - cx;
      const dy = py - cy;
      return { meters: metersOfRatio(Math.hypot(dx, dy) / radius, max), angle: Math.atan2(dx, dy) };
    },
  };
}

export function PuttingGreen({
  width,
  height,
  scale,
  rings,
  children,
  overlay,
  label,
}: {
  width: number;
  height: number;
  scale: GreenScale;
  /** 距離の輪（m） */
  rings: number[];
  /** 芝の上に重ねる図（svg） */
  children?: ReactNode;
  /** 図の上に重ねる文字など（View） */
  overlay?: ReactNode;
  label: string;
}) {
  const side = Math.max(width, height);
  return (
    <View accessibilityRole="image" accessibilityLabel={label} style={{ width, height, overflow: "hidden", backgroundColor: "#4C6A30" }}>
      <Image source={TURF} style={{ position: "absolute", width: side, height: side, left: (width - side) / 2, top: (height - side) / 2 }} contentFit="cover" />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
        <Rect width={width} height={height} fill={TURF_SHADE} opacity={0.16} />
        {rings.map((m) => (
          <Circle key={m} cx={scale.cx} cy={scale.cy} r={ratioOfMeters(m, scale.max) * scale.radius} stroke={ON_TURF} strokeOpacity={0.34} strokeWidth={1} fill="none" />
        ))}
        {children}
        <Pin x={scale.cx} y={scale.cy} />
      </Svg>
      {overlay ? <View pointerEvents="none" style={StyleSheet.absoluteFill}>{overlay}</View> : null}
    </View>
  );
}

/** Pressable を押した位置（部品の左上から）。Web のクリックには locationX が無く、offsetX で届く */
export function pressPoint(e: { nativeEvent: object }): { x: number; y: number } {
  const n = e.nativeEvent as { locationX?: number; locationY?: number; offsetX?: number; offsetY?: number };
  return { x: n.locationX ?? n.offsetX ?? NaN, y: n.locationY ?? n.offsetY ?? NaN };
}

/** 距離の輪の目盛り。球筋や点より上に重ねる */
export function RingLabels({ scale, rings, below }: { scale: GreenScale; rings: number[]; /** 左上に数字を出す画面では、左下の斜めに置く */ below?: boolean }) {
  const a = -Math.PI * (below ? 0.3 : 0.62); // 線の集まる縦横を避けて、左の斜めに置く
  return (
    <G>
      {rings.map((m, k) => {
        const r = ratioOfMeters(m, scale.max) * scale.radius;
        // 小さいグリーンでは文字どうしが重なるので、外側から1つおきに出す
        if (scale.radius < 120 && (rings.length - 1 - k) % 2 === 1) return null;
        const x = scale.cx + Math.sin(a) * r;
        const y = scale.cy + Math.cos(a) * r + 4;
        return (
          <G key={m}>
            <SvgText x={x} y={y} fontSize={12} fontWeight="600" textAnchor="middle" fill={TURF_SHADE} stroke={TURF_SHADE} strokeWidth={3} strokeOpacity={0.55}>{`${m}m`}</SvgText>
            <SvgText x={x} y={y} fontSize={12} fontWeight="600" textAnchor="middle" fill={ON_TURF}>{`${m}m`}</SvgText>
          </G>
        );
      })}
    </G>
  );
}

/** カップと旗。旗の影は芝の絵の太陽（左上）に合わせて右下に落とす */
function Pin({ x, y }: { x: number; y: number }) {
  return (
    <G>
      <Path d={`M${x},${y} L${x + 17},${y + 10}`} stroke={TURF_SHADE} strokeOpacity={0.35} strokeWidth={2} />
      <Circle cx={x} cy={y} r={5.5} fill="#0A0F0C" stroke="#EDEFEA" strokeWidth={1.4} />
      <Path d={`M${x},${y} L${x + 3},${y - 25}`} stroke="#F4F2EA" strokeWidth={1.8} strokeLinecap="round" />
      <Path d={`M${x + 3},${y - 25} Q${x + 11},${y - 26} ${x + 18},${y - 20} Q${x + 10},${y - 18} ${x + 4},${y - 14} Z`} fill="#B4231F" />
    </G>
  );
}

/** ボール（影つき）。Animated.View に載せて動かせるよう、単独の小さな図にしている */
export function Ball({ size = 16 }: { size?: number }) {
  return (
    <Svg width={size * 2} height={size * 2} pointerEvents="none">
      <Defs>
        <RadialGradient id="ballShade" cx="36%" cy="32%" r="75%">
          <Stop offset={0} stopColor="#FFFFFF" />
          <Stop offset={0.62} stopColor="#EEF0EC" />
          <Stop offset={1} stopColor="#A9AFA6" />
        </RadialGradient>
      </Defs>
      <Ellipse cx={size * 1.24} cy={size * 1.2} rx={size * 0.6} ry={size * 0.46} fill={TURF_SHADE} opacity={0.45} />
      <Circle cx={size} cy={size} r={size / 2} fill="url(#ballShade)" />
    </Svg>
  );
}

/** グリーンの四方に、そこから打つとどんなラインかを書く */
export function SideLabels() {
  const base = { position: "absolute", color: ON_TURF, fontSize: 13, fontWeight: "600", textShadowColor: "rgba(8,17,12,0.8)", textShadowRadius: 4 } as const;
  return (
    <>
      <Text style={{ ...base, top: 5, left: 0, right: 0, textAlign: "center" }}>下り</Text>
      <Text style={{ ...base, bottom: 5, left: 0, right: 0, textAlign: "center" }}>上り</Text>
      <Text style={{ ...base, left: 6, top: "50%", marginTop: -20, width: 15, lineHeight: 15, textAlign: "center" }}>{"右\nへ"}</Text>
      <Text style={{ ...base, right: 6, top: "50%", marginTop: -20, width: 15, lineHeight: 15, textAlign: "center" }}>{"左\nへ"}</Text>
    </>
  );
}
