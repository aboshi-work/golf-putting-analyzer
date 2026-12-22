/** 分析タブ。表示は components/analysis/analysis-view.tsx */
import { useCallback, useState } from "react";
import { ActivityIndicator } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { AnalysisView } from "@/components/analysis/analysis-view";
import { ScreenContainer } from "@/components/screen-container";
import { useBaseline } from "@/hooks/use-baseline";
import { useColors } from "@/hooks/use-colors";
import { getRoundsWithHoles, getUserProfile } from "@/lib/storage";
import type { Round } from "@/lib/types";

export default function AnalyticsScreen() {
  const colors = useColors();
  const [rounds, setRounds] = useState<Round[]>([]);
  const [handicap, setHandicap] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [baseline, setBaseline] = useBaseline(handicap);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      Promise.all([getRoundsWithHoles(), getUserProfile().catch(() => null)])
        .then(([r, p]) => {
          if (!alive) return;
          setRounds(r);
          setHandicap(p?.handicap ?? null);
        })
        .catch((e) => console.warn("[analytics] load failed", e))
        .finally(() => alive && setLoading(false));
      return () => {
        alive = false;
      };
    }, []),
  );

  if (loading) {
    return (
      <ScreenContainer className="items-center justify-center">
        <ActivityIndicator size="large" color={colors.primary} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <AnalysisView rounds={rounds} baseline={baseline} setBaseline={setBaseline} />
    </ScreenContainer>
  );
}
