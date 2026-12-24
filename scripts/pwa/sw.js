/**
 * 圏外でもアプリを開くための Service Worker。build-sw.mjs が __VERSION__ と __FILES__ を埋めて dist/sw.js に書く。
 *  - アプリ本体（画面・書体・画像）は入れたときに全部しまう
 *  - ページを開くときはサーバーが先。2秒返事が無ければ、しまってある画面を出す
 *  - API・ログイン・動画には手を出さない（記録の保存は lib/sync.ts が受け持つ）
 */
/* global __FILES__ */
const CACHE = "putting-__VERSION__";
const FILES = __FILES__;
const SHELL = "/";
const NAVIGATION_WAIT_MS = 2000;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([SHELL, ...FILES].map((u) => new Request(u, { cache: "reload" })))));
});

// 新しい版は、開いている画面がすべて閉じてから入れ替わる（使っている途中の画面を壊さない）
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("putting-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function openPage(request) {
  const shell = await caches.match(SHELL, { cacheName: CACHE });
  const network = fetch(request).then((res) => (res.status >= 500 && shell ? shell : res));
  if (!shell) return network;
  const wait = new Promise((resolve) => setTimeout(() => resolve(shell), NAVIGATION_WAIT_MS));
  return Promise.race([network.catch(() => shell), wait]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") {
    // 印刷用のページなど、ファイルを直接開くときは触らない
    if (!/\.[a-z0-9]+$/i.test(url.pathname)) event.respondWith(openPage(request));
    return;
  }
  if (FILES.includes(decodeURI(url.pathname)) || FILES.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname, { cacheName: CACHE }).then((hit) => hit ?? fetch(request)));
  }
});
