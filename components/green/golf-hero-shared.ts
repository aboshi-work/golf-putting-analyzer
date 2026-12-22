export type GolfVariant = "start" | "home";
/** 用意してある絵の構図。short は背の低い縦画面（ブラウザのバーが出ている iPhone など）、wide は PC など横長の画面用 */
export type GolfClip = "start" | "short" | "home" | "wide";
export type GolfHeroProps = { variant: GolfVariant; width: number; height: number; label: string };

/** 動画の1コマ目と同じ静止画。動画が始まるまでと、動画を使えない端末で出す。作り直し方は scripts/hero/README.md */
export const GOLF_POSTER: Record<GolfClip, number> = {
  start: require("@/assets/images/golf-start.webp"),
  short: require("@/assets/images/golf-short.webp"),
  home: require("@/assets/images/golf-home.webp"),
  wide: require("@/assets/images/golf-wide.webp"),
};

/** 画面の縦横比に合う構図を選ぶ */
export function golfClip(variant: GolfVariant, width: number, height: number): GolfClip {
  const ratio = width / height;
  if (variant === "home") return ratio > 1.25 ? "wide" : "home";
  return ratio > 0.85 ? "wide" : ratio > 0.53 ? "short" : "start";
}

/** 画面の主役になる深緑（明暗どちらの表示でも同じ） */
export const DEEP_GREEN = "#0E3B2A";
/** 空の上に題名を置くための影の色 */
export const SKY_SHADE = "#123244";
/** 芝の上に文字を置くための影の色。緑を強くすると作り物に見えるので、ほぼ黒にする */
export const SCENE_SHADE = "#08110C";
export const ON_GREEN = "#FFFFFF";
/** 深緑の上の補助の文字 */
export const ON_GREEN_MUTED = "#D3E2DA";
