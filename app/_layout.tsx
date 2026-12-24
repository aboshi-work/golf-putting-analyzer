import "@/global.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { useEffect, useMemo, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { Platform } from "react-native";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Rect } from "react-native-safe-area-context";

import { trpc, createTRPCClient } from "@/lib/trpc";
import { afterLoginPath } from "@/lib/pending-invite";
import { registerServiceWorker } from "@/lib/service-worker";
import { startSync } from "@/lib/sync";
import { SessionProvider, useIsDemo, useSession } from "@/lib/session-context";
import { AnimatedSplash } from "@/components/animated-splash";

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };

export const unstable_settings = {
  anchor: "(tabs)",
};

/** Auth guard: redirects to /login when unauthenticated */
function AuthGuard() {
  const session = useSession();
  const isDemo = useIsDemo();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    // session === undefined means "still loading"
    if (session === undefined) return;

    const currentRoute = segments[0] as string | undefined;
    const isPublicRoute =
      currentRoute === "login" ||
      currentRoute === "oauth" ||
      currentRoute === "intro" ||
      currentRoute === "invite";

    if (!session && !isPublicRoute) {
      router.replace("/login");
    } else if (session && (currentRoute === "login" || currentRoute === "oauth")) {
      if (isDemo) {
        router.replace("/(tabs)");
        return;
      }
      let alive = true;
      void afterLoginPath().then((path) => alive && router.replace(path as never));
      return () => {
        alive = false;
      };
    }
  }, [session, isDemo, segments]);

  // 確認メールのリンクなど、ログイン画面を通らずにログインしたときも、途中だった招待へ戻す
  useEffect(() => {
    if (!session || isDemo) return;
    void afterLoginPath().then((path) => path === "/invite" && router.replace(path as never));
    // ログインした時だけ調べる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [Boolean(session), isDemo]);

  return null;
}

/**
 * 認証ガード・ルーティング・ブランドスプラッシュをまとめる内側シェル。
 * SessionProvider 配下に置くことで useSession() を参照できる。
 */
function AppShell() {
  const session = useSession();
  const isDemo = useIsDemo();
  const [splashVisible, setSplashVisible] = useState(true);
  const signedIn = Boolean(session) && !isDemo;

  useEffect(() => (signedIn ? startSync() : undefined), [signedIn]);
  useEffect(registerServiceWorker, []);

  return (
    <>
      <AuthGuard />
      {/* Default to hiding native headers so raw route segments don't appear */}
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="login" />
        <Stack.Screen name="oauth/callback" />
        <Stack.Screen name="invite" />
      </Stack>
      <StatusBar style="auto" />
      {splashVisible && (
        <AnimatedSplash
          // 認証状態が解決するまで（＝ログイン/ホームのちらつき防止）スプラッシュを維持
          ready={session !== undefined}
          onHidden={() => setSplashVisible(false)}
        />
      )}
    </>
  );
}

export default function RootLayout() {
  // 読み込みを待たずに表示する（起動画面の間に終わる）
  useFonts({
    NumThin: require("@/assets/fonts/NumThin.ttf"),
    NumLight: require("@/assets/fonts/NumLight.ttf"),
  });
  const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  // Create clients once and reuse them
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Disable automatic refetching on window focus for mobile
            refetchOnWindowFocus: false,
            // Retry failed requests once
            retry: 1,
            // Cache data for 5 minutes (reduces redundant API calls on tab switch)
            staleTime: 1000 * 60 * 5,
            // Keep unused data in cache for 10 minutes
            gcTime: 1000 * 60 * 10,
          },
        },
      }),
  );
  const [trpcClient] = useState(() => createTRPCClient());

  // Ensure minimum padding for top and bottom on mobile
  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? { insets: initialInsets, frame: initialFrame };
    return {
      ...metrics,
      insets: {
        ...metrics.insets,
        top: Math.max(metrics.insets.top, 16),
        bottom: Math.max(metrics.insets.bottom, 12),
      },
    };
  }, [initialInsets, initialFrame]);

  const content = (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          <SessionProvider>
            <AppShell />
          </SessionProvider>
        </QueryClientProvider>
      </trpc.Provider>
    </GestureHandlerRootView>
  );

  return (
    <ThemeProvider>
      <SafeAreaProvider initialMetrics={providerInitialMetrics}>
        {content}
      </SafeAreaProvider>
    </ThemeProvider>
  );
}
