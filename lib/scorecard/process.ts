/**
 * パッティングカード v4 の写真処理（純粋関数・DOM 非依存。Web の Canvas でも Node のサーバーでも動く）。
 *
 *   1. 四隅の■マークを検出（カードが縦向き・逆さに写っていても可）
 *   2. 左上の「向きキー」で 0°/90°/180°/270° を確定
 *   3. 射影変換で 10px/mm の正面画像（開いた状態 1700×2040）へ補正。シワで枠がずれていれば平らに戻す（flatten.ts）
 *   4. 面コードで OUT / IN を判定
 *   5. 全チェック枠の印・全数字枠のインク有無を画素で判定
 *
 * 画素判定は鉛筆の薄い線も拾えるよう、枠ごとに周囲の「紙の白さ」を測ってから暗さを判定する。
 */
import {
  applyHomography,
  findCornerMarkerCandidates,
  laplacianVariance,
  refineMarkerCenter,
  rgbaToGray,
  solveHomography,
  warpPerspective,
  type GrayImage,
  type Point,
  type Quad,
  type RgbaImage,
} from "../ocr-image-core";
import {
  CARD_H,
  CARD_W,
  DATE_BOXES,
  GROUP_DIVIDERS,
  HEADER_BAND,
  LINE_PITCH,
  MARKER_CENTERS,
  MARKER_RECT_ASPECT,
  MARKER_SIZE,
  ORIENTATION_KEY,
  ROWS,
  ROW_COUNT,
  SIDE_CODE,
  TABLE_RECT,
  type CardSide,
  type MmRect,
} from "./layout";
import { lineMap, measureWarp, warpAt, type LineMap, type Warp } from "./flatten";

/** 補正画像の解像度 */
export const PX_PER_MM = 10;
export const CANONICAL_W = CARD_W * PX_PER_MM;
export const CANONICAL_H = CARD_H * PX_PER_MM;

export type PxRect = { x: number; y: number; w: number; h: number };

export function mmRectToPx(r: MmRect): PxRect {
  return { x: r.x * PX_PER_MM, y: r.y * PX_PER_MM, w: r.w * PX_PER_MM, h: r.h * PX_PER_MM };
}

const CANONICAL_MARKERS: Quad = MARKER_CENTERS.map((p) => ({ x: p.x * PX_PER_MM, y: p.y * PX_PER_MM })) as Quad;

// ─── 1〜2. マーク検出と向きの確定 ───────────────────────────────────────────

export type CardLocation = {
  /** 写真上のマーク中心。カードの正しい向きでの TL, TR, BR, BL */
  quad: Quad;
  /** 写真に対してカードが何度回っていたか（時計回り 0/90/180/270） */
  rotation: 0 | 90 | 180 | 270;
  /** 向きキーの判定に自信があるか */
  orientationConfident: boolean;
};

function rotateQuad(q: Quad, k: number): Quad {
  return [0, 1, 2, 3].map((i) => q[(i + k) % 4]) as Quad;
}

/** 写真上の矩形（カードの mm 座標）の平均輝度を、ホモグラフィで写した格子点から測る */
function sampleMean(gray: GrayImage, H: number[], r: MmRect): number {
  let sum = 0;
  let n = 0;
  for (let iy = 1; iy <= 4; iy++) {
    for (let ix = 1; ix <= 4; ix++) {
      const p = applyHomography(H, {
        x: (r.x + (r.w * ix) / 5) * PX_PER_MM,
        y: (r.y + (r.h * iy) / 5) * PX_PER_MM,
      });
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      if (x < 0 || y < 0 || x >= gray.width || y >= gray.height) continue;
      sum += gray.data[y * gray.width + x];
      n++;
    }
  }
  return n > 0 ? sum / n : 255;
}

/** 180° 回した位置の矩形 */
function rotated180(r: MmRect): MmRect {
  return { x: CARD_W - r.x - r.w, y: CARD_H - r.y - r.h, w: r.w, h: r.h };
}

