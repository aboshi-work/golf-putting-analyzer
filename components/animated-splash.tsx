/**
 * 起動画面。スタート画面の動画の1コマ目と同じ静止画を出し、そのまま動画へつなげる。
 * 認証の確認が終わり、最低表示時間が過ぎたら消える。タップするとすぐ消える。
 */
import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { DEEP_GREEN, GOLF_POSTER, golfClip } from "@/components/green/golf-hero-shared";
import { StartTitle } from "@/components/green/start-title";

type Props = {
  /** アプリ側の準備完了（= 認証状態が解決した）か */
  ready: boolean;
  /** フェードアウト完了でアンマウントを依頼するコールバック */
  onHidden: () => void;
};

export function AnimatedSplash({ ready, onHidden }: Props) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [minElapsed, setMinElapsed] = useState(false);
  const [skip, setSkip] = useState(false);
  const opacity = useSharedValue(1);

  useEffect(() => {
    const t = setTimeout(() => setMinElapsed(true), 1100);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if ((ready && minElapsed) || skip) {
      opacity.value = withTiming(0, { duration: 320, easing: Easing.out(Easing.quad) }, (fin) => {
        if (fin) runOnJS(onHidden)();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, minElapsed, skip]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { backgroundColor: DEEP_GREEN, zIndex: 999, elevation: 999 }, style]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size.w > 0 && <Image source={GOLF_POSTER[golfClip("start", size.w, size.h)]} style={{ position: "absolute", width: size.w, height: size.h }} resizeMode="cover" />}
      {size.w > 0 && <StartTitle width={size.w} height={size.h} />}
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setSkip(true)} accessibilityRole="button" accessibilityLabel="タップして続ける" />
    </Animated.View>
  );
}
