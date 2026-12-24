/**
 * グリーンの上にボールを置いて、距離とラインを一度に入れる。
 * 押すか、なぞって動かす。離すと、記録する刻みと8方向に吸い付く。
 */
import { useRef, useState } from "react";
import { Text, View, type GestureResponderEvent } from "react-native";
import { Line } from "react-native-svg";

import { NUM_LIGHT } from "@/constants/theme";
import { angleOfLine, sectorOfAngle, snapMeters, spotXY, type GreenSpot } from "@/lib/green-geometry";
import { hapticLight } from "@/lib/haptics";
import type { PuttEntry } from "@/lib/putting";
import { Ball, ON_TURF, PuttingGreen, RingLabels, SideLabels, greenScale } from "./putting-green";

const BALL = 20;
const UD = { flat: "平ら", uphill: "上り", downhill: "下り", up_down: "上って下る", down_up: "下って上る" } as const;
const LR = { straight: "まっすぐ", left: "左に曲がる", right: "右に曲がる", left_right: "左→右", right_left: "右→左" } as const;

export function BallPad({
  width,
  stroke,
  putt,
  onPlace,
}: {
  width: number;
  /** 何打目か（1〜3）。2打目からは近いので、寄った縮尺にする */
  stroke: number;
  putt: PuttEntry;
  onPlace: (meters: number, line: Pick<PuttEntry, "lineUD" | "lineLR">) => void;
}) {
  const height = Math.min(width > 600 ? 400 : 300, Math.round(width * 0.78));
  const max = stroke === 1 ? 20 : 6;
  const rings = stroke === 1 ? [2, 5, 10, 20] : [0.5, 1.5, 3, 6];
  const scale = greenScale(width, height, max);
  const [drag, setDrag] = useState<GreenSpot | null>(null);
  const origin = useRef({ x: 0, y: 0 });

  // カードの 3rd にはラインの欄が無い
  const hasLine = stroke < 3;
  const shown: GreenSpot | null = drag ?? (putt.meters != null ? { meters: Math.min(putt.meters, max), angle: angleOfLine(putt.lineUD, putt.lineLR) ?? 0 } : null);
  const meters = drag ? snapMeters(drag.meters, stroke) : putt.meters;
  const line = drag && hasLine ? sectorOfAngle(drag.angle).label : [putt.lineUD ? UD[putt.lineUD] : null, putt.lineLR ? LR[putt.lineLR] : null].filter(Boolean).join("・");

  const spotAt = (e: GestureResponderEvent) => scale.toSpot(e.nativeEvent.pageX - origin.current.x, e.nativeEvent.pageY - origin.current.y);
  const release = (e: GestureResponderEvent) => {
    const spot = spotAt(e);
    const { ud, lr } = sectorOfAngle(spot.angle);
    hapticLight();
    setDrag(null);
    onPlace(snapMeters(spot.meters, stroke), { lineUD: ud, lineLR: lr });
  };
  const at = shown ? scale.toPx(spotXY(shown)) : null;

  return (
    <View
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        origin.current = { x: e.nativeEvent.pageX - e.nativeEvent.locationX, y: e.nativeEvent.pageY - e.nativeEvent.locationY };
        setDrag(spotAt(e));
      }}
      onResponderMove={(e) => setDrag(spotAt(e))}
      onResponderRelease={release}
      onResponderTerminate={() => setDrag(null)}
      // 指でなぞる間に、画面が一緒にスクロールしないようにする（Web）
      style={[{ width, height }, { touchAction: "none", cursor: "pointer", userSelect: "none" } as object]}
    >
      <View pointerEvents="none">
        <PuttingGreen
          width={width}
          height={height}
          scale={scale}
          rings={rings}
          label={meters != null ? `ボールの位置 ${meters}m ${line}` : "ボールを置く場所"}
          overlay={
            <>
              <SideLabels />
              <View style={{ position: "absolute", left: 16, top: 8 }}>
                {meters != null ? (
                  <>
                    <View style={{ flexDirection: "row", alignItems: "baseline" }}>
                      <Text style={{ color: ON_TURF, fontSize: 46, lineHeight: 52, letterSpacing: -2, ...shadow, ...NUM_LIGHT }}>{`${meters}`}</Text>
                      <Text style={{ color: ON_TURF, fontSize: 17, marginLeft: 3, ...shadow }}>m</Text>
                    </View>
                    {line ? <Text style={{ color: ON_TURF, fontSize: 14, fontWeight: "600", ...shadow }}>{line}</Text> : null}
                  </>
                ) : (
                  <Text style={{ color: ON_TURF, fontSize: 16, fontWeight: "600", lineHeight: 24, marginTop: 6, ...shadow }}>{"打った場所を\n押す"}</Text>
                )}
              </View>
              {at && (
                <View style={{ position: "absolute", left: at.x - BALL, top: at.y - BALL }}>
                  <Ball size={BALL} />
                </View>
              )}
            </>
          }
        >
          {at && <Line x1={at.x} y1={at.y} x2={scale.cx} y2={scale.cy} stroke={ON_TURF} strokeOpacity={0.85} strokeWidth={1.6} strokeDasharray="2 5" strokeLinecap="round" />}
          <RingLabels scale={scale} rings={rings} />
        </PuttingGreen>
      </View>
    </View>
  );
}

const shadow = { textShadowColor: "rgba(8,17,12,0.75)", textShadowRadius: 6 } as const;