/**
 * 候補の四角形を印刷の目印と照らし合わせた点数（白い所の明るさ − 黒い所の明るさ。0〜255）。
 *  黒: 四隅■の縁の内側・向きキー ／ 白: 四隅■の周り・向きキーを180°回した位置
 * ■は 5mm、向きキーは 3mm なので、キーを角と取り違えた候補は「縁の内側」が白くなり点が下がる。
 */
function templateScore(gray: GrayImage, H: number[]): number {
  const at = (x: number, y: number): number => {
    const p = applyHomography(H, { x: x * PX_PER_MM, y: y * PX_PER_MM });
    const px = Math.round(p.x);
    const py = Math.round(p.y);
    return px < 0 || py < 0 || px >= gray.width || py >= gray.height ? -1 : gray.data[py * gray.width + px];
  };
  let worst = 255;
  const inner = MARKER_SIZE / 2 - 0.55;
  const outer = MARKER_SIZE / 2 + 1;
  for (const c of MARKER_CENTERS) {
    let dark = 0;
    let light = 0;
    for (const [ux, uy] of [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]) {
      const d = at(c.x + ux * inner, c.y + uy * inner);
      const l = at(c.x + ux * outer, c.y + uy * outer);
      dark += d < 0 ? 255 : d;
      light += Math.max(0, l);
    }
    // 4つのうち1つでも合わなければ失格にしたいので、平均でなく最低点を使う
    worst = Math.min(worst, (light - dark) / 8);
  }
  const key = sampleMean(gray, H, rotated180(ORIENTATION_KEY)) - sampleMean(gray, H, ORIENTATION_KEY);
  return Math.min(worst, key);
}

export function locateCard(gray: GrayImage): CardLocation | null {
  const found = locateWith(gray, false);
  if (found?.orientationConfident) return found;
  // 見つからない・自信がないときだけ、影に強い探し方でもう一度
  const retry = locateWith(gray, true);
  return retry?.orientationConfident ? retry : found;
}

function locateWith(gray: GrayImage, local: boolean): CardLocation | null {
  let best: { quad: Quad; shift: number; score: number; markerSize: number } | null = null;
  // 写真上で縦長（0° か 180°）と横長（90° か 270°）の両方を調べる
  for (const [aspect, base] of [[MARKER_RECT_ASPECT, 0], [1 / MARKER_RECT_ASPECT, 1]] as const) {
    for (const cand of findCornerMarkerCandidates(gray, aspect, 24, local)) {
      for (const k of [base, base + 2]) {
        // 写真の角 (TL,TR,BR,BL) を shift 個ずらした並びをカードの TL,TR,BR,BL とみなす。
        // shift = カードが時計回りに回っている量（90°単位）。例: 180° なら写真の BR がカードの TL
        const shift = (4 - k) % 4;
        const quad = rotateQuad(cand.quad, shift);
        const H = solveHomography(CANONICAL_MARKERS, quad);
        if (!H) continue;
        const score = templateScore(gray, H);
        if (!best || score > best.score) best = { quad, shift, score, markerSize: cand.markerSize };
      }
    }
  }
  if (!best) return null;
  const { markerSize } = best;
  return {
    quad: best.quad.map((p) => refineMarkerCenter(gray, p, markerSize)) as Quad,
    rotation: (best.shift * 90) as CardLocation["rotation"],
    orientationConfident: best.score > 25,
  };
}

// ─── 3. 補正 ─────────────────────────────────────────────────────────────────

export function rectifyCard(photo: RgbaImage, loc: CardLocation, warp?: Warp): RgbaImage | null {
  const H = solveHomography(CANONICAL_MARKERS, loc.quad); // 出力 → 入力
  if (!H) return null;
  if (!warp) return warpPerspective(photo, H, CANONICAL_W, CANONICAL_H);
  return warpPerspective(photo, H, CANONICAL_W, CANONICAL_H, (u, v) => {
    const [dx, dy] = warpAt(warp, u / PX_PER_MM, v / PX_PER_MM);
    return [dx * PX_PER_MM, dy * PX_PER_MM];
  });
}

