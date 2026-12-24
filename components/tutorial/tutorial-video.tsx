import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";

import { TUTORIAL_VIDEO, type TutorialVideoProps } from "./tutorial-media";

/** 使い方の動画（iPhone・Android アプリ）。Web は tutorial-video.web.tsx */
export function TutorialVideo({ id, title, width, height, onEnd, onError }: TutorialVideoProps) {
  const player = useVideoPlayer(TUTORIAL_VIDEO[id], (p) => p.play());
  useEventListener(player, "playToEnd", onEnd);
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error") onError();
  });
  return <VideoView player={player} accessibilityLabel={`動画　${title}`} contentFit="contain" style={{ width, height, borderRadius: 6 }} />;
}
