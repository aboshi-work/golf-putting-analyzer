/**
 * シワ・折り目でうねった紙を平らに戻すための部品（純粋関数）。
 *
 *  - lineMap: 明るさのムラ（影・シワの陰）に左右されずに「細い線」だけを取り出す
 *  - measureWarp: 印刷された枠線を1つずつ探し、枠が正しい位置からどれだけずれているかを測る
 *
 * 四隅の■だけの補正では、ポケットに入れてシワになったカードの枠が 1〜2mm ずれ、
 * 枠線や隣の記入を「印」と読み違えていた（2026-12-22 の合成写真で確認）。
 */
import type { GrayImage } from "../ocr-image-core";
import { CARD_H, CARD_W, MARKER_CENTERS, ROWS, type MmRect } from "./layout";

/** 半分の解像度の線の濃さ（0〜255。255 = 周りの紙に比べて真っ黒な細い線） */
export type LineMap = GrayImage;

/** 縦または横に、幅 2*r+1 の最大値（max=true）か最小値を取る */
function slide(src: Uint8ClampedArray, w: number, h: number, r: number, horizontal: boolean, max: boolean): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const step = horizontal ? 1 : w;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const pos = horizontal ? x : y;
      const a = Math.max(-r, -pos);
      const b = Math.min(r, (horizontal ? w : h) - 1 - pos);
      let v = src[i];
      for (let k = a; k <= b; k++) {
        const t = src[i + k * step];
        if (max ? t > v : t < v) v = t;
      }
      out[i] = v;
    }
  return out;
}

/** 太さ約1.4mm までの線を取り出す。幅の広い影は残らない（塗りつぶしも残らないので別に判定する） */
export function lineMap(gray: GrayImage, pxPerMm: number): LineMap {
  const w = gray.width >> 1;
  const h = gray.height >> 1;
  const half = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * 2 * gray.width + x * 2;
      half[y * w + x] = (gray.data[i] + gray.data[i + 1] + gray.data[i + gray.width] + gray.data[i + gray.width + 1]) >> 2;
    }
  const r = Math.round((0.7 * pxPerMm) / 2);
  let paper = slide(slide(half, w, h, r, true, true), w, h, r, false, true);
  paper = slide(slide(paper, w, h, r, true, false), w, h, r, false, false);
  const out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < out.length; i++) out[i] = ((paper[i] - half[i]) * 255) / Math.max(30, paper[i]);
  return { width: w, height: h, data: out };
}

const BOXES: MmRect[] = ROWS.flatMap((r) => [
  ...r.puttFor, ...r.p1.dist, ...r.p1.ud, ...r.p1.lr, ...r.p1.miss, ...r.p2.dist, ...r.p2.ud, ...r.p2.lr, ...r.p3.dist, r.total,
]);

/** 格子の間隔（mm）。warp は格子点ごとのずれ（mm）を [dx, dy] の順に並べたもの */
export const WARP_STEP = 4;
export const WARP_COLS = Math.ceil(CARD_W / WARP_STEP) + 1;
export const WARP_ROWS = Math.ceil(CARD_H / WARP_STEP) + 1;
export type Warp = Float32Array;

export function warpAt(warp: Warp, x: number, y: number): [number, number] {
  const gx = Math.max(0, Math.min(WARP_COLS - 1.001, x / WARP_STEP));
  const gy = Math.max(0, Math.min(WARP_ROWS - 1.001, y / WARP_STEP));
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const i = (iy * WARP_COLS + ix) * 2;
  const j = i + WARP_COLS * 2;
  const mix = (k: number) => (warp[i + k] * (1 - fx) + warp[i + 2 + k] * fx) * (1 - fy) + (warp[j + k] * (1 - fx) + warp[j + 2 + k] * fx) * fy;
  return [mix(0), mix(1)];
}

type Sample = { x: number; y: number; dx: number; dy: number; w: number };

/** ずれの測定値をなめらかにつなぐ（近い枠ほど重い） */
function interpolate(samples: Sample[], sigma: number): Warp {
  const warp = new Float32Array(WARP_COLS * WARP_ROWS * 2);
  const k = 1 / (2 * sigma * sigma);
  for (let gy = 0; gy < WARP_ROWS; gy++)
    for (let gx = 0; gx < WARP_COLS; gx++) {
      let sw = 1e-6;
      let sx = 0;
      let sy = 0;
      for (const s of samples) {
        const d2 = (s.x - gx * WARP_STEP) ** 2 + (s.y - gy * WARP_STEP) ** 2;
        // 遠い所でも、いちばん近い枠のずれに少しずつ寄せる
        const w = s.w * (Math.exp(-d2 * k) + 1e-4 / (1 + d2 / 100));
        sw += w;
        sx += w * s.dx;
        sy += w * s.dy;
      }
      const i = (gy * WARP_COLS + gx) * 2;
      warp[i] = sx / sw;
      warp[i + 1] = sy / sw;
    }
  return warp;
}