// ─── 4〜5. 面と枠の判定 ─────────────────────────────────────────────────────

/** 矩形の明るさの中央値。印刷の線は数えない。測れる画素が少なければ null */
function paperMedian(gray: GrayImage, mask: Uint8Array, x0: number, y0: number, x1: number, y1: number): number | null {
  const vals: number[] = [];
  for (let y = Math.max(0, Math.round(y0)); y < Math.min(gray.height, Math.round(y1)); y++)
    for (let x = Math.max(0, Math.round(x0)); x < Math.min(gray.width, Math.round(x1)); x++) {
      const i = y * gray.width + x;
      if (!mask[i]) vals.push(gray.data[i]);
    }
  if (vals.length < 12) return null;
  vals.sort((a, b) => a - b);
  return vals[vals.length >> 1];
}

/** 枠のすぐ外側の8か所の紙の明るさ。low = 2番目に暗い所、high = 2番目に明るい所（1か所はみ出した線があっても影響しない） */
function surroundings(gray: GrayImage, r: PxRect): { low: number; high: number } | null {
  if (gray.width !== CANONICAL_W || gray.height !== CANONICAL_H) return null;
  const mask = getPrintedMask();
  const g0 = 0.4 * PX_PER_MM;
  const g1 = 1.1 * PX_PER_MM;
  const v: number[] = [];
  for (const k of [0, 0.55]) {
    const xa = r.x + r.w * k;
    const ya = r.y + r.h * k;
    const xb = xa + r.w * 0.45;
    const yb = ya + r.h * 0.45;
    for (const m of [
      paperMedian(gray, mask, xa, r.y - g1, xb, r.y - g0),
      paperMedian(gray, mask, xa, r.y + r.h + g0, xb, r.y + r.h + g1),
      paperMedian(gray, mask, r.x - g1, ya, r.x - g0, yb),
      paperMedian(gray, mask, r.x + r.w + g0, ya, r.x + r.w + g1, yb),
    ])
      if (m !== null) v.push(m);
  }
  if (v.length < 4) return null;
  v.sort((a, b) => a - b);
  return { low: v[1], high: v[v.length - 2] };
}

/**
 * 影の境目が枠にかかっていれば、暗い側の紙の明るさを返す（かかっていなければ null）。
 * 明るい側を基準にすると、影に入った空欄が「塗りつぶし」に見えてしまうため。
 * 48% より暗いのは影でなく、枠からはみ出した塗りつぶしのインク。
 */
function shadowedPaper(gray: GrayImage, r: PxRect): number | null {
  const s = surroundings(gray, r);
  return s && s.low < s.high * 0.75 && s.low > s.high * 0.48 ? s.low : null;
}

/** 枠の周囲（外側に広げた範囲）の明るい側の分位点 ≒ 紙の白さ */
function localPaper(gray: GrayImage, r: PxRect): number {
  const pad = Math.max(r.w, r.h) * 0.6;
  const x0 = Math.max(0, Math.floor(r.x - pad));
  const y0 = Math.max(0, Math.floor(r.y - pad));
  const x1 = Math.min(gray.width, Math.ceil(r.x + r.w + pad));
  const y1 = Math.min(gray.height, Math.ceil(r.y + r.h + pad));
  const hist = new Uint32Array(256);
  let n = 0;
  for (let y = y0; y < y1; y += 2) {
    const row = y * gray.width;
    for (let x = x0; x < x1; x += 2) {
      hist[gray.data[row + x]]++;
      n++;
    }
  }
  if (n === 0) return 255;
  let acc = 0;
  for (let t = 255; t >= 0; t--) {
    acc += hist[t];
    if (acc >= n * 0.3) return t; // 上位30%の明るさ
  }
  return 255;
}

