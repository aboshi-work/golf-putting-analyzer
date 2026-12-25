/**
 * グリーンを真上から見た図の座標。記録・振り返り・分析の3画面で共通。
 *
 * カップが原点。自分は手前（画面の下）からカップを見ている。
 *   上りのパット＝手前から、下り＝奥から。左に曲がるライン＝右側から、右に曲がるライン＝左側から打つ。
 * カードに位置は書かないので、傾斜と曲がりから決めた「目安の位置」になる。
 */
import type { MissDirection, MissLength, SlopeLeftRight, SlopeUpDown } from "./types";

/** カップからの位置。angle 0 = 手前、+ = 右回りに右側、±π = 奥 */
export type GreenSpot = { meters: number; angle: number };
/** カップを原点にした位置（m）。x は右が +、y は手前が + */
export type GreenXY = { x: number; y: number };

export type LineSector = {
  ud: "flat" | "uphill" | "downhill";
  lr: "straight" | "left" | "right";
  angle: number;
  label: string;
};

const Q = Math.PI / 4;
/** 8方向と、傾斜・曲がりの対応。「平ら・まっすぐ」だけは向きが決まらないので含めない */
export const LINE_SECTORS: LineSector[] = [
  { ud: "uphill", lr: "straight", angle: 0, label: "上り・まっすぐ" },
  { ud: "uphill", lr: "left", angle: Q, label: "上り・左に曲がる" },
  { ud: "flat", lr: "left", angle: 2 * Q, label: "平ら・左に曲がる" },
  { ud: "downhill", lr: "left", angle: 3 * Q, label: "下り・左に曲がる" },
  { ud: "downhill", lr: "straight", angle: 4 * Q, label: "下り・まっすぐ" },
  { ud: "downhill", lr: "right", angle: -3 * Q, label: "下り・右に曲がる" },
  { ud: "flat", lr: "right", angle: -2 * Q, label: "平ら・右に曲がる" },
  { ud: "uphill", lr: "right", angle: -Q, label: "上り・右に曲がる" },
];

export function sectorOfAngle(angle: number): LineSector {
  const i = Math.round(angle / Q);
  return LINE_SECTORS[((i % 8) + 8) % 8];
}

/** 2段のラインは、打ち出してすぐの傾斜・曲がりで位置を決める */
const FIRST_UD = { flat: "flat", uphill: "uphill", downhill: "downhill", up_down: "uphill", down_up: "downhill" } as const;
const FIRST_LR = { straight: "straight", left: "left", right: "right", left_right: "left", right_left: "right" } as const;

/** 傾斜・曲がりから位置の向きを決める。未記入と「平ら・まっすぐ」は null */
export function angleOfLine(ud: SlopeUpDown | null | undefined, lr: SlopeLeftRight | null | undefined): number | null {
  const u = ud ? FIRST_UD[ud] : "flat";
  const l = lr ? FIRST_LR[lr] : "straight";
  return LINE_SECTORS.find((s) => s.ud === u && s.lr === l)?.angle ?? null;
}

export function spotXY({ meters, angle }: GreenSpot): GreenXY {
  return { x: Math.sin(angle) * meters, y: Math.cos(angle) * meters };
}

// ─── 図の縮尺 ──────────────────────────────────────────────────────────────
// 等倍だと大事な 3m 以内がカップの周りに固まるので、近い距離ほど広げて描く。距離の輪にも同じ縮尺を使う。
const WARP = 0.62;

/** 距離（m）→ 中心からの割合（0〜1） */
export function ratioOfMeters(meters: number, max: number): number {
  return Math.pow(Math.min(1, Math.max(0, meters / max)), WARP);
}

export function metersOfRatio(ratio: number, max: number): number {
  return Math.pow(Math.min(1, Math.max(0, ratio)), 1 / WARP) * max;
}

