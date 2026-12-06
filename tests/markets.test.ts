import { describe, it, expect } from "vitest";
import { marketsFor, hits, bestTips, buildCalibration, calibrated, FAMILY_OF } from "@/model/markets";
import { predict } from "@/model/predict";
import { RatingState } from "@/model/ratings";

const st = new RatingState();
let d = Date.parse("2025-01-01");
for (let i = 0; i < 30; i++) {
  d += 4 * 86400000;
  const date = new Date(d).toISOString().slice(0, 10);
  st.process({ date, home: "t" + (i % 6), away: "t" + ((i + 1) % 6), hg: i % 4, ag: (i * 7) % 3, comp: "l" });
  st.process({ date, home: "t" + ((i + 2) % 6), away: "t" + ((i + 3) % 6), hg: (i * 5) % 4, ag: i % 2, comp: "l" });
}
const preds = [0, 1, 2, 3, 4, 5].map((i) => ({ id: i + 1, pred: predict(st, { date: "2025-12-01", home: "t" + i, away: "t" + ((i + 1) % 6) }) }));

describe("markets", () => {
  it("opposite markets add up to 1", () => {
    const m = Object.fromEntries(marketsFor(preds[0].pred).map((x) => [x.key, x.p]));
    expect(m["1"] + m["X"] + m["2"]).toBeCloseTo(1, 9);
    expect(m["O25"] + m["U25"]).toBeCloseTo(1, 9);
    expect(m["BTTS"] + m["NOBTTS"]).toBeCloseTo(1, 9);
    expect(m["1X"]).toBeCloseTo(m["1"] + m["X"], 9);
  });
  it("checks results", () => {
    expect(hits("1X", 1, 1)).toBe(true);
    expect(hits("O15", 1, 0)).toBe(false);
    expect(hits("O15", 1, 1)).toBe(true);
    expect(hits("U35", 2, 2)).toBe(false);
    expect(hits("NOBTTS", 3, 0)).toBe(true);
    expect(hits("12", 2, 2)).toBe(false);
  });
  it("best tips: one per match, at most two per kind, sorted", () => {
    const tips = bestTips(preds, null, 5, 2);
    expect(tips.length).toBe(5);
    expect(new Set(tips.map((t) => t.fixtureId)).size).toBe(5);
    const fam = new Map<string, number>();
    for (const t of tips) fam.set(FAMILY_OF[t.key], (fam.get(FAMILY_OF[t.key]) ?? 0) + 1);
    for (const v of fam.values()) expect(v).toBeLessThanOrEqual(2);
    for (let i = 1; i < tips.length; i++) expect(tips[i - 1].score).toBeGreaterThanOrEqual(tips[i].score);
  });
  it("calibration replaces model % with measured % when enough games", () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ markets: [{ key: "O15" as const, p: 0.82 }], hg: i < 60 ? 2 : 0, ag: 0 }));
    const cal = buildCalibration(rows);
    const c = calibrated("O15", 0.82, cal);
    expect(c.measured).toBeCloseTo(0.6, 9);
    expect(c.p).toBeLessThan(0.82);
    expect(c.p).toBeGreaterThan(0.6);
  });
});

describe("thin ranges", () => {
  it("pools neighbouring ranges when one range has few games", () => {
    const rows = [
      ...Array.from({ length: 5 }, () => ({ markets: [{ key: "O15" as const, p: 0.96 }], hg: 2, ag: 0 })),
      ...Array.from({ length: 50 }, (_, i) => ({ markets: [{ key: "O15" as const, p: 0.86 }], hg: i < 40 ? 2 : 0, ag: 0 })),
    ];
    const c = calibrated("O15", 0.96, buildCalibration(rows));
    expect(c.measured).not.toBeNull();
    expect(c.p).toBeLessThan(0.96);
  });
});

import { buildCalibrationSet, calibratedFor, measureCombos, toCalibrationSet } from "@/model/markets";
describe("calibration per competition", () => {
  const rows = [
    ...Array.from({ length: 60 }, (_, i) => ({ markets: [{ key: "1" as const, p: 0.72 }], hg: i < 36 ? 2 : 0, ag: i < 36 ? 0 : 1, comp: "PL" })),
    ...Array.from({ length: 60 }, (_, i) => ({ markets: [{ key: "1" as const, p: 0.72 }], hg: i < 51 ? 2 : 0, ag: i < 51 ? 0 : 1, comp: "LL" })),
  ];
  const set = buildCalibrationSet(rows);
  it("uses the league's own hit rate when it has enough games", () => {
    expect(calibratedFor("1", 0.72, set, "PL").measured).toBeCloseTo(0.6, 9);
    expect(calibratedFor("1", 0.72, set, "LL").measured).toBeCloseTo(0.85, 9);
  });
  it("falls back to the overall rate for unknown leagues", () => {
    expect(calibratedFor("1", 0.72, set, "XX").measured).toBeCloseTo(0.725, 9);
  });
  it("reads the old file format", () => {
    expect(toCalibrationSet({ O15: [] })?.byComp).toEqual({});
  });
  it("measures combos", () => {
    const day = preds.map((x) => ({ ...x, hg: 2, ag: 1 }));
    const res = measureCombos([day, day], null, [2, 3]);
    expect(res[2].n).toBe(2);
    expect(res[2].expected).toBeGreaterThan(0);
  });
});

describe("top 7", () => {
  it("returns 7 tips, one per match, at most three of a kind", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, pred: preds[i % preds.length].pred }));
    const tips = bestTips(many, null, 7, 3);
    expect(tips.length).toBe(7);
    expect(new Set(tips.map((t) => t.fixtureId)).size).toBe(7);
    const fam = new Map<string, number>();
    for (const t of tips) fam.set(FAMILY_OF[t.key], (fam.get(FAMILY_OF[t.key]) ?? 0) + 1);
    for (const v of fam.values()) expect(v).toBeLessThanOrEqual(3);
  });
});

describe("goal tips only on the 2.5 line", () => {
  it("never picks over 1.5 or under 3.5", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 200 + i, pred: preds[i % preds.length].pred }));
    for (const t of bestTips(many, null, 7, 3)) expect(["O15", "U35"]).not.toContain(t.key);
  });
});
