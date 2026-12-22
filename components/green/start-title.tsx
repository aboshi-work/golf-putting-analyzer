/** スタート画面と起動画面で共通の題字。空の部分を少し暗くして、白い文字を読みやすくする */
import { Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { DEEP_GREEN, ON_GREEN } from "./golf-hero-shared";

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
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height }}>
      <Svg width={width} height={height} style={{ position: "absolute" }}>
        <Defs>
          <LinearGradient id="startShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={DEEP_GREEN} stopOpacity={0.86} />
            <Stop offset={0.17} stopColor={DEEP_GREEN} stopOpacity={0.3} />
            <Stop offset={0.28} stopColor={DEEP_GREEN} stopOpacity={0} />
            <Stop offset={0.7} stopColor={DEEP_GREEN} stopOpacity={0} />
            <Stop offset={0.86} stopColor={DEEP_GREEN} stopOpacity={0.82} />
            <Stop offset={1} stopColor={DEEP_GREEN} stopOpacity={0.96} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height} fill="url(#startShade)" />
      </Svg>
      <View style={{ width: Math.min(width, 440), alignSelf: "center", paddingHorizontal: 24, paddingTop: Math.max(insets.top, 16) + 24 }}>
        <Text accessibilityRole="header" style={{ color: ON_GREEN, fontSize: title.includes("\n") ? 27 : 34, fontWeight: "600", lineHeight: title.includes("\n") ? 37 : 46 }}>{title}</Text>
        <Text style={{ color: ON_GREEN, fontSize: 16, lineHeight: 26, marginTop: 4 }}>{subtitle}</Text>
      </View>
    </View>
  );
}
