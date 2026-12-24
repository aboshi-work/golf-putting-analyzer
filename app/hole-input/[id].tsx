/**
 * ホールの手入力（カードと同じ項目＋任意の詳しい記録）。
 *   何のパット？ → パット数 → グリーンに 1st のボールを置く（距離・傾斜・曲がりが一度に決まる）→ 次のホールへ
 *   コースで急いで使うので、ここまでの4回で進める。ショート/オーバー・2nd・3rd は任意で、後からも足せる
 *   日なた・手袋で使えるように、ここまでの部品は高さ56以上・薄い灰色の文字なし・1画面に収める（グリーンの高さで調整）
 *   「詳しく（任意）」: 2段のライン・外れた方向（5方向）・タッチ・メンタル。ホールごとに乗せたショットの距離
 * ホールを移るたびにそのホールだけ保存する（先に端末へ保存し、送信はうしろで行う）。
 * 距離は m で入力。「歩」に切り替えるとプロフィールの歩幅で m に換算する。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { ScreenContainer } from "@/components/screen-container";
import { NUM_LIGHT } from "@/constants/theme";
import { ErrorBanner } from "@/components/ui/error-banner";
import { BallPad } from "@/components/green/ball-pad";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useDivergingColors } from "@/components/analysis/charts";
import { formatStrokes } from "@/components/analysis/ui";
import { useColors } from "@/hooks/use-colors";
import { useBaseline } from "@/hooks/use-baseline";
import { useSyncStatus } from "@/hooks/use-sync-status";
import { hapticLight, hapticSuccess } from "@/lib/haptics";
import { buildHole, holeToEntry, type HoleEntry, type PuttEntry } from "@/lib/putting";
import { BASELINES, expectedPutts } from "@/lib/putting-stats";
import { getRound, getUserProfile, saveHolesForRound } from "@/lib/storage";
import type { MissDirection, MissLength, Round, Scale5, ScoreResult, SlopeLeftRight, SlopeUpDown } from "@/lib/types";

const PUTT_FOR_OPTIONS: { value: ScoreResult; label: string; code: string }[] = [
  { value: "eagle", label: "イーグル", code: "E" },
  { value: "birdie", label: "バーディ", code: "Ba" },
  { value: "par", label: "パー", code: "P" },
  { value: "bogey", label: "ボギー", code: "Bo" },
  { value: "double_bogey_plus", label: "ダボ+", code: "D+" },
];
const UD_OPTIONS: { value: SlopeUpDown; label: string }[] = [
  { value: "flat", label: "平ら" },
  { value: "uphill", label: "上り" },
  { value: "downhill", label: "下り" },
];
const LR_OPTIONS: { value: SlopeLeftRight; label: string }[] = [
  { value: "straight", label: "まっすぐ" },
  { value: "left", label: "左へ" },
  { value: "right", label: "右へ" },
];
const MISS_OPTIONS: { value: MissLength; label: string }[] = [
  { value: "short", label: "ショート" },
  { value: "long", label: "オーバー" },
];
const ORDINAL = ["1st", "2nd", "3rd"];
/** ラウンド中に押す部品の高さ（手袋でも押せる大きさ） */
const BIG = 56;
const HOLE_W = 50;
/** グリーンのほかに1画面へ収める物の高さ: 何のパット・パット数・グリーンの下の段と、下に続きがあると分かる分 */
const AROUND_GREEN = 32 + BIG + 8 + BIG + 10 + 10 + BIG + 26;
/** 2段のライン（詳しく） */
const UD2_OPTIONS: { value: SlopeUpDown; label: string }[] = [
  { value: "up_down", label: "上って下る" },
  { value: "down_up", label: "下って上る" },
];
const LR2_OPTIONS: { value: SlopeLeftRight; label: string }[] = [
  { value: "left_right", label: "左→右" },
  { value: "right_left", label: "右→左" },
];

type Draft = HoleEntry & { distText: string[]; approachText: string };

