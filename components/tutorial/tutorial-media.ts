import type { TutorialId } from "@/lib/tutorials";

/** intro = ログイン画面から見る紹介動画（app/intro.tsx） */
export type VideoId = TutorialId | "intro";

export const TUTORIAL_VIDEO: Record<VideoId, number> = {
  intro: require("@/assets/video/intro.mp4"),
  live: require("@/assets/video/tutorial-live.mp4"),
  scan: require("@/assets/video/tutorial-scan.mp4"),
  replay: require("@/assets/video/tutorial-replay.mp4"),
  analysis: require("@/assets/video/tutorial-analysis.mp4"),
};
export const TUTORIAL_POSTER: Record<VideoId, number> = {
  intro: require("@/assets/images/intro.webp"),
  live: require("@/assets/images/tutorial-live.webp"),
  scan: require("@/assets/images/tutorial-scan.webp"),
  replay: require("@/assets/images/tutorial-replay.webp"),
  analysis: require("@/assets/images/tutorial-analysis.webp"),
};
export type TutorialVideoProps = { id: VideoId; title: string; width: number; height: number; onEnd: () => void; onError: () => void };