/** 枠1つのずれを、base のまわり ±range mm で探す。枠線が見えなければ null */
function findBox(lines: LineMap, px: number, b: MmRect, base: [number, number], range: number): Sample | null {
  const { width: w, height: h, data } = lines;
  const N = 9;
  const at = (x: number, y: number) => {
    const ix = Math.round(x * px);
    const iy = Math.round(y * px);
    return ix < 0 || iy < 0 || ix >= w || iy >= h ? 0 : data[iy * w + ix];
  };
  const score = (dx: number, dy: number) => {
    let l = 0;
    let r = 0;
    let t = 0;
    let u = 0;
    for (let i = 0; i < N; i++) {
      const f = 0.08 + (0.84 * i) / (N - 1);
      l += at(b.x + dx, b.y + b.h * f + dy);
      r += at(b.x + b.w + dx, b.y + b.h * f + dy);
      t += at(b.x + b.w * f + dx, b.y + dy);
      u += at(b.x + b.w * f + dx, b.y + b.h + dy);
    }
    // いちばん弱い辺を重く見る（隣の枠の線に1辺だけ重なった位置を選ばないように）
    return (l + r + t + u + 2 * Math.min(l, r, t, u)) / (6 * N);
  };
  const step = 0.2;
  const n = Math.round(range / step);
  let best = -1;
  let bx = 0;
  let by = 0;
  for (let j = -n; j <= n; j++)
    for (let i = -n; i <= n; i++) {
      const s = score(base[0] + i * step, base[1] + j * step) - 0.6 * Math.hypot(i, j) * step; // 同点なら近い方
      if (s > best) {
        best = s;
        bx = i * step;
        by = j * step;
      }
    }
  if (best < 45) return null;
  return { x: b.x + b.w / 2, y: b.y + b.h / 2, dx: base[0] + bx, dy: base[1] + by, w: best / 100 };
}

/** 周りの枠と大きく違う測定値（隣の枠を拾ったもの）を外す */
function dropOutliers(samples: Sample[], tol: number): Sample[] {
  const med = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  return samples.filter((s) => {
    const near = samples.filter((t) => t !== s && Math.abs(t.x - s.x) < 13 && Math.abs(t.y - s.y) < 13);
    if (near.length < 4) return true;
    return Math.hypot(s.dx - med(near.map((t) => t.dx)), s.dy - med(near.map((t) => t.dy))) < tol;
  });
}

/**
 * 正面に直した画像で、枠のずれを測る。
 *  - warp: 平らな紙（ずれがどこも 0.35mm 未満）なら null
 *  - aligned: 印刷の枠の6割以上が、あるべき所の近くに見つかったか（false = ■の取り違えや、ひどいぼけ）
 */
export function measureWarp(gray: GrayImage, pxPerMm: number, lines: LineMap = lineMap(gray, pxPerMm)): { warp: Warp | null; aligned: boolean } {
  const px = pxPerMm / 2;
  const corners: Sample[] = MARKER_CENTERS.map((c) => ({ ...c, dx: 0, dy: 0, w: 1 }));
  const pass = (warp: Warp | null, range: number, tol: number, sigma: number) => {
    const found = BOXES.map((b) => findBox(lines, px, b, warp ? warpAt(warp, b.x + b.w / 2, b.y + b.h / 2) : [0, 0], range)).filter((s): s is Sample => s !== null);
    const kept = dropOutliers(found, tol);
    // 枠の6割も見つからない写真では当てにならない
    return kept.length < BOXES.length * 0.6 ? null : { kept, warp: interpolate([...kept, ...corners], sigma) };
  };
  const coarse = pass(null, 2.6, 1.4, 11);
  if (!coarse) return { warp: null, aligned: false };
  const fine = pass(coarse.warp, 1.2, 0.8, 4) ?? coarse;
  const shifts = fine.kept.map((s) => Math.hypot(s.dx, s.dy)).sort((a, b) => a - b);
  return { warp: shifts[Math.floor(shifts.length * 0.97)] < 0.35 ? null : fine.warp, aligned: true };
}