/** 指で置いた距離を、記録する刻みに丸める（1st は 0.5m、10m から 1m。2nd からは 0.1m、2m から 0.5m） */
export function snapMeters(meters: number, stroke: number): number {
  const step = stroke === 1 ? (meters < 10 ? 0.5 : 1) : meters < 2 ? 0.1 : 0.5;
  return Math.round(Math.max(step, Math.round(meters / step) * step) * 10) / 10;
}

// ─── 1ホールの球筋 ─────────────────────────────────────────────────────────

export type TrackPutt = {
  meters: number;
  lineUD?: SlopeUpDown | null;
  lineLR?: SlopeLeftRight | null;
  missLength?: MissLength | null;
  missedDirection?: MissDirection | null;
  holed: boolean;
};
/** 1打ぶんの球筋。points は打った位置から止まった位置まで */
export type TrackLeg = { points: GreenXY[]; holed: boolean };

/** 外れた方向 → 打った側から見たカップの周りの向き（1 手前 / 2 左 / 3 左奥 / 4 右奥 / 5 右） */
const MISS_TURN: Record<MissDirection, number> = { 1: 0, 2: -2 * Q, 3: -3 * Q, 4: 3 * Q, 5: 2 * Q };
const SAMPLES = 40;
/** 曲がりの大きさ（距離に対する割合）。カードに曲がり幅は無いので、向きが分かる程度に描く */
const BEND = 0.11;

/** 次のパットの位置。外れた方向 → 短/長 → 次のパットのライン の順に、分かる物で決める */
function restSpot(from: GreenSpot, putt: TrackPutt, next: TrackPutt | undefined): GreenSpot {
  const meters = next?.meters ?? Math.min(1, putt.meters * 0.2);
  if (putt.missedDirection != null) {
    let turn = MISS_TURN[putt.missedDirection];
    // 「右」「左」に短/長も分かっていれば、手前寄り・奥寄りの斜めにする
    if (Math.abs(turn) === 2 * Q && putt.missLength) turn = Math.sign(turn) * (putt.missLength === "long" ? 3 : 1) * Q;
    return { meters, angle: from.angle + turn };
  }
  if (putt.missLength === "short") return { meters, angle: from.angle };
  if (putt.missLength === "long") return { meters, angle: from.angle + Math.PI };
  return { meters, angle: angleOfLine(next?.lineUD, next?.lineLR) ?? from.angle };
}

/** 1ホールぶんの球筋を組み立てる。turn は同じラインの重なりを避けるための、向きのずらし（ラジアン） */
export function puttTrack(putts: TrackPutt[], turn = 0): TrackLeg[] {
  const legs: TrackLeg[] = [];
  let from: GreenSpot | null = null;
  putts.forEach((putt, i) => {
    const start: GreenSpot = from ?? { meters: putt.meters, angle: (angleOfLine(putt.lineUD, putt.lineLR) ?? 0) + turn };
    const to: GreenSpot = putt.holed ? { meters: 0, angle: 0 } : restSpot(start, putt, putts[i + 1]);
    const a = spotXY(start);
    const b = spotXY(to);
    // 打つ人から見た右。左に曲がるラインは右へ打ち出すので、右にふくらむ
    const right = { x: Math.cos(start.angle), y: -Math.sin(start.angle) };
    const bend = putt.meters * BEND;
    const side = (t: number) => {
      switch (putt.lineLR) {
        case "left":
          return Math.sin(Math.PI * t);
        case "right":
          return -Math.sin(Math.PI * t);
        case "left_right":
          return Math.sin(2 * Math.PI * t);
        case "right_left":
          return -Math.sin(2 * Math.PI * t);
        default:
          return 0;
      }
    };
    legs.push({
      holed: putt.holed,
      points: Array.from({ length: SAMPLES + 1 }, (_, k) => {
        const t = k / SAMPLES;
        const s = side(t) * bend;
        return { x: a.x + (b.x - a.x) * t + right.x * s, y: a.y + (b.y - a.y) * t + right.y * s };
      }),
    });
    from = to;
  });
  return legs;
}
