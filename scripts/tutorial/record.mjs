// 使い方の動画の元になる、アプリの操作を録画する（デモのデータだけを使う）。
// 使い方: node record.mjs <アプリのアドレス> <出力フォルダ> [live|scan|replay|analysis …]
//   scan は PHOTOS=<cards.ts の出力と、撮った写真 photo-out.jpg・photo-in.jpg を入れたフォルダ> が要る。読み取りの返事は、AI を呼ばずにここから返す
//   playwright を入れたフォルダから動かす（scripts/tutorial/README.md）
// 出力: <名前>/*.jpg（画面のコマ）と <名前>/log.json（コマの時刻・字幕・指・音・寄る場所）
import { Buffer } from "node:buffer";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const { chromium } = createRequire(path.join(process.cwd(), "x.js"))("playwright");

const [url, out, ...only] = process.argv.slice(2);
const W = 390, H = 763; // 844 から、上の時計の帯 47 と、下の余白 34 を引いた高さ
const X = 3; // 画面の録画は CSS の大きさでしか録れないので、3倍に広げた枠の中でアプリを動かす
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 1本ずつの台本。say=字幕、look=寄る場所（画面の縦位置0〜1と倍率）、tap/drag=指 */
const CLIPS = {
  live: { from: "/", async play(s) {
    await s.say("ラウンドを始める", "ホームのボタンから", 1700);
    await s.tap(s.text("ラウンドを始める")); await s.page.waitForURL(/new-round/); await wait(900);
    await s.say("コースを選ぶ", "前に使ったコースは押すだけ", 1100);
    await s.tap(s.text("多治見カントリークラブ")); await wait(700);
    await s.tap(s.text("1番ホールへ")); await s.page.waitForURL(/hole-input/); await wait(700);
    await s.say("何のパット？", "1打目が入れば何のスコアか", 900, [0.12, 1.3]);
    await s.tap(s.text("バーディ")); await wait(900);
    await s.say("パット数を選ぶ", "カップインまでの数", 700);
    await s.tap(s.button("2")); await wait(1000);
    await s.say("打った場所に、ボールを置く", "指でなぞって動かせる", 1000, [0.5, 1.2]);
    const g = await s.page.locator('[aria-label*="ボールを置く場所"]').first().boundingBox();
    const cx = (g.x + g.width / 2) / X, cy = (g.y + g.height / 2) / X;
    await s.drag([cx + 14, cy + 20], [cx + 62, cy + 88]);
    await s.say("距離とラインが、一度に入る", "細かい数字は、後から直せる", 2300);
    await s.say("次のホールへ", "ここまで4回押すだけ", 900, [0.9, 1.2]);
    await s.tap(s.text("2番へ")); await wait(900);
    await s.say("電波がなくても大丈夫", "スマホに残り、つながると自動で送る", 2600, [0.5, 1]);
  } },
  scan: { from: "/scan-card", async play(s) {
    await s.say("カードを撮る", "OUT と IN を1枚ずつ", 1300, [0.3, 1.15]);
    s.photo("out"); await s.tap(s.text("撮影する"), "shutter"); await s.text("撮り直す").waitFor(); await wait(900);
    s.photo("in"); await s.tap(s.text("撮影する"), "shutter"); await s.text("2枚を読み取る").waitFor(); await wait(1000);
    await s.say("「読み取る」を押す", "ふだんは7〜20秒。動画では短くしています", 700, [0.9, 1.15]);
    await s.tap(s.text("2枚を読み取る")); await s.page.waitForURL(/ocr-review/); s.look(0.5, 1); await wait(400);
    await s.say("18ホール分を、自動で読み取る", "距離・傾斜・曲がり・パット数", 2600);
    await s.say("迷った所だけ、教えてくれる", "「次の要確認へ」を押す", 1000, [0.9, 1.2]);
    await s.tap(s.text("次の要確認へ")); await wait(900);
    await s.say("カードの写真と見比べる", "合っていれば「このままでOK」", 2200, [0.3, 1.25]);
    await s.tap(s.text("画像と同じなので、このままでOK")); await wait(900);
    await s.say("最後に保存", "1ラウンドの記録が完成", 1100, [0.9, 1.2]);
    await s.tap(s.page.locator("text=/ホールを保存/ >> visible=true").first(), "done"); await wait(1900);
  } },
  replay: { from: "/round/demo-r22", async play(s) {
    await s.say("ラウンドを開く", "履歴から、見たい日を押す", 2100);
    await s.scroll(545);
    await s.say("18ホールが、1枚のグリーンに", "白は1パット、黒は3パット", 2400, [0.32, 1.12]);
    await s.say("番号を押す", "そのホールのパットが転がる", 900);
    await s.tap(s.page.locator("svg text", { hasText: /^15$/ }).last(), "putt"); await wait(4600);
    await s.say("外した理由が見えてくる", "距離・傾斜・残した距離", 2300);
  } },
  analysis: { from: "/analytics", async play(s) {
    await s.say("何打、損しているか", "同じ腕前の平均と比べた数字", 2700, [0.28, 1.15]);
    await s.scroll(560);
    await s.say("得意な場所、苦手な場所", "明るいほど得、暗いほど損", 2900, [0.45, 1.05]);
    await s.tap(s.text("距離")); await wait(700);
    await s.say("どの距離で損したか", "練習する距離が決まる", 2700, [0.3, 1.15]);
    await s.tap(s.text("概要")); await wait(700);
    await s.show(s.page.locator("text=/練習の優先順位|伸びしろ|先に練習/ >> visible=true").first());
    await s.say("次に練習することが分かる", "効果の大きい順に出る", 3000, [0.4, 1.1]);
  } },
};

