/**
 * グリーンのどこから打つと得意か・苦手か。8方向（傾斜×曲がり）×3つの距離帯に分け、
 * 明るい場所＝得、暗い場所＝損で見せる。場所を押すと、その内訳が出る。
 */
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { G, Path, Text as SvgText } from "react-native-svg";

import { ON_TURF, PuttingGreen, RingLabels, SideLabels, greenScale, pressPoint, type GreenScale } from "@/components/green/putting-green";
import { NUM_LIGHT } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { ratioOfMeters, sectorOfAngle } from "@/lib/green-geometry";
import { SG_BANDS, zoneExtremes, type GreenZone } from "@/lib/putting-stats";
import { Card, SectionTitle, formatStrokes } from "./ui";

const MAX_M = 18;
const RINGS = [2, 6];
const HALF = Math.PI / 8;
const BAND_SHORT: Record<string, string> = { short: "2m以内", mid: "2〜6m", long: "6m以上" };

/** 扇形の1区画。a は手前が 0、右回りに + */
function zonePath(s: GreenScale, zone: GreenZone): string {
  const r0 = ratioOfMeters(zone.band.min, MAX_M) * s.radius;
  const r1 = Number.isFinite(zone.band.max) ? ratioOfMeters(zone.band.max, MAX_M) * s.radius : s.radius;
  const at = (r: number, a: number) => `${s.cx + Math.sin(a) * r},${s.cy + Math.cos(a) * r}`;
  const [a0, a1] = [zone.sector.angle - HALF, zone.sector.angle + HALF];
  return `M${at(r0, a0)} L${at(r1, a0)} A${r1},${r1} 0 0 0 ${at(r1, a1)} L${at(r0, a1)} A${r0},${r0} 0 0 1 ${at(r0, a0)} Z`;
}

export function GreenZoneCard({ zones, width, baselineShort }: { zones: GreenZone[]; width: number; baselineShort: string }) {
  const colors = useColors();
  const { worst, best } = useMemo(() => zoneExtremes(zones), [zones]);
  const [picked, setPicked] = useState<string | null>(null);
  const size = Math.min(width, 460);
  const scale = greenScale(size, size, MAX_M);
  const maxAbs = Math.max(0.05, ...zones.map((z) => Math.abs(z.sgPer18)));
  const selected = zones.find((z) => z.key === picked) ?? worst ?? best;
  if (zones.every((z) => z.putts === 0)) return null;

  const onPress = (e: { nativeEvent: object }) => {
    const pos = pressPoint(e);
    if (!Number.isFinite(pos.x + pos.y)) return; // キーボードで押したときは位置が無い
    const spot = scale.toSpot(pos.x, pos.y);
    const band = SG_BANDS.find((b) => spot.meters >= b.min && spot.meters < b.max)!;
    setPicked(zones.find((z) => z.sector === sectorOfAngle(spot.angle) && z.band === band)!.key);
  };

  const tag = (zone: GreenZone, text: string) => {
    const mid = zone.band.key === "short" ? 1.1 : zone.band.key === "mid" ? 3.8 : 11;
    const p = scale.toPx({ x: Math.sin(zone.sector.angle) * mid, y: Math.cos(zone.sector.angle) * mid });
    return (
      <SvgText x={p.x} y={p.y + 5} fontSize={14} fontWeight="600" textAnchor="middle" fill={ON_TURF}>
        {text}
      </SvgText>
    );
  };

  return (
    <Card>
      <SectionTitle title="得意な場所、苦手な場所" subtitle={`どこから打ったかで分けた損得（${baselineShort}比）。明るい＝得、暗い＝損`} />
      <Pressable onPress={onPress} style={{ width: size, height: size, alignSelf: "center" }}>
        <View pointerEvents="none">
          <PuttingGreen
            width={size}
            height={size}
            scale={scale}
            rings={[...RINGS, MAX_M]}
            label={`グリーンの得意・苦手。${worst ? `苦手は${BAND_SHORT[worst.band.key]}の${worst.sector.label}。` : ""}${best ? `得意は${BAND_SHORT[best.band.key]}の${best.sector.label}。` : ""}`}
            overlay={<SideLabels />}
          >
            {zones.map((z) => {
              const strength = z.putts > 0 ? Math.min(1, Math.abs(z.sgPer18) / maxAbs) : 0;
              return <Path key={z.key} d={zonePath(scale, z)} fill={z.sgPer18 >= 0 ? "#F3F8D8" : "#050B07"} fillOpacity={strength * (z.sgPer18 >= 0 ? 0.5 : 0.7)} stroke={ON_TURF} strokeOpacity={0.14} strokeWidth={0.8} />;
            })}
            {selected && <Path d={zonePath(scale, selected)} fill="none" stroke={ON_TURF} strokeWidth={2} />}
            <G>
              {worst && tag(worst, "苦手")}
              {best && tag(best, "得意")}
            </G>
            <RingLabels scale={scale} rings={RINGS} />
          </PuttingGreen>
        </View>
      </Pressable>
      {selected ? (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12, marginTop: 14, minHeight: 74 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "600", lineHeight: 26 }}>{selected.sector.label}</Text>
            <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 2 }}>
              {selected.putts === 0 ? `${BAND_SHORT[selected.band.key]}・まだ記録がありません` : `${BAND_SHORT[selected.band.key]}・${selected.putts}回打って${selected.makes}回成功${selected.putts < 8 ? "（回数が少ないので参考）" : ""}`}
            </Text>
          </View>
          {selected.putts > 0 && (
            <View style={{ alignItems: "flex-end" }}>
              <Text style={{ color: colors.foreground, fontSize: 32, letterSpacing: -1, lineHeight: 38, ...NUM_LIGHT }}>{formatStrokes(selected.sgPer18, 2)}</Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>打 / ラウンド</Text>
            </View>
          )}
        </View>
      ) : (
        <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 14 }}>場所を押すと内訳が出ます。得意・苦手は、同じ場所から8回打つと表示されます。</Text>
      )}
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 20 }}>位置は、カードの傾斜と曲がりから決めた目安です。</Text>
    </Card>
  );
}
