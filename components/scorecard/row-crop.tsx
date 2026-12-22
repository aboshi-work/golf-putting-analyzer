/**
 * 補正済みのカード画像から、1ホールぶん（列見出し＋2段）だけを切り抜いて見せる。
 * 読み取り結果を直すとき、画像と欄をスクロールで行き来しなくて済むようにする。
 */
import { Image, View } from "react-native";

import { useColors } from "@/hooks/use-colors";
import { CARD_H, CARD_W, HEADER_BANDS, ROWS, TABLE_X0, TABLE_X1, type MmRect } from "@/lib/scorecard/layout";

export function RowCrop({ uri, index, width, label }: { uri: string; index: number; width: number; label: string }) {
  const colors = useColors();
  const row = ROWS[index];
  const head = HEADER_BANDS[row.face];
  const x = TABLE_X0 - 0.5;
  const w = TABLE_X1 - TABLE_X0 + 1;
  const scale = width / w; // 1mm あたりの表示サイズ
  const strip = (r: MmRect) => (
    <View style={{ width, height: r.h * scale, overflow: "hidden" }}>
      <Image
        source={{ uri }}
        style={{ position: "absolute", left: -r.x * scale, top: -r.y * scale, width: CARD_W * scale, height: CARD_H * scale }}
        resizeMode="stretch"
      />
    </View>
  );
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width, borderRadius: 8, overflow: "hidden", borderWidth: 1, borderColor: colors.border, backgroundColor: "#FFFFFF" }}
    >
      {strip({ x, y: head.groupY, w, h: head.groupH + head.optionH })}
      {strip({ x, y: row.band.y - 0.6, w, h: row.band.h + 1.2 })}
    </View>
  );
}