const browser = await chromium.launch({ channel: "msedge" });
async function record(name) {
  const dir = path.join(out, name);
  fs.mkdirSync(dir, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: W * X, height: H * X }, hasTouch: true, locale: "ja-JP", serviceWorkers: "block" });
  await ctx.addInitScript((scan) => {
    if (scan) {
      // デモでは読み取れないので、仮のログインで開く。接続先を https://placeholder.supabase.co にして組み立てたアプリだけで動く
      const token = `a.${btoa(JSON.stringify({ sub: "u1", exp: 4e9 }))}.c`;
      localStorage.setItem("sb-placeholder-auth-token", JSON.stringify({ access_token: token, refresh_token: "r", token_type: "bearer", expires_in: 9e5, expires_at: 4e9, user: { id: "u1", email: "test@example.com", app_metadata: {}, user_metadata: {}, aud: "authenticated", created_at: "2026-01-01T00:00:00Z" } }));
    } else localStorage.setItem("putting_analyzer_demo_mode", "1");
    localStorage.setItem("putting_analyzer_install_hidden", "1");
  }, name === "scan");
  await ctx.route("https://placeholder.supabase.co/**", (q) => q.abort());
  const top = await ctx.newPage();
  top.setDefaultTimeout(8000);
  // 右下の隅の点は、画面が止まっている間もコマを出させるため（無いと、切り替わった直後の1コマが届かない）。スマホの丸い角に隠れる
  await top.route("**/__frame", (q) => q.fulfill({ contentType: "text/html", body: `<body style="margin:0;overflow:hidden"><iframe name="app" src="${CLIPS[name].from}" style="border:0;width:${W}px;height:${H}px;transform:scale(${X});transform-origin:0 0"></iframe><style>@keyframes b{to{opacity:.4}}</style><i style="position:fixed;right:0;bottom:0;width:2px;height:2px;background:#888;animation:b .24s steps(2) infinite"></i>` }));
  await top.goto(`${url}/__frame`);
  await wait(1800);
  const page = top.frame("app");
  // パソコン用のスクロールバーは、スマホには出ない
  await page.addStyleTag({ content: "*{scrollbar-width:none!important}::-webkit-scrollbar{display:none!important}" });
  // デモの帯は、本人のデータで使う画面には出ないので隠す
  await page.evaluate(() => {
    const t = [...document.querySelectorAll("*")].filter((e) => e.children.length === 0 && /デモを表示中/.test(e.textContent)).map((e) => e.parentElement);
    t.forEach((e) => (e.style.display = "none"));
  });
  if (name === "scan") {
    const dir = process.env.PHOTOS, cards = JSON.parse(fs.readFileSync(path.join(dir, "cards.json"), "utf8")), preview = {};
    for (const side of ["out", "in"]) {
      const q = await (await browser.newContext({ viewport: { width: 1700, height: 2040 } })).newPage();
      await q.setContent(`<body style="margin:0">${fs.readFileSync(path.join(dir, `card-${side}.svg`), "utf8")}<style>svg{width:1700px;height:2040px;display:block}</style>`);
      preview[side] = (await q.screenshot({ type: "jpeg", quality: 85 })).toString("base64");
      await q.context().close();
    }
    await top.route("**/api/trpc/ocr.analyzeCard**", async (q) => {
      const sides = Object.values(JSON.parse(q.request().postData())).map((v) => v.json.sideHint); // 2枚分がまとめて届く
      await wait(1700);
      const reply = (side) => ({ success: true, side, ...cards[side], preview: preview[side], meta: { rectified: true, rotation: 0, blurry: false, models: ["a", "b"], verified: true } });
      await q.fulfill({ contentType: "application/json", body: JSON.stringify(sides.map((side) => ({ result: { data: { json: reply(side) } } }))) });
    });
  }
  const cdp = await ctx.newCDPSession(top);
  const log = { frames: [], events: [] };
  let t0 = null, n = 0;
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    void cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    t0 ??= metadata.timestamp;
    const file = `${String(n++).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(dir, file), Buffer.from(data, "base64"));
    log.frames.push([metadata.timestamp - t0, file]);
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: W * X, maxHeight: H * X, everyNthFrame: 1 });
  while (t0 === null) await wait(20);
  const now = () => Date.now() / 1000 - t0;
  const add = (type, v = {}) => log.events.push({ t: now(), type, ...v });
  const touch = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x * X, y: y * X }] });
  const s = {
    page,
    text: (t) => page.locator(`text="${t}" >> visible=true`).first(),
    button: (t) => page.locator(`[role=button]:has(>:text-is("${t}")) >> visible=true`).first(),
    /** 次に開くカメラに、撮った写真を渡す */
    photo: (side) => top.once("filechooser", (c) => void c.setFiles(path.join(process.env.PHOTOS, `photo-${side}.jpg`))),
    look: (y, zoom) => add("look", { y, zoom }),
    async say(title, sub, ms, look) {
      add("say", { title, sub });
      if (look) add("look", { y: look[0], zoom: look[1] });
      await wait(ms);
    },
    async tap(target, name = "tap") {
      const b = await target.boundingBox();
      if (!b) throw new Error("押す所が見つからない");
      const x = (b.x + b.width / 2) / X, y = (b.y + b.height / 2) / X;
      if (x < 0 || x > W || y < 0 || y > H) throw new Error(`押す所が画面の外 ${x},${y}`);
      add("finger", { x, y, to: "down" });
      await wait(420);
      add("sound", { name });
      await touch("touchStart", x, y); await wait(60); await touch("touchEnd");
      add("finger", { x, y, to: "up" });
    },
    async drag([x0, y0], [x1, y1]) {
      add("finger", { x: x0, y: y0, to: "down" });
      await wait(380);
      add("sound", { name: "tap" });
      await touch("touchStart", x0, y0);
      for (let i = 1; i <= 45; i++) {
        const k = i / 45, e = k * k * (3 - 2 * k), x = x0 + (x1 - x0) * e, y = y0 + (y1 - y0) * e;
        await touch("touchMove", x, y); add("finger", { x, y, to: "move" }); await wait(26);
      }
      await wait(200); await touch("touchEnd");
      add("sound", { name: "place" }); add("finger", { x: x1, y: y1, to: "up" });
    },
    /** いちばん大きいスクロールの場所を、なめらかに動かす */
    scroll: (y) => page.evaluate(async (y) => {
      const e = [...document.querySelectorAll("div")].filter((d) => d.scrollHeight > d.clientHeight + 40 && d.clientHeight > 300 && /auto|scroll/.test(getComputedStyle(d).overflowY)).sort((a, b) => b.scrollHeight - a.scrollHeight)[0];
      const y0 = e.scrollTop, t0 = performance.now();
      await new Promise((r) => { const f = () => { const k = Math.min(1, (performance.now() - t0) / 1100), q = k * k * (3 - 2 * k); e.scrollTop = y0 + (y - y0) * q; if (k < 1) requestAnimationFrame(f); else r(); }; f(); });
    }, y),
    async show(target) {
      const y = await target.evaluate((el) => { let e = el; while (e && !(e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY))) e = e.parentElement; return e.scrollTop + el.getBoundingClientRect().top - 150; });
      await s.scroll(y);
    },
  };
  let error = null;
  try { await CLIPS[name].play(s); } catch (e) { error = e; await top.screenshot({ path: path.join(out, `${name}-error.png`) }); }
  log.end = now();
  await cdp.send("Page.stopScreencast").catch(() => {});
  fs.writeFileSync(path.join(dir, "log.json"), JSON.stringify(log));
  console.log(name, error ? `失敗: ${error.message.slice(0, 200)}` : "OK", `${log.end.toFixed(1)}秒`, `${log.frames.length}コマ`);
  await ctx.close();
}
// 同時に録ると、動きがかくつくので1本ずつ
for (const name of only.length ? only : Object.keys(CLIPS)) await record(name);
await browser.close();
