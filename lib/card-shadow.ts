// ネイティブアプリらしい柔らかいエレベーション（影）スケール。
import { Platform, type ViewStyle } from "react-native";

function shadow(
  y: number,
  blur: number,
  opacity: number,
  elevation: number,
  color = "#0A1E12",
): ViewStyle {
  return Platform.select({
    ios: {
      shadowColor: color,
      shadowOffset: { width: 0, height: y },
      shadowOpacity: opacity,
      shadowRadius: blur,
    },
    android: { elevation },
    default: {
      boxShadow: `0px ${y}px ${blur}px rgba(10,30,18,${opacity})`,
    } as ViewStyle,
  }) as ViewStyle;
}

/**
 * 影は画面の上に浮く物（タブバー・シート）だけに付ける。
 * カードやボタンは影を付けず、面の色と罫線で区切る（shadowSm / shadowPrimary は空）。
 */
export const shadowSm: ViewStyle = {};
export const shadowPrimary: ViewStyle = {};
/** フローティング要素（タブバー等） */
export const shadowMd = shadow(6, 24, 0.1, 8);
/** モーダル・シート */
export const shadowLg = shadow(14, 34, 0.18, 14);
