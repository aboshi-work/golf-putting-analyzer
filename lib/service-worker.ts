import { Platform } from "react-native";

/** 圏外でも開けるようにする（本番の Web だけ。sw.js は書き出しのあとに scripts/pwa/build-sw.mjs が作る） */
export function registerServiceWorker(): void {
  if (Platform.OS !== "web" || process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch((e) => console.warn("[sw] register failed", e));
}