/**
 * 枠の内側でインクとみなせる画素の割合。
 * 枠線を避けるため inset ぶん内側だけを見る。しきい値は周囲の紙の白さから決める（鉛筆対応）。
 */
export function inkRatio(gray: GrayImage, r: PxRect, inset = 0.2, soft = false): number {
  const paper = shadowedPaper(gray, r) ?? (soft ? surroundings(gray, r)?.low : undefined) ?? localPaper(gray, r);
  // soft: 光の反射や薄い鉛筆でほとんど見えない印を探すときの、ゆるいしきい値
  const threshold = paper - (soft ? Math.max(9, paper * 0.05) : Math.max(32, paper * 0.2));
  const x0 = Math.max(0, Math.round(r.x + r.w * inset));
  const y0 = Math.max(0, Math.round(r.y + r.h * inset));
  const x1 = Math.min(gray.width, Math.round(r.x + r.w * (1 - inset)));
  const y1 = Math.min(gray.height, Math.round(r.y + r.h * (1 - inset)));
  if (x1 <= x0 || y1 <= y0) return 0;
  let dark = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    const row = y * gray.width;
    for (let x = x0; x < x1; x++) {
      if (gray.data[row + x] < threshold) dark++;
      n++;
    }
  }
  return n > 0 ? dark / n : 0;
}

// しきい値（合成写真と実写で調整）。空欄は枠線の滲みで数%暗くなる
export const MARK_ON = 0.09;
export const MARK_OFF = 0.03;
export const INK_ON = 0.035;
export const INK_OFF = 0.012;

/** 排他選択の判定: index / null = 印なし / "unsure" = 判定不能（LLM に委ねる） */
export type ChoiceHint = number | null | "unsure";
/** 数字枠のインク: true / false / "unsure" */
export type InkHint = boolean | "unsure";

export type ChoiceMark = { ratios: number[]; hint: ChoiceHint; /** 印の濃さの差がはっきりしている（誤判定の心配が小さい） */ strong: boolean };
export type InkMark = { ratio: number; hint: InkHint };

export function judgeChoice(ratios: number[]): ChoiceHint {
  let best = -1;
  let bestRatio = -1;
  let second = -1;
  ratios.forEach((r, i) => {
    if (r > bestRatio) {
      second = bestRatio;
      bestRatio = r;
      best = i;
    } else if (r > second) {
      second = r;
    }
  });
  if (bestRatio <= MARK_OFF) return null;
  if (bestRatio < MARK_ON) return "unsure";
  if (second > MARK_OFF && second > bestRatio * 0.55) return "unsure"; // 2つ以上に印（書き直し等）
  return best;
}

function judgeInk(ratio: number): InkHint {
  if (ratio >= INK_ON) return true;
  if (ratio <= INK_OFF) return false;
  return "unsure";
}

/** 線とみなす濃さ（周りの紙より 15% 以上暗い） */
const LINE_ON = 38;
/** 塗りつぶしは「線」にならないので、枠の半分以上が暗いことで見分ける */
const FILL_ON = 0.5;

/** 枠の内側で、線（影ではない細い筆跡）が占める割合。空欄はほぼ 0、記入ありは 0.04 以上（合成写真 58 枚） */
function strokeRatio(lines: LineMap, r: MmRect, inset: number): number {
  const k = PX_PER_MM / 2;
  const x0 = Math.round((r.x + r.w * inset) * k);
  const x1 = Math.round((r.x + r.w * (1 - inset)) * k);
  const y0 = Math.round((r.y + r.h * inset) * k);
  const y1 = Math.round((r.y + r.h * (1 - inset)) * k);
  let on = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (lines.data[y * lines.width + x] > LINE_ON) on++;
  return on / Math.max(1, (x1 - x0) * (y1 - y0));
}

/**
 * 暗さ（影も含む）と線（影を含まない）の2つの測り方を突き合わせる。
 * 食い違ったら自信なし（weak か unsure）にして、AI の読みとの照合と確認画面に回す。
 */
