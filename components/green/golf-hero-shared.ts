import type { GolfVariant } from "./golf-scene-core";

export type GolfHeroProps = { variant: GolfVariant; width: number; height: number; label: string };

/** 3D と同じ場面の静止画。3D の準備ができるまでと、3D を使えない端末で出す。場面を変えたら、golf-scene-core.ts を quality: "high"・時刻 0 で描画して作り直す */
export const GOLF_POSTER: Record<GolfVariant, number> = {
  start: require("@/assets/images/golf-start.jpg"),
  home: require("@/assets/images/golf-home.jpg"),
};

/** 画面の主役になる深緑（明暗どちらの表示でも同じ） */
export const DEEP_GREEN = "#0E3B2A";
export const ON_GREEN = "#FFFFFF";
/** 深緑の上の補助の文字 */
export const ON_GREEN_MUTED = "#D3E2DA";
