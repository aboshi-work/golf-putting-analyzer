/** 見せてもらっている相手のラウンド詳細（見るだけ） */
import { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, Text, View, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { RoundResult, RoundTitle, useRoundView } from "@/components/round/round-view";
import { SharedBand } from "@/components/sharing/shared-band";
import { ErrorBanner } from "@/components/ui/error-banner";
import { useColors } from "@/hooks/use-colors";
import { defaultBaseline } from "@/hooks/use-baseline";
import { getSharedData, withSan } from "@/lib/sharing";
import type { Round } from "@/lib/types";

export default function SharedRoundScreen() {
  const colors = useColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { id, roundId } = useLocalSearchParams<{ id: string; roundId: string }>();
  const [round, setRound] = useState<Round | null>(null);
  const [owner, setOwner] = useState("相手");
  const [handicap, setHandicap] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const baseline = defaultBaseline(handicap);
  const view = useRoundView(round, baseline);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getSharedData(Number(id))
        .then((d) => {
          if (!alive) return;
          setOwner(withSan(d.ownerName));
          setHandicap(d.handicap);
          const r = d.rounds.find((x) => x.id === roundId) ?? null;
          setRound(r);
          setError(r ? null : "ラウンドが見つかりません");
        })
        .catch((e) => {
          if (!alive) return;
          setRound(null);
          setError(e instanceof Error ? e.message : String(e));
        });
      return () => {
        alive = false;
      };
    }, [id, roundId]),
  );

  const d = round ? new Date(`${round.date}T00:00:00`) : null;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SharedBand owner={owner} action="戻る" onPress={() => (router.canGoBack() ? router.back() : router.replace(`/shared/${id}` as never))} />
      {error && <ErrorBanner message={error} style={{ margin: 24 }} />}
      {!round && !error && <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 80 }} />}
      {round && view && d && (
        <ScrollView contentContainerStyle={{ alignItems: "center", paddingBottom: 40 }}>
          <View style={{ width: Math.min(width, 760) - 48, gap: 16, paddingTop: 20 }}>
            <View>
              <Text style={{ color: colors.muted, fontSize: 15, marginBottom: 4 }}>{`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`}</Text>
              <RoundTitle round={round} />
            </View>
            {view.played > 0 ? <RoundResult round={round} view={view} baseline={baseline} /> : <Text style={{ color: colors.muted, fontSize: 16 }}>ホールの記録がまだありません。</Text>}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
