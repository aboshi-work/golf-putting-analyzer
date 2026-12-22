/** スタート画面と起動画面で共通の題字。空の部分を少し暗くして、白い文字を読みやすくする */
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { ON_GREEN, SCENE_SHADE, SKY_SHADE } from "./golf-hero-shared";

export function StartTitle({
  width,
  height,
  title = "パッティング分析",
  subtitle = "カードに書いて、撮るだけ。",
}: {
  width: number;
  height: number;
  title?: string;
  subtitle?: string;
}) {
  const insets = useSafeAreaInsets();
  const top = Math.max(insets.top, 16) + 24;
  const twoLines = title.includes("\n");
  // 文字の高さは画面によらず同じなので、空の影は割合ではなく題字からの距離で決める
  const at = (y: number) => (top + y + (twoLines ? 28 : 0)) / Math.max(1, height);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: "absolute" }}>
        <Defs>
          <LinearGradient id="startShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={SKY_SHADE} stopOpacity={0.82} />
            <Stop offset={at(50)} stopColor={SKY_SHADE} stopOpacity={0.72} />
            <Stop offset={at(85)} stopColor={SKY_SHADE} stopOpacity={0.62} />
            <Stop offset={at(200)} stopColor={SKY_SHADE} stopOpacity={0} />
            <Stop offset={0.66} stopColor={SCENE_SHADE} stopOpacity={0} />
            <Stop offset={0.84} stopColor={SCENE_SHADE} stopOpacity={0.6} />
            <Stop offset={1} stopColor={SCENE_SHADE} stopOpacity={0.86} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#startShade)" />
      </Svg>
      <View style={{ width: Math.min(width, 440), alignSelf: "center", paddingHorizontal: 24, paddingTop: top }}>
        <Text accessibilityRole="header" style={{ color: ON_GREEN, fontSize: twoLines ? 27 : 34, fontWeight: "600", lineHeight: twoLines ? 37 : 46 }}>{title}</Text>
        <Text style={{ color: ON_GREEN, fontSize: 16, lineHeight: 26, marginTop: 4 }}>{subtitle}</Text>
      </View>
    </View>
  );
}
