/**
 * パッティングカード v4 の撮影。OUT カード（1〜9番）と IN カード（10〜18番）を、それぞれ開いて1枚ずつ。
 *
 * - 撮影/選択した直後に前処理（Web: 四隅■検出・向き補正・台形補正・面の判定）をして状態を表示
 * - 面を取り違えて撮っても、判定できた面に自動で入れ替える
 * - 読み取りはサーバー（Gemini + 画素判定）。結果は確認画面へ
 */
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { TRPCClientError } from "@trpc/client";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";

import { ScreenContainer } from "@/components/screen-container";
import { SERIF_FONT } from "@/constants/theme";
import { ConfirmBox } from "@/components/ui/confirm-box";
import { ErrorBanner } from "@/components/ui/error-banner";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { hapticLight } from "@/lib/haptics";
import { prepareScorecardImage, type PreparedImage } from "@/lib/ocr-image";
import { knownOffline } from "@/lib/net-error";
import { keepCard, listCards, removeCard, type SavedCard } from "@/lib/photo-box";
import { demoOcrResults } from "@/lib/demo-ocr";
import { openPrintCard } from "@/lib/print-card";
import { setOcrSession, type SideResult } from "@/lib/ocr-session";
import { useIsDemo } from "@/lib/session-context";
import { CARD_H, CARD_W, type CardSide } from "@/lib/scorecard/layout";
import { trpc } from "@/lib/trpc";

type Shot = { uri: string; base64: string; prepared?: PreparedImage };

const SIDE_INFO: Record<CardSide, { title: string; sub: string }> = {
  out: { title: "OUT カード", sub: "1〜9番" },
  in: { title: "IN カード", sub: "10〜18番" },
};

/** カードを開いた状態の 幅 / 高さ（縦長） */
const CARD_ASPECT = CARD_W / CARD_H;

