/** ラウンド一覧の1行（ホームの「最近のラウンド」と履歴で共通）。日付・コース・パット数・損得を1〜2行で見せる */
import { Pressable, Text, View } from "react-native";

import { useDivergingColors } from "@/components/analysis/charts";
import { formatStrokes } from "@/components/analysis/ui";
import { NUM_LIGHT } from "@/constants/theme";
import { useColors } from "@/hooks/use-colors";
import { roundSgDisplay, type roundSgSeries } from "@/lib/putting-stats";
import type { Round } from "@/lib/types";

export function RoundRow({
  round,
  sg,
  meta,
  compact,
  onPress,
}: {
  round: Round;
  sg: ReturnType<typeof roundSgSeries>[number] | undefined;
  /** 2行目の後ろに足す情報（天気・芝など） */
  meta?: string;
  /** 日付・コース・損得だけの1行（ホーム） */
  compact?: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  const pal = useDivergingColors();
  const d = new Date(`${round.date.split("T")[0]}T00:00:00`);
  const played = round.holes.filter((h) => h.totalPutts > 0).length;
  const shown = sg ? roundSgDisplay(sg.sgPer18, sg.holes).value : 0;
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
        minHeight: compact ? 54 : 72,
        paddingVertical: compact ? 10 : 14,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text style={{ width: 44, color: colors.muted, fontSize: 14, fontVariant: ["tabular-nums"] }}>
        {`${d.getMonth() + 1}/${d.getDate()}`}
      </Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, lineHeight: 24 }}>
          {round.courseName || "コース名は非公開"}
        </Text>
        {!compact || !sg ? (
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, marginTop: 2, lineHeight: 19 }}>
            {summary}
          </Text>
        ) : null}
        {meta ? (
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, lineHeight: 19 }}>
            {meta}
          </Text>
        ) : null}
      </View>
      {sg ? (
        <Text
          accessibilityLabel={`損得 ${formatStrokes(shown)}打`}
          style={{ minWidth: 56, textAlign: "right", color: sg.sgPer18 >= 0 ? pal.gain : pal.loss, fontSize: 23, letterSpacing: -0.6, ...NUM_LIGHT }}
        >
          {formatStrokes(shown)}
        </Text>
      ) : null}
    </Pressable>
  );
}
