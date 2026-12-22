import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { decodePng } from "../../tests/helpers/png";
import { applyHomography, laplacianVariance, rgbaToGray, solveHomography, type Quad, type RgbaImage } from "../ocr-image-core";
import type { CardFill, MarkStyle } from "../scorecard/card-svg";
import type { CardSide } from "../scorecard/layout";
import { CANONICAL_H, CANONICAL_W, processCardPhoto, type ChoiceMark, type InkMark } from "../scorecard/process";

const FIXTURES = path.resolve(__dirname, "../../tests/fixtures");

function load(name: string) {
  const image = decodePng(readFileSync(path.join(FIXTURES, `${name}.png`)));
  const truth = JSON.parse(readFileSync(path.join(FIXTURES, `${name}.json`), "utf8")) as { side: CardSide; fill: CardFill };
  return { image, truth };
}

/** 紙のうねり（枠が 1.5mm ほどずれる）と、斜めにかかる濃い影を付ける */
function wrinkleAndShade(img: RgbaImage): RgbaImage {
  const { width: w, height: h, data } = img;
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = Math.max(0, Math.min(w - 1, Math.round(x + 5 * Math.sin(y / 58) + 2.5 * Math.sin(x / 41))));
      const sy = Math.max(0, Math.min(h - 1, Math.round(y + 5 * Math.sin(x / 63 + 1) + 2.5 * Math.sin(y / 37))));
      const light = x * 0.8 + y * 0.6 < (w * 0.8 + h * 0.6) / 2 ? 0.5 : 1;
      const o = (y * w + x) * 4;
      const i = (sy * w + sx) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = data[i + c] * light;
      out[o + 3] = 255;
    }
  return { width: w, height: h, data: out };
}

describe("solveHomography", () => {
  it("maps the source quad onto the destination quad", () => {
    const src: Quad = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 200 }, { x: 0, y: 200 }];
    const dst: Quad = [{ x: 10, y: 20 }, { x: 130, y: 25 }, { x: 120, y: 260 }, { x: 5, y: 240 }];
    const H = solveHomography(src, dst)!;
    for (let i = 0; i < 4; i++) {
      const p = applyHomography(H, src[i]);
      expect(p.x).toBeCloseTo(dst[i].x, 6);
      expect(p.y).toBeCloseTo(dst[i].y, 6);
    }
  });
});

describe("processCardPhoto (synthetic photos of card v4)", () => {
  const cases: [string, number, boolean?][] = [
    ["card-v4-out-pen", 0],
    ["card-v4-in-pencil-180", 180],
    ["card-v4-out-rot90", 270],
    ["card-v4-in-tilt", 0], // 向きキーを左上の■と取り違え、IN を OUT と読んでいた写真
    ["card-v4-out-pen", 0, true], // シワと影（枠のずれ・影の境目を印と読み違えていた）
  ];

  for (const [name, rotation, rough] of cases) {
    it(`${name}${rough ? " (wrinkled, half in shadow)" : ""}: finds the card, fixes orientation and side, reads every box`, () => {
      const { image, truth } = load(name);
      const result = processCardPhoto(rough ? wrinkleAndShade(image) : image);
      expect(result).not.toBeNull();
      const { marks, location, image: rect } = result!;
      expect(rect.width).toBe(CANONICAL_W);
      expect(rect.height).toBe(CANONICAL_H);
      expect(location.orientationConfident).toBe(true);
      expect(location.rotation).toBe(rotation);
      expect(marks.side).toBe(truth.side);

      const styleOf = (key: string): MarkStyle => truth.fill.markStyles?.[key] ?? truth.fill.markStyle ?? "check";
      // シワと影の写真では、影の境目がかかった枠を「判断できない」とするのは正しい（要確認に回る）。自信を持って間違えないことを見る
      let unsure = 0;
      const skip = (hint: unknown) => rough === true && hint === "unsure" && ++unsure > 0;
      const expectChoice = (m: ChoiceMark, expected: number | undefined, key: string) => {
        if (skip(m.hint)) return;
        if (expected === undefined) {
          expect(m.hint, `${key} should be blank (${m.ratios.map((r) => r.toFixed(3))})`).toBeNull();
        } else if (styleOf(key) === "circle") {
          // ○ は枠の外側の線から判定する
          expect(m.hint, `${key} (circle)`).toBe(expected);
        } else {
          expect(m.hint, `${key} (${m.ratios.map((r) => r.toFixed(3))})`).toBe(expected);
        }
      };
      const expectInk = (m: InkMark, written: boolean, key: string) => {
        if (skip(m.hint)) return;
        expect(m.hint, `${key} ink ratio ${m.ratio.toFixed(3)}`).toBe(written);
      };

      truth.fill.rows.forEach((row, i) => {
        const m = marks.rows[i];
        expectChoice(m.puttFor, row?.puttFor, `${i}.puttFor`);
        expectChoice(m.p1.ud, row?.p1?.ud, `${i}.p1.ud`);
        expectChoice(m.p1.lr, row?.p1?.lr, `${i}.p1.lr`);
        expectChoice(m.p1.miss, row?.p1?.miss, `${i}.p1.miss`);
        expectChoice(m.p2.ud, row?.p2?.ud, `${i}.p2.ud`);
        expectChoice(m.p2.lr, row?.p2?.lr, `${i}.p2.lr`);

        const d1 = (row?.p1?.dist ?? "").padStart(2, " ");
        expectInk(m.p1.dist[0], d1[0] !== " ", `${i}.p1.dist[0]`);
        expectInk(m.p1.dist[1], d1[1] !== " ", `${i}.p1.dist[1]`);
        for (const [key, value] of [["p2", row?.p2?.dist], ["p3", row?.p3?.dist]] as const) {
          const [ip, dp = ""] = (value ?? "").split(".");
          const cells = key === "p2" ? m.p2.dist : m.p3.dist;
          expectInk(cells[0], Boolean(ip), `${i}.${key}.dist[0]`);
          expectInk(cells[1], Boolean(dp), `${i}.${key}.dist[1]`);
        }
        expectInk(m.total, Boolean(row?.total), `${i}.total`);
      });

      if (truth.side === "out") {
        marks.date.forEach((d, i) => expectInk(d, Boolean(truth.fill.date?.[i]), `date[${i}]`));
      }
      expect(unsure).toBeLessThanOrEqual(3);
    });
  }

  it("rejects a photo where a corner marker is out of frame and other squares look like markers", () => {
    const image = decodePng(readFileSync(path.join(FIXTURES, "stress", "stress-steep.png")));
    expect(processCardPhoto(image) === null).toBe(true);
  });

  it("rejects a photo whose right-hand markers are cut off", () => {
    const image = decodePng(readFileSync(path.join(FIXTURES, "card-v4-clipped.png")));
    expect(processCardPhoto(image) === null).toBe(true);
  });

  it("returns null when there is no card (plain image)", () => {
    const w = 400;
    const h = 300;
    expect(processCardPhoto({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(255) }) === null).toBe(true);
  });
});

describe("laplacianVariance", () => {
  it("is zero for a flat image and larger for a detailed one", () => {
    const flat = { width: 50, height: 50, data: new Uint8ClampedArray(2500).fill(200) };
    expect(laplacianVariance(flat)).toBe(0);
    const { image } = load("card-v4-out-pen");
    expect(laplacianVariance(rgbaToGray(image))).toBeGreaterThan(50);
  });
});