function combineChoice(ratios: number[], strokes: number[]): { hint: ChoiceHint; strong: boolean } {
  const dark = judgeChoice(ratios);
  const line = judgeChoice(strokes);
  if (typeof line === "number") {
    const others = Math.max(...strokes.filter((_, i) => i !== line));
    const clear = strokes[line] >= 0.1 && others <= strokes[line] * 0.35;
    if (typeof dark !== "number" || dark === line) return { hint: line, strong: clear };
    // 別の枠が真っ黒: 塗りつぶしか濃い影か、画素だけでは決められない
    return ratios[dark] >= FILL_ON || !clear ? { hint: "unsure", strong: false } : { hint: line, strong: false };
  }
  if (line === null) {
    if (dark === null) return { hint: null, strong: Math.max(...ratios) <= MARK_OFF * 0.6 };
    if (typeof dark === "number" && ratios[dark] >= FILL_ON) return { hint: dark, strong: false }; // 塗りつぶし
    return { hint: "unsure", strong: false }; // 影か、とても薄い印
  }
  return typeof dark === "number" && strokes[dark] === Math.max(...strokes) ? { hint: dark, strong: false } : { hint: "unsure", strong: false };
}

export type RowMarks = {
  puttFor: ChoiceMark;
  p1: { dist: InkMark[]; ud: ChoiceMark; lr: ChoiceMark; miss: ChoiceMark };
  p2: { dist: InkMark[]; ud: ChoiceMark; lr: ChoiceMark };
  p3: { dist: InkMark[] };
  total: InkMark;
};

export type CardMarks = {
  side: CardSide | null;
  sideRatios: [number, number];
  date: InkMark[];
  rows: RowMarks[];
};

function darkFill(gray: GrayImage, r: MmRect): number {
  // 面コードは印刷の塗りつぶしなので単純な暗さの割合で十分
  return inkRatio(gray, mmRectToPx(r), 0.25);
}

/** 面コード（■□ = OUT / □■ = IN）。紙の上端がうねっていると 1mm ほどずれるので、正位置で読めなければ近くを探す */
function readSideCode(gray: GrayImage, aligned: boolean): { side: CardSide | null; s0: number; s1: number } {
  const read = (dx: number, dy: number) => {
    const [s0, s1] = SIDE_CODE.map((r) => darkFill(gray, { ...r, x: r.x + dx, y: r.y + dy }));
    const side: CardSide | null = s0 > 0.5 && s1 < 0.2 ? "out" : s1 > 0.5 && s0 < 0.2 ? "in" : null;
    return { side, s0, s1 };
  };
  const center = read(0, 0);
  // 枠線が合っていない写真で探すと、■を取り違えた写真（角が切れているなど）まで通してしまう
  if (center.side || !aligned) return center;
  let best = center;
  for (let dy = -1.5; dy <= 1.5; dy += 0.5)
    for (let dx = -1.5; dx <= 1.5; dx += 0.5) {
      const c = read(dx, dy);
      if (c.side && Math.abs(c.s0 - c.s1) > (best.side ? Math.abs(best.s0 - best.s1) : 0)) best = c;
    }
  return best;
}

// ─── ○で囲んだ印 ───────────────────────────────────────────────────────────

const ALL_BOXES: MmRect[] = ROWS.flatMap((r) => [
  ...r.puttFor, ...r.p1.dist, ...r.p1.ud, ...r.p1.lr, ...r.p1.miss, ...r.p2.dist, ...r.p2.ud, ...r.p2.lr, ...r.p3.dist, r.total,
]);
/** ○は1つだけがこれ以上つながっていて、同じ組のほかの枠が CIRCLE_OTHERS 以下のときに採用する（合成写真で ○はほぼ 0.67 以上、空欄は 0.33 以下） */
const CIRCLE_ON = 0.6;
const CIRCLE_OTHERS = 0.4;
/** 枠の中の印がこれより薄いときは、隣の枠を囲む○の線がかかっただけかもしれないので○も調べる */
const CIRCLE_CHECK_BELOW = 0.3;
/** 別の枠にこれ以上つながった線があれば、隣を囲む大きな○が横切っただけかもしれない → 画素では決めない */
const CIRCLE_DOUBT = 0.35;