function toDraft(entry: HoleEntry): Draft {
  const putts: PuttEntry[] = [0, 1, 2].map((i) => entry.putts[i] ?? { meters: null });
  return {
    ...entry,
    putts,
    distText: putts.map((p) => (p.meters != null ? String(p.meters) : "")),
    approachText: entry.approachYards != null ? String(entry.approachYards) : "",
  };
}

/** そのパットに詳しい記録が入っているか（入っていれば「詳しく」を最初から開く） */
function hasDetail(p: PuttEntry): boolean {
  return (
    p.missedDirection != null ||
    p.touch != null ||
    p.mental != null ||
    p.lineUD === "up_down" ||
    p.lineUD === "down_up" ||
    p.lineLR === "left_right" ||
    p.lineLR === "right_left"
  );
}

function emptyDraft(holeNumber: number): Draft {
  return toDraft({ holeNumber, puttFor: null, totalPutts: 0, putts: [] });
}

function shiftLabel(puttFor: ScoreResult | null, i: number): string {
  if (!puttFor) return "";
  const idx = Math.min(4, PUTT_FOR_OPTIONS.findIndex((o) => o.value === puttFor) + i);
  return PUTT_FOR_OPTIONS[idx].label;
}

export default function HoleInputScreen() {
  const router = useRouter();
  const { id, hole } = useLocalSearchParams<{ id: string; hole?: string }>();
  const colors = useColors();
  const pal = useDivergingColors();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const padW = Math.min(screenW, 720);
  const contentW = padW - 32;
  /** 入力欄が使える高さ。文字盤が出て縮んだときは無視して、グリーンの大きさを変えない */
  const [bodyH, setBodyH] = useState(0);
  const greenH = Math.round(Math.max(190, Math.min(padW * 0.86, 400, (bodyH || screenH - 180) - AROUND_GREEN)));

  const [round, setRound] = useState<Round | null>(null);
  const [stride, setStride] = useState(0.75);
  const [handicap, setHandicap] = useState<number | null>(null);
  const [baseline] = useBaseline(handicap);
  const [current, setCurrent] = useState(Math.min(18, Math.max(1, Number(hole) || 1)));
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [dirty, setDirty] = useState<Set<number>>(new Set());
  const [unit, setUnit] = useState<"m" | "step">("m");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 「詳しく」を開いているパット（`${hole}-${i}`）。記録があるパットは最初から開く */
  const [detailOpen, setDetailOpen] = useState<Set<string>>(new Set());
  /** グリーンに置いているパット（0 = 1st） */
  const [active, setActive] = useState(0);
  const { unsent } = useSyncStatus();
  const stripRef = useRef<ScrollView>(null);
  const bodyRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!id) return;
    Promise.all([getRound(id), getUserProfile().catch(() => null)])
      .then(([r, p]) => {
        if (!r) {
          setError("ラウンドが見つかりません");
          return;
        }
        setRound(r);
        const map: Record<number, Draft> = {};
        for (let n = 1; n <= 18; n++) {
          const h = r.holes.find((x) => x.holeNumber === n);
          map[n] = h && h.totalPutts > 0 ? toDraft(holeToEntry(h)) : emptyDraft(n);
        }
        setDrafts(map);
        if (p?.strideLength) setStride(p.strideLength);
        setHandicap(p?.handicap ?? null);
      })
      .catch((e) => setError(`読み込みに失敗しました（${e instanceof Error ? e.message : String(e)}）`));
  }, [id]);

  useEffect(() => {
    stripRef.current?.scrollTo({ x: Math.max(0, (current - 3) * HOLE_W), animated: true });
  }, [current, round?.id]);

  const draft = drafts[current];

  const update = (fn: (d: Draft) => Draft) => {
    setDrafts((prev) => ({ ...prev, [current]: fn(prev[current]) }));
    setDirty((prev) => new Set(prev).add(current));
  };
  const setPutt = (i: number, patch: Partial<PuttEntry>) =>
    update((d) => ({ ...d, putts: d.putts.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));
  const setDist = (i: number, text: string) => {
    const clean = text.replace(/[^0-9.]/g, "");
    const n = Number(clean);
    const meters = clean && Number.isFinite(n) && n > 0 ? (unit === "step" ? Math.round(n * stride * 10) / 10 : n) : null;
    update((d) => ({
      ...d,
      distText: d.distText.map((t, j) => (j === i ? clean : t)),
      putts: d.putts.map((p, j) => (j === i ? { ...p, meters } : p)),
    }));
  };

  /** グリーンに置いた位置から、距離とラインをまとめて入れる */
  const place = (i: number, meters: number, line: Pick<PuttEntry, "lineUD" | "lineLR">) => {
    const value = unit === "step" ? Math.max(1, Math.round(meters / stride)) : meters;
    setDist(i, String(value));
    if (i < 2) setPutt(i, line);
  };

  const preview = useMemo(() => {
    if (!draft || draft.totalPutts === 0) return null;
    const first = draft.putts[0]?.meters;
    if (!first) return null;
    return expectedPutts(first, baseline) - draft.totalPutts;
  }, [draft, baseline]);

  const saveCurrent = async (): Promise<boolean> => {
    if (!round || !draft || !dirty.has(current)) return true;
    setSaving(true);
    setError(null);
    try {
      const built = buildHole(draft);
      await saveHolesForRound(round.id, [built]);
      setRound((r) => (r ? { ...r, holes: r.holes.map((h) => (h.holeNumber === current ? built : h)) } : r));
      setDirty((prev) => {
        const next = new Set(prev);
        next.delete(current);
        return next;
      });
      return true;
    } catch (e) {
      setError(`保存に失敗しました（${e instanceof Error ? e.message : String(e)}）`);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const go = async (target: number | "finish") => {
    if (saving) return;
    const ok = await saveCurrent();
    if (!ok) return;
    hapticLight();
    if (target === "finish") {
      hapticSuccess();
      router.replace(`/round/${id}` as never);
      return;
    }
    setCurrent(target);
    setActive(0);
    bodyRef.current?.scrollTo({ y: 0, animated: false });
  };

  if (!round || !draft) {
    return (
      <ScreenContainer className="p-4">
        {error ? <ErrorBanner message={error} /> : <Text style={{ color: colors.muted, fontSize: 16 }}>読み込み中…</Text>}
      </ScreenContainer>
    );
  }

  const recorded = Math.min(3, draft.totalPutts);
  const i = Math.min(active, Math.max(0, recorded - 1));
  const p = draft.putts[i];
  const holed = i + 1 === draft.totalPutts;
  const nudge = (d: 1 | -1) => {
    const step = unit === "step" ? 1 : i === 0 ? 0.5 : 0.1;
    hapticLight();
    setDist(i, String(Math.max(step, Math.round(((Number(draft.distText[i]) || 0) + d * step) * 10) / 10)));
  };
  const played = Object.values(drafts).filter((d) => d.totalPutts > 0);
  const nextPutt = i + 1 < recorded;
  const nextLabel = saving ? "保存中…" : current === 18 ? "保存して完了" : `${current + 1}番へ`;
  const puttName = (k: number) => `${ORDINAL[k]}${draft.putts[k].meters != null ? ` ${draft.putts[k].meters}m` : ""}`;

  return (
    <ScreenContainer edges={["top", "left", "right", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        {/* ヘッダー */}
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 4, gap: 4 }}>
          <Pressable onPress={() => void go("finish")} accessibilityRole="button" accessibilityLabel="保存して戻る" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <IconSymbol name="arrow.left" size={24} color={colors.foreground} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }} numberOfLines={1}>{round.courseName}</Text>
            <Text style={{ color: colors.foreground, fontSize: 15 }}>{`${played.length}ホール・${played.reduce((n, d) => n + d.totalPutts, 0)}パット${unsent ? `・${unsent}` : ""}`}</Text>
          </View>
          <Pressable onPress={() => void go("finish")} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: "center" }}>
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>完了</Text>
          </Pressable>
        </View>

        {/* ホール選択 */}
        <ScrollView ref={stripRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10 }}
          // Web では flexShrink の既定が 1 なので、下の ScrollView に押されて下の段が切れていた
          style={{ flexGrow: 0, flexShrink: 0, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          {Array.from({ length: 18 }, (_, k) => k + 1).map((n) => {
            const d = drafts[n];
            const filled = d && d.totalPutts > 0;
            const on = n === current;
            return (
              <Pressable
                key={n}
                onPress={() => void go(n)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${n}番ホール${filled ? `、${d.totalPutts}パット` : "、未入力"}`}
                style={{ width: HOLE_W, height: BIG, alignItems: "center", justifyContent: "center", borderBottomWidth: 2, borderBottomColor: on ? colors.foreground : "transparent" }}
              >
                <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: on ? "600" : "400" }}>{`${n}番`}</Text>
                <Text style={{ color: filled ? colors.foreground : colors.muted, fontSize: 20, lineHeight: 24, ...NUM_LIGHT }}>{filled ? `${d.totalPutts}` : "–"}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView ref={bodyRef} onLayout={(e) => { const h = e.nativeEvent.layout.height; setBodyH((v) => Math.max(v, h)); }} contentContainerStyle={{ alignItems: "center", paddingBottom: 24 }} keyboardShouldPersistTaps="handled">
          <View style={{ width: contentW, gap: 8, paddingTop: 6, paddingBottom: 10 }}>
            {error && <ErrorBanner message={error} />}
            <Text style={{ height: 18, marginBottom: -2, color: colors.foreground, fontSize: 15, lineHeight: 18 }}>1打目が入れば</Text>
            <Options big options={PUTT_FOR_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={draft.puttFor} onChange={(v) => update((d) => ({ ...d, puttFor: v }))} />
            <Row label="パット数">
              <Options
                big
                options={["1", "2", "3", "4", "5"].map((n) => ({ value: n, label: n === "5" ? "5+" : n }))}
                value={draft.totalPutts > 0 ? String(Math.min(5, draft.totalPutts)) : null}
                onChange={(v) => {
                  update((d) => ({ ...d, totalPutts: Number(v ?? 0) }));
                  setActive(0);
                }}
              />
            </Row>
          </View>

          {recorded === 0 ? (
            <Text style={{ width: contentW, color: colors.foreground, fontSize: 17, lineHeight: 28, paddingVertical: 20 }}>
              パット数を選ぶと、グリーンが出ます。1打目を打った場所を押せば、次のホールへ進めます。
            </Text>
          ) : (
            <>
              <BallPad key={`${current}-${i}`} width={padW} height={greenH} stroke={i + 1} putt={p} onPlace={(m, line) => place(i, m, line)} />

              <View style={{ width: contentW, gap: 10, paddingTop: 10 }}>
                {i > 0 ? (
                  <Options big options={ORDINAL.slice(0, recorded).map((o, k) => ({ value: o, label: puttName(k) }))} value={ORDINAL[i]} onChange={(v) => v && setActive(ORDINAL.indexOf(v))} />
                ) : holed ? null : (
                  <Row label="外れ方">
                    <Options big options={MISS_OPTIONS} value={p.missLength ?? null} onChange={(v) => setPutt(0, { missLength: v })} />
                  </Row>
                )}
                <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600", marginTop: 2 }}>{`${[ORDINAL[i], shiftLabel(draft.puttFor, i)].filter(Boolean).join("・")}を細かく直す（任意）`}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <StepButton icon="minus" label={`${ORDINAL[i]}パットの距離を減らす`} onPress={() => nudge(-1)} />
                  <TextInput
                    value={draft.distText[i]}
                    onChangeText={(t) => setDist(i, t)}
                    keyboardType="decimal-pad"
                    inputMode="decimal"
                    placeholder={unit === "m" ? "距離" : "歩数"}
                    placeholderTextColor={colors.muted}
                    accessibilityLabel={`${ORDINAL[i]}パットの距離`}
                    style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 6, backgroundColor: colors.surface, fontSize: 24, textAlign: "center", color: colors.foreground, ...NUM_LIGHT }}
                  />
                  <StepButton icon="plus" label={`${ORDINAL[i]}パットの距離を増やす`} onPress={() => nudge(1)} />
                  <MiniToggle
                    options={[
                      { value: "m", label: "m" },
                      { value: "step", label: "歩" },
                    ]}
                    value={unit}
                    onChange={(u) => {
                      setUnit(u as "m" | "step");
                      // 表示中の数字を新しい単位に合わせて書き直す
                      setDrafts((prev) => ({
                        ...prev,
                        [current]: {
                          ...prev[current],
                          distText: prev[current].putts.map((q) => (q.meters == null ? "" : u === "step" ? String(Math.round(q.meters / stride)) : String(q.meters))),
                        },
                      }));
                    }}
                  />
                </View>
                {unit === "step" && <Text style={{ color: colors.muted, fontSize: 13 }}>{`1歩 = ${stride}m で計算（設定で変えられます）`}</Text>}
                {i < 2 && (
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Options options={UD_OPTIONS} value={p.lineUD ?? null} onChange={(v) => setPutt(i, { lineUD: v })} small />
                    </View>
                    <View style={{ flex: 1.16 }}>
                      <Options options={LR_OPTIONS} value={p.lineLR ?? null} onChange={(v) => setPutt(i, { lineLR: v })} small />
                    </View>
                  </View>
                )}
                {preview != null && (
                  <Text style={{ color: preview >= 0 ? pal.gain : pal.loss, fontSize: 15, lineHeight: 24 }}>{`このホールの損得 ${formatStrokes(preview, 2)}打（${BASELINES[baseline].short}比）`}</Text>
                )}
                <PuttDetail
                  putt={p}
                  holed={holed}
                  showLine={i < 2}
                  open={detailOpen.has(`${current}-${i}`) || hasDetail(p)}
                  onToggle={() =>
                    setDetailOpen((prev) => {
                      const next = new Set(prev);
                      const key = `${current}-${i}`;
                      if (next.has(key)) next.delete(key);
                      else next.add(key);
                      return next;
                    })
                  }
                  onChange={(patch) => setPutt(i, patch)}
                />
                <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14, gap: 8 }}>
                  <Text style={{ color: colors.foreground, fontSize: 15 }}>グリーンに乗せたショットの距離（任意）</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <TextInput
                      value={draft.approachText}
                      onChangeText={(t) => {
                        const clean = t.replace(/[^0-9]/g, "").slice(0, 3);
                        const n = Number(clean);
                        update((d) => ({ ...d, approachText: clean, approachYards: clean && n > 0 ? n : null }));
                      }}
                      keyboardType="number-pad"
                      inputMode="numeric"
                      placeholder="例 120"
                      placeholderTextColor={colors.muted}
                      accessibilityLabel="グリーンに乗せたショットの距離（ヤード）"
                      style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 6, backgroundColor: colors.surface, paddingHorizontal: 14, fontSize: 20, color: colors.foreground, ...NUM_LIGHT }}
                    />
                    <Text style={{ color: colors.muted, fontSize: 16, width: 30 }}>yd</Text>
                  </View>
                </View>
                {draft.totalPutts > 3 && <Text style={{ color: colors.muted, fontSize: 14 }}>4打目以降の距離は記録しません（カードと同じ）。</Text>}
              </View>
            </>
          )}
        </ScrollView>

        {/* 右は必ず次のホールへ。2nd・3rd は入れたい人だけ左から */}
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
          <View style={{ width: padW, alignSelf: "center", flexDirection: "row", gap: 10, paddingHorizontal: 16, paddingVertical: 8 }}>
            {nextPutt && (
              <Pressable
                disabled={saving}
                onPress={() => {
                  hapticLight();
                  setActive(i + 1);
                  bodyRef.current?.scrollTo({ y: 0, animated: false });
                }}
                accessibilityRole="button"
                style={({ pressed }) => ({ flex: 1, minHeight: 58, borderRadius: 6, borderWidth: 1, borderColor: colors.primary, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
              >
                <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>{draft.putts[i + 1].meters != null ? puttName(i + 1) : `${ORDINAL[i + 1]} も入れる`}</Text>
              </Pressable>
            )}
            <Pressable
              disabled={saving}
              onPress={() => void go(current === 18 ? "finish" : current + 1)}
              accessibilityRole="button"
              style={{ flex: 1.4, minHeight: 58, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, opacity: saving ? 0.7 : 1 }}
            >
              <Text style={{ color: colors.onPrimary, fontSize: 19, fontWeight: "600" }}>{nextLabel}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </ScreenContainer>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Text style={{ width: 70, color: colors.foreground, fontSize: 15 }}>{label}</Text>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

function StepButton({ icon, label, onPress }: { icon: "minus" | "plus"; label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width: 52, height: 48, borderRadius: 6, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <IconSymbol name={icon} size={20} color={colors.foreground} />
    </Pressable>
  );
}

/** パットの詳しい記録（任意）: 2段のライン・外れた方向・タッチ・メンタル */
function PuttDetail({
  putt,
  holed,
  showLine,
  open,
  onToggle,
  onChange,
}: {
  putt: PuttEntry;
  holed: boolean;
  showLine: boolean;
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<PuttEntry>) => void;
}) {
  const colors = useColors();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 10 }}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ minHeight: 40, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: colors.primary, fontSize: 15, fontWeight: "600" }}>詳しく（任意）</Text>
        <IconSymbol name="chevron.down" size={18} color={colors.muted} style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }} />
      </Pressable>
      {open && (
        <View style={{ gap: 12 }}>
          {showLine && (
            <>
              <DetailLabel text="2段のライン（上の平・上・下／直・左・右の代わりに）" />
              <Options options={UD2_OPTIONS} value={putt.lineUD === "up_down" || putt.lineUD === "down_up" ? putt.lineUD : null} onChange={(v) => onChange({ lineUD: (v as SlopeUpDown | null) ?? null })} />
              <Options options={LR2_OPTIONS} value={putt.lineLR === "left_right" || putt.lineLR === "right_left" ? putt.lineLR : null} onChange={(v) => onChange({ lineLR: (v as SlopeLeftRight | null) ?? null })} />
            </>
          )}
          {!holed && (
            <>
              <DetailLabel text="外れた方向（カップを上から見て、下が自分側）" />
              <MissDirectionPad value={putt.missedDirection ?? null} onChange={(v) => onChange({ missedDirection: v })} />
            </>
          )}
          <DetailLabel text="タッチ（1 弱い ⇔ 5 強い）" />
          <ScalePicker value={putt.touch ?? null} left="弱" right="強" onChange={(v) => onChange({ touch: v })} />
          <DetailLabel text="メンタル（1 ポジティブ ⇔ 5 ネガティブ）" />
          <ScalePicker value={putt.mental ?? null} left="P" right="N" onChange={(v) => onChange({ mental: v })} />
        </View>
      )}
    </View>
  );
}

function DetailLabel({ text }: { text: string }) {
  const colors = useColors();
  return <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "400" }}>{text}</Text>;
}

/** 1〜5 の選択。もう一度押すと外す */
function ScalePicker({ value, left, right, onChange }: { value: Scale5 | null; left: string; right: string; onChange: (v: Scale5 | null) => void }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "400", width: 18, textAlign: "center" }}>{left}</Text>
      {([1, 2, 3, 4, 5] as Scale5[]).map((n) => {
        const active = value === n;
        return (
          <Pressable
            key={n}
            onPress={() => onChange(active ? null : n)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{ flex: 1, height: 44, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: active ? colors.foreground : colors.background, borderWidth: 1, borderColor: active ? colors.foreground : colors.border }}
          >
            <Text style={{ color: active ? colors.background : colors.foreground, fontSize: 16, fontWeight: active ? "600" : "400" }}>{n}</Text>
          </Pressable>
        );
      })}
      <Text style={{ color: colors.muted, fontSize: 13, fontWeight: "400", width: 18, textAlign: "center" }}>{right}</Text>
    </View>
  );
}

/**
 * 外れた方向をカップの周りの位置で選ぶ（最初の試作シートの番号に合わせる）。
 *   上段: 3 左奥 / 4 右奥　中段: 2 左 ・ 5 右　下段: 1 手前（ショート）
 */
function MissDirectionPad({ value, onChange }: { value: MissDirection | null; onChange: (v: MissDirection | null) => void }) {
  const colors = useColors();
  const Btn = ({ n, label }: { n: MissDirection; label: string }) => {
    const active = value === n;
    return (
      <Pressable
        onPress={() => onChange(active ? null : n)}
        accessibilityRole="button"
        accessibilityLabel={`外れた方向 ${label}`}
        accessibilityState={{ selected: active }}
        style={{ width: 84, height: 44, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: active ? colors.foreground : colors.background, borderWidth: 1, borderColor: active ? colors.foreground : colors.border }}
      >
        <Text style={{ color: active ? colors.background : colors.foreground, fontSize: 14, fontWeight: active ? "600" : "400" }}>{label}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ alignItems: "center", gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Btn n={3} label="左奥" />
        <Btn n={4} label="右奥" />
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Btn n={2} label="左" />
        <View accessibilityLabel="カップ" style={{ width: 28, height: 28, borderRadius: 6, backgroundColor: colors.foreground }} />
        <Btn n={5} label="右" />
      </View>
      <Btn n={1} label="手前" />
    </View>
  );
}

/** 横に並んだ選択肢。もう一度押すと外す */
function Options<T extends string>({ options, value, onChange, small, big }: { options: { value: T; label: string }[]; value: T | null; onChange: (v: T | null) => void; small?: boolean; big?: boolean }) {
  const colors = useColors();
  const { width: screenW } = useWindowDimensions();
  return (
    <View style={{ flexDirection: "row", gap: big ? 4 : 0, borderRadius: 6, backgroundColor: big ? undefined : colors.surface }}>
      {options.map((o) => {
        const active = value === o.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              hapticLight();
              onChange(active ? null : o.value);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{ flexGrow: small ? o.label.length + 1 : 1, flexBasis: 0, minHeight: big ? BIG : 44, borderRadius: 6, borderWidth: big ? 1 : 0, borderColor: active ? colors.foreground : colors.muted, alignItems: "center", justifyContent: "center", backgroundColor: active ? colors.foreground : "transparent" }}
          >
            <Text numberOfLines={1} style={{ color: active ? colors.background : colors.foreground, fontSize: small ? 14 : big && /^\d\+?$/.test(o.label) ? 20 : big && screenW < 350 ? 12.5 : big ? 15 : 16, fontWeight: active || big ? "600" : "400" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MiniToggle({ options, value, onChange }: { options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: "row", borderRadius: 6, borderWidth: 1, borderColor: colors.border, overflow: "hidden" }}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          onPress={() => onChange(o.value)}
          style={{ paddingHorizontal: 13, minHeight: 46, justifyContent: "center", backgroundColor: value === o.value ? colors.foreground : colors.background }}
        >
          <Text style={{ color: value === o.value ? colors.background : colors.foreground, fontSize: 14, fontWeight: value === o.value ? "600" : "400" }}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
