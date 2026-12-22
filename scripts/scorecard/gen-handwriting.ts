/**
 * 本物の手書き数字（MNIST）を貼ったカードの「合成写真」を作る。gen-fixtures.ts はフォントの数字なので、
 * 実際の筆跡での読み取り率はこちらで測る（写真も数字データもリポジトリには入れない）。
 *
 *   npx tsx scripts/scorecard/gen-handwriting.ts <MNISTの場所> <出力先>
 *   FIXTURE_DIR=<出力先> npx tsx scripts/scorecard/eval-ocr.ts
 *
 * FLAT=1 を付けると、変形する前の「白紙」と「記入済み」を高解像度で書き出す（gen-rough.py がシワ・手ぶれを付ける材料）。
 *
 * MNIST は https://ossci-datasets.s3.amazonaws.com/mnist/ の t10k-images-idx3-ubyte と t10k-labels-idx1-ubyte（展開済み）。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { buildCardSvg, type CardFill, type FillRow, type MarkStyle } from "../../lib/scorecard/card-svg";
import { CARD_H, CARD_W, DATE_BOXES, ROWS, type CardSide, type MmRect } from "../../lib/scorecard/layout";
import { edgeScreenshotAsync } from "./edge-shot";

const [mnistDir, outDir] = process.argv.slice(2);
if (!mnistDir || !outDir) throw new Error("使い方: gen-handwriting.ts <MNISTの場所> <出力先>");

const images = readFileSync(path.join(mnistDir, "t10k-images-idx3-ubyte")).subarray(16);
const labels = readFileSync(path.join(mnistDir, "t10k-labels-idx1-ubyte")).subarray(8);
const byDigit = Array.from({ length: 10 }, (_, d) => [...labels.keys()].filter((i) => labels[i] === d));

function rng(seed: number) {
  let x = (seed * 2654435761) >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

/** 28×28 の濃さ → インク色＋透過の PNG */
function digitPng(index: number, [r, g, b]: [number, number, number]): string {
  const raw = Buffer.alloc(28 * (28 * 4 + 1));
  for (let y = 0; y < 28; y++)
    for (let x = 0; x < 28; x++) raw.set([r, g, b, images[index * 784 + y * 28 + x]], y * 113 + 1 + x * 4);
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(28, 0);
  head.writeUInt32BE(28, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]).toString("base64");
}

type Shot = { name: string; seed: number; side: CardSide; ink: "pen" | "pencil"; w: number; h: number; scale: number; transform: string; filter?: string; overlay?: string };
const SHADOW = "linear-gradient(118deg, rgba(20,18,14,.5) 0 38%, rgba(20,18,14,0) 43%)";
const SHOTS: Shot[] = [
  { name: "hw-phone-1", seed: 11, side: "out", ink: "pen", w: 1100, h: 1467, scale: 2, transform: "perspective(1600px) rotateX(9deg) rotateY(-6deg) rotateZ(2deg) scale(.95)" },
  { name: "hw-phone-2", seed: 12, side: "in", ink: "pencil", w: 1100, h: 1467, scale: 2, transform: "perspective(1600px) rotateX(-7deg) rotateY(8deg) rotateZ(-3deg) scale(.95)" },
  { name: "hw-phone-3", seed: 13, side: "out", ink: "pencil", w: 1100, h: 1467, scale: 2, transform: "perspective(1500px) rotateX(12deg) rotateZ(181deg) scale(.92)" },
  { name: "hw-phone-4", seed: 14, side: "in", ink: "pen", w: 1100, h: 1467, scale: 2, transform: "perspective(1500px) rotateX(14deg) rotateY(5deg) scale(.95)" },
  { name: "hw-shadow-1", seed: 21, side: "out", ink: "pen", w: 1100, h: 1467, scale: 2, transform: "perspective(1600px) rotateX(8deg) scale(.95)", overlay: SHADOW },
  { name: "hw-shadow-2", seed: 22, side: "in", ink: "pencil", w: 1100, h: 1467, scale: 2, transform: "perspective(1600px) rotateY(7deg) rotateZ(3deg) scale(.95)", overlay: SHADOW },
  { name: "hw-blur-1", seed: 31, side: "out", ink: "pen", w: 1100, h: 1467, scale: 1, transform: "perspective(1600px) rotateX(6deg) scale(.95)", filter: "blur(1.5px)" },
  { name: "hw-dark-1", seed: 32, side: "in", ink: "pencil", w: 1100, h: 1467, scale: 1, transform: "perspective(1600px) rotateX(6deg) rotateY(-5deg) scale(.95)", filter: "brightness(.55) contrast(.85)" },
  // ブラウザ内カメラの既定（640×480）で撮った場合
  { name: "hw-vga-1", seed: 11, side: "out", ink: "pen", w: 480, h: 640, scale: 1, transform: "perspective(900px) rotateX(5deg) rotateY(-4deg) scale(.55)" },
  { name: "hw-vga-2", seed: 12, side: "in", ink: "pencil", w: 480, h: 640, scale: 1, transform: "perspective(900px) rotateX(-4deg) rotateY(4deg) scale(.55)" },
];

/** 歩き書き・シワの写真の材料（gen-rough.py の CASES と名前を合わせる） */
const FLAT_SHOTS: Shot[] = [
  "walk-pen", "walk-pencil", "pocket-pen", "pocket-pencil", "crumple-pen", "crumple-pencil",
  "sweat-pen", "sweat-pencil", "tent-pen", "shadow-pencil", "thumb-pen", "worst-pen",
].map((n, i) => ({ name: `hw-${n}`, seed: Number(process.env.SEED ?? 100) + i, side: i % 2 ? "in" : "out", ink: n.endsWith("pencil") ? "pencil" : "pen", w: 840, h: 1008, scale: 3, transform: "none" }));
const FLAT = process.env.FLAT === "1";

