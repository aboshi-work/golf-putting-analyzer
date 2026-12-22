/** ラウンド一覧の1行（ホームの「最近のラウンド」と履歴で共通）。日付・コース・パット数・損得を1〜2行で見せる */
import { Pressable, Text, View } from "react-native";

import { useDivergingColors } from "@/components/analysis/charts";
import { formatStrokes } from "@/components/analysis/ui";
import { useColors } from "@/hooks/use-colors";
import type { roundSgSeries } from "@/lib/putting-stats";
import type { Round } from "@/lib/types";

export function RoundRow({
  round,
  sg,
  meta,
  onPress,
}: {
  round: Round;
  sg: ReturnType<typeof roundSgSeries>[number] | undefined;
  /** 2行目の後ろに足す情報（天気・芝など） */
  meta?: string;
  onPress: () => void;
}) {
  const colors = useColors();
  const pal = useDivergingColors();
  const d = new Date(`${round.date.split("T")[0]}T00:00:00`);
  const played = round.holes.filter((h) => h.totalPutts > 0).length;
  const summary = sg
    ? `${sg.putts}パット${sg.holes < 18 ? `（${sg.holes}H）` : ""}・3パット${sg.threePutts}回`
    : played > 0
      ? `${round.totalPutts}パット（${played}H）`
      : "未入力";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        minHeight: 72,
        paddingVertical: 12,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ width: 44, color: colors.muted, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
        {`${d.getMonth() + 1}/${d.getDate()}`}
      </Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: "600", lineHeight: 23 }}>
          {round.courseName}
        </Text>
        <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, marginTop: 2, lineHeight: 19 }}>
          {summary}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
            {meta}
          </Text>
        ) : null}
      </View>
      {sg ? (
        <Text
          accessibilityLabel={`損得 ${formatStrokes(sg.sgPer18)}打`}
          style={{ minWidth: 56, textAlign: "right", color: sg.sgPer18 >= 0 ? pal.gain : pal.loss, fontSize: 22, fontWeight: "700", letterSpacing: -0.4, fontVariant: ["tabular-nums"] }}
        >
          {formatStrokes(sg.sgPer18)}
        </Text>
      ) : null}
    </Pressable>
  );
}