/** 印刷の線がある画素（枠線・区切り線に、にじみのぶんの幅を足したもの）。初回だけ作る */
let printedMask: Uint8Array | null = null;
function getPrintedMask(): Uint8Array {
  if (printedMask) return printedMask;
  const mask = new Uint8Array(CANONICAL_W * CANONICAL_H);
  const paint = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = Math.max(0, Math.round(y0 * PX_PER_MM)); y < Math.min(CANONICAL_H, Math.round(y1 * PX_PER_MM)); y++)
      mask.fill(1, y * CANONICAL_W + Math.round(x0 * PX_PER_MM), y * CANONICAL_W + Math.round(x1 * PX_PER_MM));
  };
  const m = 0.42;
  for (const b of ALL_BOXES) {
    paint(b.x - m, b.y - m, b.x + b.w + m, b.y + m);
    paint(b.x - m, b.y + b.h - m, b.x + b.w + m, b.y + b.h + m);
    paint(b.x - m, b.y - m, b.x + m, b.y + b.h + m);
    paint(b.x + b.w - m, b.y - m, b.x + b.w + m, b.y + b.h + m);
  }
  for (const r of ROWS) {
    for (const x of GROUP_DIVIDERS) paint(x - m, r.band.y, x + m, r.band.y + r.band.h);
    for (const k of [0, 1, 2]) paint(TABLE_RECT.x, r.band.y + LINE_PITCH * k - 0.35, TABLE_RECT.x + TABLE_RECT.w, r.band.y + LINE_PITCH * k + 0.35);
  }
  printedMask = mask;
  return mask;
}

/**
 * 枠を囲む○がどれだけ描かれているか（0〜1）。中心と半径を少しずつ動かし、円周のうち線がある割合の最大を取る。
 * 印刷の線の上に来る点は数えない（枠線を○の一部と数えてしまうため）。
 */
export function circleCoverage(gray: GrayImage, box: MmRect, lines: LineMap = lineMap(gray, PX_PER_MM)): number {
  if (gray.width !== CANONICAL_W || gray.height !== CANONICAL_H) return 0;
  const mask = getPrintedMask();
  // 影の境目を○の一部と数えないよう、明るさでなく線の濃さで見る
  const isLine = (x: number, y: number) => lines.data[(y >> 1) * lines.width + (x >> 1)] > LINE_ON;
  const cx0 = (box.x + box.w / 2) * PX_PER_MM;
  const cy0 = (box.y + box.h / 2) * PX_PER_MM;

  // 印刷の線を除いたインクが少なければ、○はない（ほとんどの空欄はここで終わる）
  let ink = 0;
  const reach = Math.round(4.8 * PX_PER_MM);
  for (let y = Math.max(0, Math.round(cy0) - reach); y < Math.min(CANONICAL_H, cy0 + reach); y += 2)
    for (let x = Math.max(0, Math.round(cx0) - reach); x < Math.min(CANONICAL_W, cx0 + reach); x += 2) {
      const i = y * CANONICAL_W + x;
      if (!mask[i] && isLine(x, y)) ink++;
    }
  if (ink < 60) return 0; // 2画素おきなので 240px ≒ 線幅0.4mm で 6mm ぶん

  const N = 32;
  const step = 0.4 * PX_PER_MM;
  let best = 0;
  for (let dy = -3; dy <= 3; dy++)
    for (let dx = -3; dx <= 3; dx++)
      for (let r = 2.7 * PX_PER_MM; r <= 4.8 * PX_PER_MM; r += 0.3 * PX_PER_MM) {
        const valid = [0, 0, 0, 0]; // 四分円ごとに数える（直線や✓の一部を○と間違えないように）
        const hit = [0, 0, 0, 0];
        for (let i = 0; i < N; i++) {
          const c = Math.cos((i / N) * 2 * Math.PI);
          const s = Math.sin((i / N) * 2 * Math.PI);
          let seen = false;
          let on = false;
          // 手書きの○はいびつなので、内外に少し幅を持たせる
          for (const e of [0, -3, 3]) {
            const x = Math.round(cx0 + dx * step + c * (r + e));
            const y = Math.round(cy0 + dy * step + s * (r + e));
            if (x < 0 || y < 0 || x >= CANONICAL_W || y >= CANONICAL_H) continue;
            const k = y * CANONICAL_W + x;
            if (mask[k]) continue;
            if (e === 0) seen = true;
            if (isLine(x, y)) on = true;
          }
          if (!seen) continue;
          const quarter = Math.floor((i / N) * 4);
          valid[quarter]++;
          if (on) hit[quarter]++;
        }
        // 4つの四分円のうち、いちばん途切れている所の割合で評価する
        if (valid.every((v) => v >= 3)) best = Math.max(best, Math.min(...hit.map((h, q) => h / valid[q])));
      }
  return best;
}

