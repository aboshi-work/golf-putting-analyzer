/** ゴルフ場の場面（ネイティブ用）。Web は golf-hero.web.tsx が 3D で描く。ネイティブでは同じ場面の静止画を出す */
import { Image } from "react-native";

import type { GolfHeroProps } from "./golf-hero-shared";
import { GOLF_POSTER } from "./golf-hero-shared";

export function GolfHero({ variant, width, height, label }: GolfHeroProps) {
  return <Image source={GOLF_POSTER[variant]} accessibilityLabel={label} style={{ position: "absolute", left: 0, top: 0, width, height }} resizeMode="cover" />;
}
