/** 紹介動画の上空の場面で芝に重ねる線と、その集計（デモの記録から）。使い方: npx tsx scripts/tutorial/lines.ts 出力.json */
import { writeFileSync } from "node:fs";

import { generateDemoRounds } from "../../lib/demo-data";
import { angleOfLine, spotXY } from "../../lib/green-geometry";
import { greenZones, holeObservations, zoneExtremes } from "../../lib/putting-stats";

const holes = holeObservations(generateDemoRounds(), "hc15");
const all = holes.flatMap((h) => h.putts).filter((p) => p.meters >= 2 && p.meters < 6);
const { worst, best } = zoneExtremes(greenZones(holes));
const is = (p: (typeof all)[number], z: typeof worst) => !!z && p.lineUD === z.sector.ud && p.lineLR === z.sector.lr;
const lines = all.flatMap((p, i) => {
  const angle = angleOfLine(p.lineUD, p.lineLR);
  if (angle == null) return [];
  // 距離は図に収まるように縮める。カードには8方向しか残らないので、同じ向きの線が重ならないように少しずつずらす
  const at = spotXY({ meters: 0.62 + ((p.meters - 2) / 4) * 0.83, angle: angle + (((i * 0.618) % 1) - 0.5) * 0.7 });
  const side = p.lineLR === "left" ? 1 : p.lineLR === "right" ? -1 : 0;
  return [{ x: at.x, y: -at.y, bend: side * 0.11, in: p.holed, hi: is(p, worst) ? 1 : is(p, best) ? 2 : 0, leave: p.leaveMeters, short: p.missLength === "short" }];
});
writeFileSync(process.argv[2], JSON.stringify(lines));
console.log(lines.length, worst && [worst.sector.label, worst.band.label, worst.putts, worst.makes, worst.sgPer18.toFixed(2)], best && [best.sector.label, best.band.label, best.putts, best.makes, best.sgPer18.toFixed(2)]);
