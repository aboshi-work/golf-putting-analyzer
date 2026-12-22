/**
 * ゴルフ場の場面（Web）。Blender で描いた 3D の動画を流す（作り方は scripts/hero/README.md）。
 *  - 先に1コマ目と同じ静止画を出し、動画が動き始めたら重ねる
 *  - スタート画面は繰り返す。ホームは1回転がしたら止める（電池のため）
 *  - 画面の外・裏のタブでは止める
 *  - 「視差効果を減らす」・通信量の節約・自動再生できない端末（低電力モードなど）では静止画のまま
 */
import { Asset } from "expo-asset";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { GOLF_POSTER, golfClip, type GolfClip, type GolfHeroProps } from "./golf-hero-shared";

const CLIP: Record<GolfClip, number> = {
  start: require("@/assets/video/golf-start.mp4"),
  short: require("@/assets/video/golf-short.mp4"),
  home: require("@/assets/video/golf-home.mp4"),
  wide: require("@/assets/video/golf-wide.mp4"),
};
/** 横に長く切り取るとき、旗の先が切れないように上寄りを見せる */
const POSITION: Record<GolfClip, string> = { start: "50% 50%", short: "50% 40%", home: "50% 0%", wide: "50% 12%" };

const uriOf = (module: number) => Asset.fromModule(module).uri;

export function GolfHero({ variant, width, height, label }: GolfHeroProps) {
  const hostRef = useRef<View>(null);
  const [playing, setPlaying] = useState(false);
  const clip = golfClip(variant, width, height);
  const fit = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: POSITION[clip] } as const;

  useEffect(() => {
    const host = hostRef.current as unknown as HTMLDivElement | null;
    const saveData = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
    if (!host || saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const video = document.createElement("video");
    // iOS は、消音とその場での再生を指定しないと自動で始まらない
    video.muted = true;
    video.defaultMuted = true;
    video.playsInline = true;
    video.setAttribute("aria-hidden", "true");
    video.tabIndex = -1;
    video.disablePictureInPicture = true;
    video.loop = variant === "start";
    video.preload = "auto";
    video.style.cssText = `position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:${POSITION[clip]};pointer-events:none`;
    video.src = uriOf(CLIP[clip]);

    let onScreen = true;
    const update = () => {
      if (onScreen && !document.hidden) {
        if (!video.ended) video.play().catch(() => undefined); // 自動再生できなければ静止画のまま
      } else {
        video.pause();
      }
    };
    const onTime = () => {
      if (video.currentTime > 0) setPlaying(true);
    };
    const onError = () => setPlaying(false);
    video.addEventListener("timeupdate", onTime);
    video.addEventListener("error", onError);
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      update();
    });
    io.observe(host);
    document.addEventListener("visibilitychange", update);
    host.appendChild(video);

    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", update);
      video.removeEventListener("timeupdate", onTime);
      video.removeEventListener("error", onError);
      video.pause();
      video.removeAttribute("src");
      video.load(); // 読み込みを止めて、メモリを返す
      video.remove();
      setPlaying(false);
    };
  }, [variant, clip]);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ position: "absolute", left: 0, top: 0, width, height, overflow: "hidden", backgroundColor: "#4F6B34" }}>
      <img src={uriOf(GOLF_POSTER[clip])} alt="" aria-hidden style={fit} />
      <View ref={hostRef} style={{ position: "absolute", left: 0, top: 0, width, height, opacity: playing ? 1 : 0 }} />
    </View>
  );
}
