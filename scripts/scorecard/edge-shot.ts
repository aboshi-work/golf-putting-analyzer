/**
 * HTML を Microsoft Edge のヘッドレス（コマンドライン）で PNG に撮る。
 * Playwright の page.screenshot が Edge 158 で止まる（2026-11-26）ため、試し写真とお手本の生成はこちらを使う。
 * EDGE_BIN でブラウザの場所を変えられる（Chrome でも可）。
 */
import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const EDGE = process.env.EDGE_BIN ?? "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge";

function shotArgs(html: string, width: number, height: number, outPng: string, scale: number): string[] {
  const dir = mkdtempSync(path.join(os.tmpdir(), "card-shot-"));
  const file = path.join(dir, "page.html");
  writeFileSync(file, html);
  return [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    `--force-device-scale-factor=${scale}`,
    `--user-data-dir=${path.join(dir, "profile")}`,
    `--window-size=${width},${height}`,
    "--virtual-time-budget=6000",
    `--screenshot=${outPng}`,
    `file://${file}`,
  ];
}

export function edgeScreenshot(html: string, width: number, height: number, outPng: string): void {
  execFileSync(EDGE, shotArgs(html, width, height, outPng, 1), { stdio: "ignore", timeout: 120000 });
}

/** 並列に撮るときはこちら。scale を上げるとスマホ写真なみの画素数になる。Edge はまれに固まるので、25秒で打ち切って1回だけやり直す */
export async function edgeScreenshotAsync(html: string, width: number, height: number, outPng: string, scale = 1): Promise<void> {
  const once = () =>
    new Promise<void>((resolve, reject) =>
      execFile(EDGE, shotArgs(html, width, height, outPng, scale), { timeout: 25000 }, (e) => (e ? reject(e) : resolve())),
    );
  await once().catch(once);
}
