import { useState, useCallback } from "react";
import { useRouter } from "expo-router";
import { useFocusEffect } from "@react-navigation/native";

import { ScreenContainer } from "@/components/screen-container";
import { HomeDashboard } from "@/components/home-dashboard";
import { useBaseline } from "@/hooks/use-baseline";
import { useSyncStatus } from "@/hooks/use-sync-status";
import { setDemoMode } from "@/lib/demo-mode";
import { openPrintCard } from "@/lib/print-card";
import { listCards } from "@/lib/photo-box";
import { useIsDemo } from "@/lib/session-context";
import { getRoundsWithHoles, getUserProfile } from "@/lib/storage";
import { flush } from "@/lib/sync";
import { Round, UserProfile } from "@/lib/types";

export default function HomeScreen() {
  const router = useRouter();
  const isDemo = useIsDemo();
  const [rounds, setRounds] = useState<Round[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [waitingCards, setWaitingCards] = useState(0);
  const [baseline] = useBaseline(profile?.handicap);

  const { refreshed } = useSyncStatus();

  const loadData = useCallback(async () => {
    // 認証は (tabs)/_layout のガードで解決済み。ここでは取得失敗のみ握りつぶす。
    try {
      const [roundsData, profileData, cards] = await Promise.all([getRoundsWithHoles(), getUserProfile(), listCards()]);
      setRounds(roundsData);
      setProfile(profileData);
      setWaitingCards(cards.length);
    } catch (error) {
      console.warn("[home] loadData failed:", error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      // eslint-disable-next-line react-hooks/exhaustive-deps -- 新しい記録が遅れて届いたら読み直す
    }, [loadData, refreshed])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await flush();
    await loadData();
    setRefreshing(false);
  }, [loadData]);

  return (
    <ScreenContainer edges={["left", "right"]}>
      <HomeDashboard
        rounds={rounds}
        profile={profile}
        baseline={baseline}
        isDemo={isDemo}
        waitingCards={waitingCards}
        refreshing={refreshing}
        onRefresh={onRefresh}
        onNewRound={() => router.push("/new-round" as never)}
        onScan={() => router.push("/scan-card" as never)}
        onPrintCard={() => void openPrintCard()}
        onOpenAnalytics={() => router.push("/(tabs)/analytics")}
        onOpenRounds={() => router.push("/(tabs)/rounds")}
        onOpenRound={(id, hole) => router.push(`/round/${id}${hole ? `?hole=${hole}` : ""}` as never)}
        onStartRound={() => router.push("/new-round?mode=live" as never)}
        onContinueRound={(id, hole) => router.push(`/hole-input/${id}?hole=${hole}` as never)}
        onOpenTutorial={() => router.push("/tutorial" as never)}
        onExitDemo={() => void setDemoMode(false)}
      />
    </ScreenContainer>
  );
}