export default function ScanCardScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ roundId?: string }>();
  const colors = useColors();
  const isDemo = useIsDemo();
  const { width: screenW } = useWindowDimensions();
  const contentW = Math.min(screenW, 720) - 48;

  const [permission, requestPermission] = useCameraPermissions();
  const [shots, setShots] = useState<Record<CardSide, Shot | null>>({ out: null, in: null });
  const [cameraFor, setCameraFor] = useState<CardSide | null>(null);
  const [torch, setTorch] = useState(false);
  const [analyzing, setAnalyzing] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const cameraRef = useRef<CameraView>(null);
  // 読み取り済みの結果（写真ごと）。片面だけ撮り直したとき、もう片面を読み直さない
  const doneRef = useRef(new Map<string, SideResult>());
  const analyze = trpc.ocr.analyzeCard.useMutation();
  /** 電波が無くて読み取れず、端末に残してあるカード */
  const [waiting, setWaiting] = useState<SavedCard[]>([]);
  /** 残してあるカードを読み取り中なら、その控え */
  const [resumed, setResumed] = useState<SavedCard | null>(null);
  const roundId = params.roundId ?? resumed?.roundId;

  useEffect(() => {
    if (!isDemo) void listCards().then(setWaiting);
  }, [isDemo]);

  /** 残してある写真を枠に戻す。このあと「読み取る」を押してもらう */
  const resume = (card: SavedCard) => {
    const next: Record<CardSide, Shot | null> = { out: null, in: null };
    for (const { side, prepared } of card.shots) next[side] = { uri: `data:${prepared.mimeType};base64,${prepared.base64}`, base64: prepared.base64, prepared };
    setShots(next);
    setResumed(card);
    setError(null);
    setNotice(null);
  };

  /** 読み取れなかった写真を端末に残す */
  const keepForLater = async (entries: [CardSide, Shot][]) => {
    try {
      const kept = await Promise.all(entries.map(async ([side, shot]) => ({ side, prepared: shot.prepared ?? (await prepareScorecardImage(shot.uri, shot.base64)) })));
      const card: SavedCard = { id: resumed?.id ?? `${Date.now()}`, roundId, savedAt: resumed?.savedAt ?? new Date().toISOString(), shots: kept };
      await keepCard(card);
      setResumed(card);
      setWaiting(await listCards());
      setNotice("電波が届かないか、読み取りが混み合っています。写真はこのスマホに残しました。時間を置いてこの画面を開き、「読み取る」を押してください。");
    } catch {
      setError("読み取れず、写真も残せませんでした。スマホの空き容量を確かめて、カードは捨てずに取っておいてください。");
    }
  };

  /** 画像を面に入れ、前処理して、判定した面が違えば入れ替える */
  const addShot = (side: CardSide, shot: Shot) => {
    setShots((prev) => ({ ...prev, [side]: shot }));
    setError(null);
    void prepareScorecardImage(shot.uri, shot.base64).then((prepared) => {
      setShots((prev) => {
        const current = prev[side];
        if (!current || current.uri !== shot.uri) return prev;
        const updated = { ...current, prepared };
        const detected = prepared.side;
        if (detected && detected !== side) {
          setNotice(`${SIDE_INFO[detected].title}だったので入れ替えました`);
          return { ...prev, [side]: prev[detected], [detected]: updated };
        }
        return { ...prev, [side]: updated };
      });
    });
  };

  const capture = async () => {
    if (!cameraRef.current || !cameraFor) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.95, base64: true });
      if (photo?.base64) {
        hapticLight();
        addShot(cameraFor, { uri: photo.uri, base64: photo.base64 });
        // OUT を撮ったら続けて IN へ
        if (cameraFor === "out" && !shots.in) setCameraFor("in");
        else setCameraFor(null);
      }
    } catch {
      setError("撮影に失敗しました。もう一度お試しください。");
    }
  };

  /**
   * 撮影を始める。Web は端末の標準カメラを開く
   * （ページ内のカメラは解像度を指定できず、数字がつぶれるほど小さい写真になることがあるため）
   */
  const openCamera = (side: CardSide) => {
    if (Platform.OS === "web") void pick(side, true);
    else setCameraFor(side);
  };

  const pick = async (side: CardSide, camera = false) => {
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 1, base64: true, allowsMultipleSelection: false };
    const result = camera
      ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.back })
      : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || result.assets.length === 0) return;
    const asset = result.assets[0];
    let base64 = asset.base64 ?? null;
    if (!base64 && Platform.OS !== "web") {
      try {
        base64 = await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.Base64 });
      } catch {
        base64 = null;
      }
    }
    if (!base64 && asset.uri.startsWith("data:")) base64 = asset.uri.split(",")[1] ?? null;
    if (!base64) {
      setError("画像を読み込めませんでした");
      return;
    }
    addShot(side, { uri: asset.uri, base64 });
  };

  const start = async () => {
    const entries = (Object.entries(shots) as [CardSide, Shot | null][]).filter((e): e is [CardSide, Shot] => e[1] !== null);
    if (entries.length === 0) return;
    setError(null);
    setNotice(null);
    if (knownOffline()) return keepForLater(entries);
    setAnalyzing({ done: 0, total: entries.length });
    const results: SideResult[] = [];
    const failures: string[] = [];
    let unreachable = false;
    await Promise.all(
      entries.map(async ([side, shot]) => {
        const cached = doneRef.current.get(shot.uri);
        if (cached) {
          results.push(cached);
          setAnalyzing((a) => (a ? { ...a, done: a.done + 1 } : a));
          return;
        }
        try {
          const prepared = shot.prepared ?? (await prepareScorecardImage(shot.uri, shot.base64));
          const res = await analyze.mutateAsync({ base64: prepared.base64, mimeType: prepared.mimeType, sideHint: side });
          if (res.success && res.card) {
            const r: SideResult = {
              side: res.side ?? side,
              card: res.card,
              conflicts: res.conflicts,
              warnings: res.warnings,
              preview: res.preview ?? prepared.base64,
              rectified: res.meta.rectified,
              blurry: res.meta.blurry,
              verified: res.meta.verified,
            };
            doneRef.current.set(shot.uri, r);
            results.push(r);
          } else if (res.reason === "markers_not_found") {
            failures.push(`${SIDE_INFO[side].title}: 四隅の■が4つとも写っていません。カード全体が入るように撮り直してください`);
          } else {
            failures.push(`${SIDE_INFO[side].title}: 読み取れませんでした。明るい場所で撮り直してください`);
          }
        } catch (e) {
          // 圏外・時間切れ・AI の混雑・ログイン切れ。写真に問題があるわけではないので、残して後で読み直す
          const code = e instanceof TRPCClientError ? e.data?.code : null;
          if (code !== "BAD_REQUEST" && code !== "PAYLOAD_TOO_LARGE") unreachable = true;
          else failures.push(`${SIDE_INFO[side].title}: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
          setAnalyzing((a) => (a ? { ...a, done: a.done + 1 } : a));
        }
      }),
    );
    setAnalyzing(null);
    if (unreachable) await keepForLater(entries);
    if (failures.length > 0) {
      // 片面でも読めなかったら、読めた面だけで先へ進めずに撮り直してもらう（半端な保存を防ぐ）
      setError(failures.join("\n"));
      return;
    }
    if (unreachable) return;
    // 同じ面が2つになったら撮影した枠の面を信じる
    if (results.length === 2 && results[0].side === results[1].side) {
      results[0].side = entries[0][0];
      results[1].side = entries[1][0];
    }
    results.sort((a, b) => (a.side === "out" ? -1 : 1) - (b.side === "out" ? -1 : 1));
    setOcrSession({ roundId, cardId: resumed?.id, results });
    router.push("/ocr-review" as never);
  };

  // ─── 解析中 ───
  if (analyzing) {
    return (
      <ScreenContainer className="items-center justify-center p-6">
        <View style={{ alignItems: "center", width: "100%", maxWidth: 380 }}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "600", marginTop: 18 }}>読み取り中…</Text>
          <Text style={{ color: colors.muted, fontSize: 15, textAlign: "center", marginTop: 8, lineHeight: 22 }}>
            向きと傾きを補正し、チェック欄は画像から直接判定、数字は AI が2回読んで照合しています
          </Text>
          <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "600", marginTop: 16 }}>{`${analyzing.total}枚中 ${analyzing.done}枚 完了`}</Text>
        </View>
      </ScreenContainer>
    );
  }

  // ─── カメラ ───
  if (cameraFor) {
    if (!permission?.granted) {
      return (
        <ScreenContainer className="p-6 items-center justify-center">
          <IconSymbol name="camera.fill" size={48} color={colors.muted} />
          <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "600", marginTop: 12 }}>カメラの許可が必要です</Text>
          <Pressable onPress={requestPermission} style={{ marginTop: 16, backgroundColor: colors.primary, borderRadius: 6, minHeight: 48, paddingHorizontal: 20, justifyContent: "center" }}>
            <Text style={{ color: colors.onPrimary, fontSize: 16, fontWeight: "600" }}>カメラを許可</Text>
          </Pressable>
          <Pressable onPress={() => setCameraFor(null)} style={{ marginTop: 10, minHeight: 44, justifyContent: "center" }}>
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>戻る</Text>
          </Pressable>
        </ScreenContainer>
      );
    }
    const frameW = screenW * 0.92;
    const frameH = frameW / CARD_ASPECT;
    const DARK = "rgba(0,0,0,0.55)";
    return (
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        <CameraView ref={cameraRef} style={{ flex: 1 }} facing="back" autofocus="on" enableTorch={torch}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 12, paddingTop: Platform.OS === "ios" ? 56 : 24, backgroundColor: DARK }}>
              <Pressable onPress={() => setCameraFor(null)} accessibilityLabel="戻る" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <IconSymbol name="arrow.left" size={24} color="#FFFFFF" />
              </Pressable>
              <Text style={{ color: "#FFFFFF", fontSize: 18, fontWeight: "600" }}>{`${SIDE_INFO[cameraFor].title}（${SIDE_INFO[cameraFor].sub}）`}</Text>
              <Pressable onPress={() => setTorch((t) => !t)} accessibilityLabel="ライト" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <IconSymbol name={torch ? "bolt.fill" : "bolt.slash.fill"} size={22} color={torch ? "#FFD54F" : "#FFFFFF"} />
              </Pressable>
            </View>
            <View style={{ flex: 1, backgroundColor: DARK }} />
            <View style={{ flexDirection: "row", height: frameH }}>
              <View style={{ flex: 1, backgroundColor: DARK }} />
              <View style={{ width: frameW, borderWidth: 2, borderColor: "rgba(255,255,255,0.9)", borderRadius: 6 }}>
                {[
                  { top: "4%", left: "2.5%" },
                  { top: "4%", right: "2.5%" },
                  { bottom: "4%", left: "2.5%" },
                  { bottom: "4%", right: "2.5%" },
                ].map((pos, i) => (
                  <View key={i} pointerEvents="none" style={{ position: "absolute", width: 16, height: 16, borderWidth: 2, borderColor: "#FFD54F", ...(pos as object) }} />
                ))}
              </View>
              <View style={{ flex: 1, backgroundColor: DARK }} />
            </View>
            <View style={{ flex: 1, backgroundColor: DARK, alignItems: "center", justifyContent: "center", padding: 20 }}>
              <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "600", textAlign: "center", lineHeight: 24 }}>
                カードを開いて縦に置き、四隅の■を黄色い枠に合わせて{"\n"}真上から撮影してください
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-around", padding: 20, paddingBottom: Platform.OS === "ios" ? 44 : 24, backgroundColor: DARK }}>
              <Pressable onPress={() => void pick(cameraFor).then(() => setCameraFor(null))} accessibilityLabel="写真から選ぶ" style={{ width: 52, height: 52, borderRadius: 6, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" }}>
                <IconSymbol name="photo.on.rectangle" size={24} color="#FFFFFF" />
              </Pressable>
              <Pressable onPress={() => void capture()} accessibilityLabel="撮影" style={{ width: 78, height: 78, borderRadius: 39, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: colors.primary }} />
              </Pressable>
              <View style={{ width: 52 }} />
            </View>
          </View>
        </CameraView>
      </View>
    );
  }

  // ─── 概要（2面の枠） ───
  const count = (shots.out ? 1 : 0) + (shots.in ? 1 : 0);
  return (
    <ScreenContainer edges={["top", "left", "right", "bottom"]}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, paddingTop: 6 }}>
        <Pressable onPress={() => router.back()} accessibilityLabel="戻る" style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
          <IconSymbol name="arrow.left" size={24} color={colors.foreground} />
        </Pressable>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontFamily: SERIF_FONT, fontSize: 19, fontWeight: "600" }}>カードを読み取る</Text>
      </View>
      <ScrollView contentContainerStyle={{ alignItems: "center", paddingBottom: 24 }}>
        <View style={{ width: contentW, gap: 14, paddingTop: 8 }}>
          {isDemo && (
            <View style={{ backgroundColor: colors.surface, borderRadius: 6, padding: 16, gap: 10 }}>
              <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }}>デモモードでは、サンプルのカードで試せます</Text>
              <Text style={{ color: colors.muted, fontSize: 14, lineHeight: 20 }}>
                実際の読み取り（AI）はログインが必要です。記入済みのサンプルを読み取った結果で、確認と保存の流れを試せます。
              </Text>
              <Pressable
                onPress={() => {
                  setOcrSession({ roundId, results: demoOcrResults() });
                  router.push("/ocr-review" as never);
                }}
                accessibilityRole="button"
                style={{ minHeight: 50, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary }}
              >
                <Text style={{ color: colors.onPrimary, fontSize: 16, fontWeight: "600" }}>サンプルのカードで試す</Text>
              </Pressable>
            </View>
          )}
          {error && <ErrorBanner title="読み取りエラー" message={error} />}
          {notice && (
            <View style={{ padding: 12, borderRadius: 6, backgroundColor: `${colors.primary}14` }}>
              <Text style={{ color: colors.foreground, fontSize: 14 }}>{notice}</Text>
            </View>
          )}
          {waiting.filter((c) => c.id !== resumed?.id).map((c) => (
            <WaitingCard
              key={c.id}
              card={c}
              onResume={() => resume(c)}
              onRemove={() => void removeCard(c.id).then(listCards).then(setWaiting)}
            />
          ))}
          <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 25 }}>カードを開いて、1枚ずつ撮ってください。片方だけでも読み取れます。</Text>
          <View style={{ flexDirection: "row", gap: 16 }}>
            {(["out", "in"] as CardSide[]).map((side) => (
              <CardSlot
                key={side}
                side={side}
                shot={shots[side]}
                width={(contentW - 16) / 2}
                onCamera={() => openCamera(side)}
                onPick={() => void pick(side)}
                onRemove={() => setShots((p) => ({ ...p, [side]: null }))}
              />
            ))}
          </View>
          <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 20, marginTop: 8, gap: 6 }}>
            <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: "600" }}>きれいに読むコツ</Text>
            <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 24 }}>
              四隅の■を4つとも写す（逆さや横向きは自動で直します）{"\n"}
              影が入らない明るい場所で、カードを平らにする{"\n"}
              カードを画面いっぱいに写す
            </Text>
          </View>
          <View style={{ marginTop: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            {!roundId && <RowLink label="カードを使わず、手で入力する" onPress={() => router.push("/new-round" as never)} />}
            <RowLink label="カードを印刷する" onPress={() => void openPrintCard()} />
          </View>
        </View>
      </ScrollView>
      <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.background }}>
        <Pressable
          disabled={count === 0 || isDemo}
          onPress={() => void start()}
          accessibilityRole="button"
          style={{ minHeight: 54, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, opacity: count === 0 || isDemo ? 0.4 : 1 }}
        >
          <Text style={{ color: colors.onPrimary, fontSize: 17, fontWeight: "600" }}>{count === 0 ? "カードを撮影してください" : `${count}枚を読み取る`}</Text>
        </Pressable>
      </View>
    </ScreenContainer>
  );
}

/** カードと同じ縦長の枠。撮る前は枠だけ、撮ったあとは補正済みの写真を見せる */
function CardSlot({ side, shot, width, onCamera, onPick, onRemove }: { side: CardSide; shot: Shot | null; width: number; onCamera: () => void; onPick: () => void; onRemove: () => void }) {
  const colors = useColors();
  const info = SIDE_INFO[side];
  const p = shot?.prepared;
  const status = !shot
    ? null
    : !p
      ? { text: "確認中…", color: colors.muted }
      : p.rectified
        ? p.blur?.isBlurry
          ? { text: "ぼけています。撮り直すと確実です", color: colors.error }
          : { text: "きれいに撮れています", color: colors.success }
        : Platform.OS === "web"
          ? { text: "四隅の■が見つかりません。撮り直してください", color: colors.error }
          : { text: "撮影済み", color: colors.success };
  return (
    <View style={{ width, gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
        <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "600" }}>{side === "out" ? "OUT" : "IN"}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>{info.sub}</Text>
      </View>
      <Pressable
        onPress={onCamera}
        accessibilityRole="button"
        accessibilityLabel={`${info.title}を${shot ? "撮り直す" : "撮影する"}`}
        style={({ pressed }) => ({
          width,
          height: width / CARD_ASPECT,
          borderRadius: 6,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: colors.surface,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        {shot ? (
          <Image
            source={{ uri: p?.rectified ? `data:image/jpeg;base64,${p.base64}` : shot.uri }}
            style={{ width, height: width / CARD_ASPECT }}
            resizeMode="contain"
            accessibilityLabel={`${info.title}の写真`}
          />
        ) : (
          <>
            <IconSymbol name="camera.fill" size={32} color={colors.primary} />
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>撮影する</Text>
          </>
        )}
      </Pressable>
      {status && <Text style={{ color: status.color, fontSize: 14, fontWeight: "600", lineHeight: 20 }}>{status.text}</Text>}
      {shot && <TextButton label="撮り直す" onPress={onCamera} />}
      <TextButton label="写真から選ぶ" onPress={onPick} />
      {shot && <TextButton label="外す" onPress={onRemove} />}
    </View>
  );
}

/** 電波が無くて読み取れなかったカード */
function WaitingCard({ card, onResume, onRemove }: { card: SavedCard; onResume: () => void; onRemove: () => void }) {
  const colors = useColors();
  const [confirm, setConfirm] = useState(false);
  const d = new Date(card.savedAt);
  const sides = card.shots.map((s) => (s.side === "out" ? "OUT" : "IN")).join("・");
  return (
    <View style={{ borderLeftWidth: 2, borderLeftColor: colors.warning, paddingLeft: 12 }}>
      <Text style={{ color: colors.foreground, fontSize: 16, lineHeight: 25 }}>{`読み取り待ち　${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}の${sides}カード`}</Text>
      {confirm ? (
        <ConfirmBox message="この写真を消しますか？" detail="この操作は取り消せません" confirmLabel="消す" onConfirm={onRemove} onCancel={() => setConfirm(false)} />
      ) : (
        <View style={{ flexDirection: "row", gap: 24 }}>
          <TextButton label="写真を開く" onPress={onResume} />
          <TextButton label="消す" onPress={() => setConfirm(true)} />
        </View>
      )}
    </View>
  );
}

function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

function RowLink({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ minHeight: 54, justifyContent: "center", borderTopWidth: 1, borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
