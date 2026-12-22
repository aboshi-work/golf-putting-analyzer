/** 「見せる相手」まわりの画面で共通の部品 */
import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";

import { ScreenContainer } from "@/components/screen-container";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";

export function SharingPage({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const colors = useColors();
  const { width } = useWindowDimensions();
  return (
    <ScreenContainer edges={["top", "left", "right", "bottom"]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ alignItems: "center", paddingBottom: 40 }}>
        <View style={{ width: Math.min(width, 760) - 48, paddingTop: 8 }}>
          <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="戻る" style={{ width: 44, height: 44, marginLeft: -10, alignItems: "center", justifyContent: "center" }}>
            <IconSymbol name="arrow.left" size={24} color={colors.foreground} />
          </Pressable>
          <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 28, lineHeight: 40, fontWeight: "600", marginTop: 4 }}>
            {title}
          </Text>
          {children}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

export function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => ({ minHeight: 54, borderRadius: 6, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.4 : pressed ? 0.85 : 1 })}
    >
      <Text style={{ color: colors.onPrimary, fontSize: 17, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function TextButton({ label, onPress, danger }: { label: string; onPress: () => void; danger?: boolean }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: danger ? colors.error : colors.primary, fontSize: 16, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

/** 罫線で区切った1行。右側にボタンやスイッチを置く */
export function Row({ title, note, right, last }: { title: string; note?: string; right?: ReactNode; last?: boolean }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16, minHeight: 60, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: last ? 1 : 0, borderColor: colors.border }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 24 }}>{title}</Text>
        {note ? <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 21 }}>{note}</Text> : null}
      </View>
      {right}
    </View>
  );
}

function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      aria-checked={value}
      hitSlop={10}
      style={{ width: 50, height: 30, borderRadius: 15, padding: 3, backgroundColor: value ? colors.primary : colors.muted, alignItems: value ? "flex-end" : "flex-start" }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: colors.background }} />
    </Pressable>
  );
}

/** 見せる範囲。日付は期間の絞り込みに使うので、隠す選択肢は置かない */
export function ScopeRows({ showCourse, showFeel, onChange }: { showCourse: boolean; showFeel: boolean; onChange: (patch: { showCourse?: boolean; showFeel?: boolean }) => void }) {
  const colors = useColors();
  return (
    <View>
      <Row title="分析・ラウンド・グリーンマップ" right={<Text style={{ color: colors.muted, fontSize: 14 }}>いつも見せる</Text>} />
      <Row title="コース名" right={<Toggle label="コース名を見せる" value={showCourse} onChange={(v) => onChange({ showCourse: v })} />} />
      <Row title="メンタルとタッチの記録" right={<Toggle label="メンタルとタッチの記録を見せる" value={showFeel} onChange={(v) => onChange({ showFeel: v })} />} last />
      <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 22, marginTop: 12 }}>
        相手には、あなたの名前とハンディキャップも出ます。メールアドレスと生年月日は出ません。
      </Text>
    </View>
  );
}
