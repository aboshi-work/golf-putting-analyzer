/**
 * ゴルフ場の 3D の場面（Web）。場面の中身は golf-scene-core.ts。
 *  - 先に同じ構図の静止画を出し、3D の準備ができたら切り替える
 *  - 画面の外・裏のタブでは止める。毎秒30コマまで
 *  - ホームは1回転がしたら止める（電池のため）。スタート画面は繰り返す
 *  - 「視差効果を減らす」設定・3D が使えない端末では静止画のまま
 */
import { useEffect, useRef, useState } from "react";
import { Image, View } from "react-native";

import { GOLF_POSTER, type GolfHeroProps } from "./golf-hero-shared";
import type { GolfScene } from "./golf-scene-core";

const FRAME_MS = 1000 / 30;
/** ホームで動かす長さ（秒）。カップインして旗が揺れているところで止まる */
const HOME_SECONDS = 9.5;

export function GolfHero({ variant, width, height, label }: GolfHeroProps) {
  const hostRef = useRef<View>(null);
  const sceneRef = useRef<GolfScene | null>(null);
  const sizeRef = useRef({ width, height });
  sizeRef.current = { width, height };
  const [live, setLive] = useState(false);

  useEffect(() => {
    const host = hostRef.current as unknown as HTMLDivElement | null;
    if (!host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let dead = false;
    let raf = 0;
    let last = 0;
    let clock = 0;
    let onScreen = true;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    canvas.setAttribute("aria-hidden", "true");

    const tick = (now: number) => {
      raf = 0;
      if (dead || !sceneRef.current || !onScreen || document.hidden) return;
      if (now - last >= FRAME_MS - 2) {
        // 止まっていた時間ぶん飛ばさない
        clock += Math.min(0.1, (now - last) / 1000);
        last = now;
        sceneRef.current.render(clock);
        if (variant === "home" && clock > HOME_SECONDS) return;
      }
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && !dead && sceneRef.current && !(variant === "home" && clock > HOME_SECONDS)) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (onScreen) wake();
    });
    io.observe(host);
    document.addEventListener("visibilitychange", wake);
    const onLost = (e: Event) => {
      e.preventDefault();
      setLive(false); // 静止画に戻す
    };
    canvas.addEventListener("webglcontextlost", onLost);

    Promise.all([import("three"), import("./golf-scene-core")])
      .then(([THREE, { createGolfScene }]) => {
        if (dead) return;
        const scene = createGolfScene(THREE, canvas, { variant, dpr: Math.min(2, window.devicePixelRatio || 1) });
        sceneRef.current = scene;
        scene.resize(sizeRef.current.width, sizeRef.current.height);
        scene.render(0);
        host.appendChild(canvas);
        setLive(true);
        wake();
      })
      .catch((e) => console.warn("[GolfHero] 3D を使えないため静止画を表示します:", e));

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", wake);
      canvas.removeEventListener("webglcontextlost", onLost);
      sceneRef.current?.dispose();
      sceneRef.current = null;
      canvas.remove();
    };
  }, [variant]);

  useEffect(() => {
    sceneRef.current?.resize(width, height);
    sceneRef.current?.render(variant === "home" ? HOME_SECONDS : 0);
  }, [width, height, variant]);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ position: "absolute", left: 0, top: 0, width, height, overflow: "hidden", backgroundColor: "#1C4A30" }}>
      <Image source={GOLF_POSTER[variant]} accessibilityElementsHidden style={{ position: "absolute", left: 0, top: 0, width, height, opacity: live ? 0 : 1 }} resizeMode="cover" />
      <View ref={hostRef} style={{ position: "absolute", left: 0, top: 0, width, height }} />
    </View>
  );
}
