import type { GreenPoint } from "@/lib/putting-stats";

export type Outcome = GreenPoint["outcome"];

export const OUTCOME_LABEL: Record<Outcome, string> = {
  one: "1パット",
  two: "2パット",
  three: "3パット以上",
};

/** 表示上の最大距離（これより遠い点は外周に置く） */
export const MAX_RADIUS_M = 16;
export const RING_METERS = [3, 5, 10, 15];

/** カップを原点にした位置（m）。x は右が +、z は手前が + */
export function pointXZ(p: { meters: number; angle: number; jitter?: number }): { x: number; z: number } {
  // 1st パットは整数 m で記録されるので、表示だけ ±0.4m ずらしてリング上に一列に並ぶのを防ぐ
  const r = Math.max(0.35, Math.min(p.meters + (p.jitter ?? 0) * 0.8, MAX_RADIUS_M));
  // angle 0 = 手前（+z）、π = 奥、+ = 右（+x）
  return { x: Math.sin(p.angle) * r, z: Math.cos(p.angle) * r };
}