const pad = (v: number) => (v < 10 ? `0${v}` : `${v}`);

function build(shot: Shot): { svg: string; fill: CardFill } {
  const r = rng(shot.seed);
  const int = (n: number) => Math.floor(r() * n);
  const styles: Record<string, MarkStyle> = {};
  const rows: FillRow[] = ROWS.map((_, i) => {
    const total = [1, 2, 2, 2, 2, 3][int(6)];
    const d1 = total === 1 ? 1 + int(6) : 2 + int(24);
    const d2 = Math.min(d1 * 10 - 1, 2 + int(38));
    for (const k of ["puttFor", "p1.ud", "p1.lr", "p1.miss", "p2.ud", "p2.lr"]) {
      const v = r();
      styles[`${i}.${k}`] = v < 0.66 ? "check" : v < 0.8 ? "slash" : v < 0.88 ? "cross" : v < 0.95 ? "fill" : "circle";
    }
    return {
      puttFor: int(5),
      p1: { dist: String(d1), ud: int(3), lr: int(3), ...(total > 1 ? { miss: int(2) } : {}) },
      ...(total > 1 ? { p2: { dist: (d2 / 10).toFixed(1), ud: int(3), lr: int(3) } } : {}),
      ...(total > 2 ? { p3: { dist: ((1 + int(Math.max(1, d2 - 1))) / 10).toFixed(1) } } : {}),
      total: String(total),
    } as FillRow;
  });
  const fill: CardFill = { ink: shot.ink, messy: shot.seed, markStyles: styles, rows, ...(shot.side === "out" ? { date: pad(1 + int(12)) + pad(1 + int(28)) } : {}) };

  const color: [number, number, number] = shot.ink === "pen" ? [27, 42, 92] : [105, 105, 105];
  const put = (box: MmRect, ch: string) => {
    if (!/\d/.test(ch)) return "";
    const pool = byDigit[Number(ch)];
    const s = box.h * (0.95 + r() * 0.25);
    const x = box.x + box.w / 2 - s / 2 + (r() - 0.5) * 0.9;
    const y = box.y + box.h / 2 - s / 2 + (r() - 0.5) * 0.9;
    return `<image href="data:image/png;base64,${digitPng(pool[int(pool.length)], color)}" x="${x}" y="${y}" width="${s}" height="${s}"/>`;
  };
  const decimal = (boxes: MmRect[], v?: string) => (v ? put(boxes[0], v.split(".")[0]) + put(boxes[1], v.split(".")[1]) : "");
  const ink = [
    ...(fill.date ? DATE_BOXES.map((b, i) => put(b, fill.date![i])) : []),
    ...rows.flatMap((row, i) => [
      ...ROWS[i].p1.dist.map((b, j) => put(b, row.p1!.dist!.padStart(2, " ")[j])),
      decimal(ROWS[i].p2.dist, row.p2?.dist),
      decimal(ROWS[i].p3.dist, row.p3?.dist),
      put(ROWS[i].total, row.total!),
    ]),
  ].join("");
  // 印だけを雑な手書きで描き、数字は MNIST を重ねる
  const marksOnly: CardFill = {
    ...fill,
    date: undefined,
    rows: rows.map((x) => ({ ...x, total: undefined, p1: { ...x.p1, dist: undefined }, p2: x.p2 && { ...x.p2, dist: undefined }, p3: undefined }) as FillRow),
  };
  const svg = buildCardSvg(shot.side, { fill: marksOnly, width: "840px", height: `${(840 * CARD_H) / CARD_W}px` }).replace("</svg>", `${ink}</svg>`);
  return { svg, fill };
}

async function main() {
  mkdirSync(outDir, { recursive: true });
  const shots = FLAT ? FLAT_SHOTS : SHOTS;
  if (FLAT) {
    for (const side of ["out", "in"] as const) {
      const blank = buildCardSvg(side, { width: "840px", height: `${(840 * CARD_H) / CARD_W}px` });
      await edgeScreenshotAsync(`<!DOCTYPE html><meta charset="utf-8"><style>html,body{margin:0;line-height:0}</style>${blank}`, 840, 1008, path.resolve(outDir, `blank-${side}.png`), 3);
    }
  }
  let next = 0;
  const worker = async () => {
    while (next < shots.length) {
      const s = shots[next++];
      if (existsSync(path.join(outDir, `${s.name}.json`))) continue; // 途中で止まったら続きから
      const { svg, fill } = build(s);
      const html = FLAT ? `<!DOCTYPE html><meta charset="utf-8"><style>html,body{margin:0;line-height:0}</style>${svg}` : `<!DOCTYPE html><meta charset="utf-8"><style>
        html,body{margin:0;height:100%;background:radial-gradient(circle at 30% 20%,#9b8b77,#6f6150);overflow:hidden}
        .c{position:absolute;left:50%;top:50%;margin:-504px 0 0 -420px;width:840px;height:1008px;transform:${s.transform};box-shadow:0 10px 26px rgba(0,0,0,.45);line-height:0;${s.filter ? `filter:${s.filter}` : ""}}
        .o{position:absolute;inset:0;background:${s.overlay ?? "none"}}</style><div class="c">${svg}<div class="o"></div></div>`;
      await edgeScreenshotAsync(html, s.w, s.h, path.resolve(outDir, `${s.name}.png`), s.scale);
      writeFileSync(path.join(outDir, `${s.name}.json`), JSON.stringify({ side: s.side, fill }, null, 2));
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  console.log(`${shots.length}枚を書き出しました: ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