export function detectCardMarks(rectGray: GrayImage, blurry = false, aligned = false): CardMarks {
  const lines = lineMap(rectGray, PX_PER_MM);
  const choice = (rects: MmRect[]): ChoiceMark => {
    const ratios = rects.map((r) => inkRatio(rectGray, mmRectToPx(r)));
    const strokes = rects.map((r) => strokeRatio(lines, r, 0.2));
    const { hint, strong } = combineChoice(ratios, strokes);
    const sorted = [...ratios].sort((a, b) => b - a);
    if (!blurry && Math.max(...strokes) < CIRCLE_CHECK_BELOW) {
      // ぼけた写真は印刷の枠線が太って○に見えるので、○は探さない
      const circles = rects.map((r, i) => ({ v: circleCoverage(rectGray, r, lines), i })).sort((a, b) => b.v - a.v);
      if (circles[0].v >= CIRCLE_ON && circles[1].v <= CIRCLE_OTHERS) return { ratios, hint: circles[0].i, strong: true };
      if (typeof hint === "number" && circles[0].i !== hint && circles[0].v >= CIRCLE_DOUBT) return { ratios, hint: "unsure", strong: false };
    }
    if (sorted[0] < MARK_ON && rects.every((r) => shadowedPaper(rectGray, mmRectToPx(r)) === null)) {
      // 反射や薄い鉛筆でほとんど見えない印。同じ組のほかの枠がきれいなときだけ信じる
      //（紙の汚れやムラなら、ほかの枠にも出る。影の境目は濃さの差と区別できないので使わない）
      const soft = rects.map((r, i) => ({ v: inkRatio(rectGray, mmRectToPx(r), 0.2, true), i })).sort((a, b) => b.v - a.v);
      if (soft[0].v >= 0.05 && soft[1].v <= soft[0].v * 0.15) return { ratios, hint: soft[0].i, strong: false };
    }
    return { ratios, hint, strong };
  };
  const ink = (r: MmRect): InkMark => {
    const ratio = strokeRatio(lines, r, 0.14);
    return { ratio, hint: judgeInk(ratio) };
  };

  const { side, s0, s1 } = readSideCode(rectGray, aligned);

  const rows: RowMarks[] = ROWS.map((row) => ({
    puttFor: choice(row.puttFor),
    p1: { dist: row.p1.dist.map(ink), ud: choice(row.p1.ud), lr: choice(row.p1.lr), miss: choice(row.p1.miss) },
    p2: { dist: row.p2.dist.map(ink), ud: choice(row.p2.ud), lr: choice(row.p2.lr) },
    p3: { dist: row.p3.dist.map(ink) },
    total: ink(row.total),
  }));

  return { side, sideRatios: [s0, s1], date: DATE_BOXES.map(ink), rows };
}

