import { describe, expect, it } from "vitest";

import { LINE_SECTORS, angleOfLine, metersOfRatio, puttTrack, ratioOfMeters, sectorOfAngle, snapMeters, spotXY } from "../green-geometry";

const last = <T,>(xs: T[]) => xs[xs.length - 1];

describe("line and position on the green", () => {
  it("reads back the same slope and break from the position it draws", () => {
    for (const s of LINE_SECTORS) {
      const angle = angleOfLine(s.ud, s.lr)!;
      expect(sectorOfAngle(angle)).toEqual(s);
      expect(sectorOfAngle(angle + 0.3)).toEqual(s);
      expect(sectorOfAngle(angle - 2 * Math.PI)).toEqual(s);
    }
  });

  it("puts uphill putts below the cup and left-breaking putts on the right", () => {
    expect(spotXY({ meters: 5, angle: angleOfLine("uphill", "straight")! }).y).toBeCloseTo(5);
    expect(spotXY({ meters: 5, angle: angleOfLine("flat", "left")! }).x).toBeCloseTo(5);
    expect(angleOfLine("flat", "straight")).toBeNull();
    expect(angleOfLine(null, null)).toBeNull();
  });
});

describe("scale", () => {
  it("round-trips distances and widens the short range", () => {
    for (const m of [0.5, 1, 3, 8, 20]) expect(metersOfRatio(ratioOfMeters(m, 20), 20)).toBeCloseTo(m, 6);
    expect(ratioOfMeters(2, 20)).toBeGreaterThan(0.2);
    expect(ratioOfMeters(35, 20)).toBe(1);
  });

  it("snaps to what the card records", () => {
    expect(snapMeters(6.3, 1)).toBe(6.5);
    expect(snapMeters(12.4, 1)).toBe(12);
    expect(snapMeters(0.72, 2)).toBe(0.7);
    expect(snapMeters(0.01, 2)).toBe(0.1);
  });
});

describe("track of one hole", () => {
  it("runs from the first putt into the cup, and each putt starts where the last one stopped", () => {
    const legs = puttTrack([
      { meters: 8, lineUD: "uphill", lineLR: "left", missLength: "short", holed: false },
      { meters: 1.2, holed: true },
    ]);
    expect(legs).toHaveLength(2);
    expect(Math.hypot(legs[0].points[0].x, legs[0].points[0].y)).toBeCloseTo(8);
    const stop = last(legs[0].points);
    expect(Math.hypot(stop.x, stop.y)).toBeCloseTo(1.2);
    expect(legs[1].points[0]).toEqual({ x: expect.closeTo(stop.x, 6), y: expect.closeTo(stop.y, 6) });
    expect(Math.hypot(last(legs[1].points).x, last(legs[1].points).y)).toBeCloseTo(0);
  });

  it("stops short on the near side and long on the far side of the cup", () => {
    const stop = (missLength: "short" | "long") =>
      last(puttTrack([{ meters: 6, lineUD: "uphill", lineLR: "straight", missLength, holed: false }, { meters: 1, holed: true }])[0].points);
    expect(stop("short").y).toBeCloseTo(1);
    expect(stop("long").y).toBeCloseTo(-1);
  });

  it("keeps a long miss to the side beyond the cup", () => {
    const stop = (missLength: "short" | "long") =>
      last(puttTrack([{ meters: 6, lineUD: "uphill", missLength, missedDirection: 5, holed: false }, { meters: 2, holed: true }])[0].points);
    expect(stop("long").x).toBeGreaterThan(0);
    expect(stop("long").y).toBeLessThan(0);
    expect(stop("short").x).toBeGreaterThan(0);
    expect(stop("short").y).toBeGreaterThan(0);
  });

  it("starts a left-breaking putt out to the player's right", () => {
    const mid = puttTrack([{ meters: 6, lineUD: "uphill", lineLR: "left", holed: true }], -Math.PI / 4)[0].points[20];
    expect(mid.x).toBeGreaterThan(0);
  });
});
