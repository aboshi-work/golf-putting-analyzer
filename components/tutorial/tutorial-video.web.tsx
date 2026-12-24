import { Asset } from "expo-asset";
import { useEffect, useRef } from "react";

import { TUTORIAL_POSTER, TUTORIAL_VIDEO, type TutorialVideoProps } from "./tutorial-media";

const uriOf = (module: number) => Asset.fromModule(module).uri;

/** 使い方の動画（Web）。動画の選択を押した直後に出すので、音付きのまま始められる。止められたら、再生ボタンを押してもらう */
export function TutorialVideo({ id, title, width, height, onEnd, onError }: TutorialVideoProps) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    void ref.current?.play().catch(() => undefined);
  }, [id]);
  return (
    <video
      key={id}
      ref={ref}
      src={uriOf(TUTORIAL_VIDEO[id])}
      poster={uriOf(TUTORIAL_POSTER[id])}
      controls
      playsInline
      preload="metadata"
      aria-label={`動画　${title}`}
      onEnded={onEnd}
      onError={onError}
      style={{ width, height, display: "block", backgroundColor: "#0E1A13", borderRadius: 6, objectFit: "contain" }}
    />
  );
}