// ─── まとめ ─────────────────────────────────────────────────────────────────

export const BLUR_VARIANCE_THRESHOLD = 25;

export type ProcessedCard = {
  image: RgbaImage;
  gray: GrayImage;
  location: CardLocation;
  marks: CardMarks;
  blur: { variance: number; isBlurry: boolean };
};

/** 写真 → 補正画像＋画素判定。四隅マークが見つからなければ null */
export function processCardPhoto(photo: RgbaImage): ProcessedCard | null {
  const location = locateCard(rgbaToGray(photo));
  // 向きキーがはっきりしない = マークの誤検出（端が切れている等）。補正せず撮り直しを促す
  if (!location || !location.orientationConfident) return null;
  let image = rectifyCard(photo, location);
  if (!image) return null;
  let gray = rgbaToGray(image);
  // シワ・折り目でうねった紙は、印刷の枠線を手がかりに平らに戻す（平らな紙では何もしない）
  const { warp, aligned } = measureWarp(gray, PX_PER_MM);
  if (warp) {
    image = rectifyCard(photo, location, warp) ?? image;
    gray = rgbaToGray(image);
  }
  const variance = laplacianVariance(gray);
  const isBlurry = variance < BLUR_VARIANCE_THRESHOLD;
  const marks = detectCardMarks(gray, isBlurry, aligned);
  // 面コード（■□ / □■）が読めない = 別の四角をマークと取り違えた可能性が高い（角が画面外など）。
  // 誤った座標で枠を判定すると LLM の正しい読みを上書きしてしまうので、補正なしの扱いにする
  if (marks.side === null) return null;
  return { image, gray, location, marks, blur: { variance, isBlurry } };
}

/** 行ごとの切り出し範囲（列見出しは別に切り出して各行の上に付ける） */
export function rowCropRects(): { header: PxRect; rows: PxRect[] } {
  const pad = 0.6 * PX_PER_MM;
  const header = mmRectToPx({
    x: TABLE_RECT.x,
    y: HEADER_BAND.groupY,
    w: TABLE_RECT.w,
    h: HEADER_BAND.groupH + HEADER_BAND.optionH,
  });
  const rows = Array.from({ length: ROW_COUNT }, (_, i) => {
    const b = ROWS[i].band;
    return { x: TABLE_RECT.x * PX_PER_MM, y: b.y * PX_PER_MM - pad, w: TABLE_RECT.w * PX_PER_MM, h: b.h * PX_PER_MM + pad * 2 };
  });
  return { header, rows };
}

/** 画像の一部を切り出す（ピクセル単位） */
export function cropRgba(img: RgbaImage, r: PxRect): RgbaImage {
  const x0 = Math.max(0, Math.round(r.x));
  const y0 = Math.max(0, Math.round(r.y));
  const w = Math.min(img.width - x0, Math.round(r.w));
  const h = Math.min(img.height - y0, Math.round(r.h));
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const src = ((y0 + y) * img.width + x0) * 4;
    out.set(img.data.subarray(src, src + w * 4), y * w * 4);
  }
  return { width: w, height: h, data: out };
}

/** 縦に画像を連結する（列見出し＋行） */
export function stackRgba(parts: RgbaImage[]): RgbaImage {
  const width = Math.max(...parts.map((p) => p.width));
  const height = parts.reduce((s, p) => s + p.height, 0);
  const out = new Uint8ClampedArray(width * height * 4).fill(255);
  let y = 0;
  for (const p of parts) {
    for (let row = 0; row < p.height; row++) {
      out.set(p.data.subarray(row * p.width * 4, (row + 1) * p.width * 4), ((y + row) * width) * 4);
    }
    y += p.height;
  }
  return { width, height, data: out };
}

export type { Point };
