/**
 * 分析・共通まわりの UI 部品（区切り・見出し・選択・数字）。
 * 色はテーマのトークンだけを使う（ダークモード対応）。
 */
import type { ReactNode } from "react";
import { Pressable, Text, View, type ViewStyle, type TextStyle, useWindowDimensions } from "react-native";

import { NUM_LIGHT, NUM_THIN } from "@/constants/theme";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";

/** 画面の1区切り。箱や影は使わず、上の罫線と余白で区切る */
export function Card({ children, style, first }: { children: ReactNode; style?: ViewStyle; /** 画面の先頭（罫線を引かない） */ first?: boolean }) {
  const colors = useColors();
  return (
    <View style={[{ paddingTop: first ? 4 : 28, paddingBottom: 12, borderTopWidth: first ? 0 : 1, borderTopColor: colors.border }, style]}>{children}</View>
  );
}

export function SectionTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 14, gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text
          accessibilityRole="header"
          style={{
            color: colors.foreground,
            fontSize: 19,
            fontWeight: "600",
          }}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={{ color: colors.muted, fontSize: 14, marginTop: 3, lineHeight: 20 }}>{subtitle}</Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

/** 選択肢の1つ。箱は作らず、選択中を太字と下線で示す */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", marginRight: 12, opacity: pressed ? 0.6 : 1 })}
    >
      <Text
        style={{
          color: selected ? colors.foreground : colors.muted,
          fontSize: 15,
          fontWeight: selected ? "600" : "400",
          lineHeight: 26,
          borderBottomWidth: 1.5,
          borderBottomColor: selected ? colors.foreground : "transparent",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** 横に並んだ切り替え。下の罫線の上に、選択中だけ濃い線を引く */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: "row", gap: 24, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={{ minHeight: 44, justifyContent: "center", marginBottom: -1, borderBottomWidth: 1.5, borderBottomColor: active ? colors.foreground : "transparent" }}
          >
            <Text style={{ color: active ? colors.foreground : colors.muted, fontSize: 15, fontWeight: active ? "600" : "400" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function StatTile({ label, value, unit, note, tone }: { label: string; value: string; unit?: string; note?: string; tone?: "good" | "bad" | "neutral" }) {
  const colors = useColors();
  const color = tone === "good" ? colors.primary : colors.foreground;
  return (
    <View style={{ flex: 1, minWidth: 96, paddingVertical: 4 }}>
      <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "400" }}>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "baseline", marginTop: 4 }}>
        <Text style={{ color, fontSize: 28, letterSpacing: -0.8, ...NUM_LIGHT }}>{value}</Text>
        {unit ? <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "400", marginLeft: 3 }}>{unit}</Text> : null}
      </View>
      {note ? <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>{note}</Text> : null}
    </View>
  );
}

export function Note({ children, icon = "info.circle" }: { children: ReactNode; icon?: "info.circle" | "exclamationmark.triangle.fill" }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 8, marginTop: 12, alignItems: "flex-start" }}>
      {icon === "exclamationmark.triangle.fill" && <IconSymbol name={icon} size={16} color={colors.muted} style={{ marginTop: 2 }} />}
      <Text style={{ color: colors.muted, fontSize: 13, lineHeight: 19, flex: 1 }}>{children}</Text>
    </View>
  );
}

/** 符号付きの打数（+0.4 / −1.2） */
export function formatStrokes(v: number, digits = 1): string {
  const s = Math.abs(v).toFixed(digits);
  if (Number(s) === 0) return (0).toFixed(digits);
  return `${v > 0 ? "+" : "−"}${s}`;
}

/** 画面の主役の数字。幅の狭いスマホでは、右の単位が折り返さない大きさに縮める */
export function useHeroNumber(): TextStyle {
  const { width } = useWindowDimensions();
  const size = width < 380 ? 88 : 112;
  return { fontSize: size, lineHeight: size + 12, letterSpacing: -size / 19, marginLeft: -5, ...NUM_THIN };
}
