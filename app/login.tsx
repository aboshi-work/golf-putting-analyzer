import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";

import { GolfHero } from "@/components/green/golf-hero";
import { DEEP_GREEN, ON_GREEN } from "@/components/green/golf-hero-shared";
import { StartTitle } from "@/components/green/start-title";
import { Segmented } from "@/components/analysis/ui";
import { ErrorBanner } from "@/components/ui/error-banner";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { useColors } from "@/hooks/use-colors";
import { shadowLg, shadowPrimary } from "@/lib/card-shadow";
import { setDemoMode } from "@/lib/demo-mode";
import { startGoogleLogin } from "@/lib/google-login";
import { supabase } from "@/lib/supabase";

type Mode = "signin" | "signup";

/**
 * スタート画面（ゴルフ場の 3D）。
 * 最初からメール入力欄を出さず、Google / メールシート / 紹介動画 / デモ体験の導線だけを置く。
 */
export default function LoginScreen() {
  const colors = useColors();
  const { width: rawW, height: rawH } = useWindowDimensions();
  const screenW = rawW > 0 ? rawW : 390;
  const screenH = rawH > 0 ? rawH : 844;

  const router = useRouter();
  const { mail } = useLocalSearchParams<{ mail?: string }>();
  const [sheetOpen, setSheetOpen] = useState(mail === "1"); // 招待画面の「メールでログイン」から来たとき
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!email.trim() || !password.trim()) {
      setError("メールアドレスとパスワードを入力してください");
      return;
    }
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      if (mode === "signup") {
        const { error: err } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (err) setError(err.message);
        else setMessage("確認メールを送信しました。メールを確認してアカウントを有効化してください。");
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (err) setError(err.message);
      }
    } catch {
      setError("ネットワークエラーが発生しました");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    const err = await startGoogleLogin();
    if (err) setError(err);
    setLoading(false);
  };

  return (
    <View style={{ flex: 1, backgroundColor: DEEP_GREEN }}>
      <GolfHero variant="start" width={screenW} height={screenH} label="朝のグリーン。手前のボールが転がり、旗の立つカップに入る" />
      <StartTitle width={screenW} height={screenH} />

      <SafeAreaView style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }} edges={["top", "bottom"]}>
        <View style={{ width: "100%", maxWidth: 440, paddingHorizontal: 24, paddingBottom: 16, gap: 4 }}>
          {error && !sheetOpen && <ErrorBanner message={error} style={{ marginBottom: 10 }} />}
          <Pressable
            onPress={() => void handleGoogleLogin()}
            disabled={loading}
            accessibilityRole="button"
            style={({ pressed }) => ({ height: 56, borderRadius: 6, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", opacity: loading || pressed ? 0.8 : 1 })}
          >
            <Text style={{ color: "#111613", fontSize: 17, fontWeight: "600" }}>Googleではじめる</Text>
          </Pressable>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Pressable
              onPress={() => {
                setError(null);
                setMessage(null);
                setSheetOpen(true);
              }}
              disabled={loading}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 50, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={{ color: ON_GREEN, fontSize: screenW < 350 ? 14 : 16 }}>メールでログイン</Text>
            </Pressable>
            <Pressable
              onPress={() => router.push("/intro" as never)}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 50, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={{ color: ON_GREEN, fontSize: screenW < 350 ? 14 : 16 }}>紹介動画</Text>
            </Pressable>
            <Pressable
              onPress={() => void setDemoMode(true)}
              disabled={loading}
              accessibilityRole="button"
              style={({ pressed }) => ({ minHeight: 50, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={{ color: ON_GREEN, fontSize: screenW < 350 ? 14 : 16 }}>デモを見る</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>

      {/* メールログイン用ボトムシート */}
      <Modal visible={sheetOpen} transparent animationType="slide" onRequestClose={() => setSheetOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.55)" }}
        >
          <Pressable style={{ flex: 1 }} onPress={() => setSheetOpen(false)} />
          <View
            style={[
              {
                width: "100%",
                maxWidth: 480,
                alignSelf: "center",
                backgroundColor: colors.background,
                borderTopLeftRadius: 12,
                borderTopRightRadius: 12,
                paddingHorizontal: 24,
                paddingTop: 12,
                paddingBottom: 32,
              },
              shadowLg,
            ]}
          >
            {/* グラバー */}
            <View style={{ width: 38, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginBottom: 16 }} />

            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
              <Text style={{ color: colors.foreground, fontSize: 20, fontWeight: "600", letterSpacing: -0.3 }}>
                {mode === "signin" ? "メールでログイン" : "アカウント作成"}
              </Text>
              <Pressable onPress={() => setSheetOpen(false)} accessibilityLabel="閉じる" style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
                <IconSymbol name="xmark.circle.fill" size={24} color={colors.muted} />
              </Pressable>
            </View>

            <View style={{ marginBottom: 20 }}>
              <Segmented
                options={[
                  { value: "signin", label: "ログイン" },
                  { value: "signup", label: "新規登録" },
                ]}
                value={mode}
                onChange={(m) => {
                  setMode(m as Mode);
                  setMessage(null);
                  setError(null);
                }}
              />
            </View>

            <Text style={{ fontSize: 13, fontWeight: "400", color: colors.muted, marginBottom: 6 }}>メールアドレス</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="example@email.com"
              placeholderTextColor={colors.muted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              style={{
                minHeight: 48,
                borderRadius: 6,
                paddingHorizontal: 14,
                fontSize: 16,
                color: colors.foreground,
                backgroundColor: colors.surface,
                marginBottom: 14,
              }}
            />

            <Text style={{ fontSize: 13, fontWeight: "400", color: colors.muted, marginBottom: 6 }}>パスワード</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="6文字以上"
              placeholderTextColor={colors.muted}
              secureTextEntry
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              style={{
                minHeight: 48,
                borderRadius: 6,
                paddingHorizontal: 14,
                fontSize: 16,
                color: colors.foreground,
                backgroundColor: colors.surface,
                marginBottom: 18,
              }}
            />

            {error && <ErrorBanner message={error} style={{ marginBottom: 14 }} />}

            {message && (
              <View style={{ backgroundColor: `${colors.success}1F`, borderRadius: 6, padding: 12, marginBottom: 14 }}>
                <Text style={{ color: colors.foreground, fontSize: 14, lineHeight: 20 }}>{message}</Text>
              </View>
            )}

            <Pressable
              onPress={() => void handleSubmit()}
              disabled={loading}
              style={({ pressed }) => [
                {
                  height: 52,
                  borderRadius: 6,
                  backgroundColor: colors.primary,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: loading ? 0.7 : 1,
                  transform: [{ scale: pressed ? 0.98 : 1 }],
                },
                shadowPrimary,
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={{ color: colors.onPrimary, fontSize: 16, fontWeight: "600" }}>
                  {mode === "signin" ? "ログイン" : "アカウント作成"}
                </Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
