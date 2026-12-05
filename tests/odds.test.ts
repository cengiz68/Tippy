import { describe, it, expect } from "vitest";
import { blend, blendBinary, fairProbs, median, priceFor, scaleToOver25 } from "@/model/odds";
import { scoreMatrix, summarize } from "@/model/poisson";

describe("odds", () => {
  it("removes the bookmaker margin", () => {
    const p = fairProbs([1.5, 4.2, 6.5]);
    expect(p.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(p[0]).toBeGreaterThan(p[1]);
    expect(p[0]).toBeLessThan(1 / 1.5);
  });
  it("median", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
  it("blend: weight 0 = model, 1 = market, sums to 1", () => {
    const m = { home: 0.6, draw: 0.25, away: 0.15 }, k = { home: 0.45, draw: 0.3, away: 0.25 };
    expect(blend(m, k, 0)).toEqual(m);
    const one = blend(m, k, 1);
    expect(one.home).toBeCloseTo(0.45, 9);
    const half = blend(m, k, 0.5);
    expect(half.home + half.draw + half.away).toBeCloseTo(1, 9);
    expect(half.home).toBeLessThan(0.6);
    expect(half.home).toBeGreaterThan(0.45);
    expect(blendBinary(0.7, 0.5, 0.5)).toBeGreaterThan(0.5);
    expect(blendBinary(0.7, 0.5, 0.5)).toBeLessThan(0.7);
  });
  it("scales expected goals to hit a target over-2.5 probability", () => {
    const s = scaleToOver25(1.4, 1.1, 0.65);
    expect(summarize(scoreMatrix(1.4 * s, 1.1 * s, -0.1)).over25).toBeCloseTo(0.65, 3);
  });
  it("prices for double chance include both outcomes", () => {
    const o = { h: 1.5, d: 4.2, a: 6.5, over25: 1.8, under25: 2.0 };
    expect(priceFor("1", o)).toBe(1.5);
    expect(priceFor("1X", o)!).toBeLessThan(1.5);
    expect(priceFor("O15", o)).toBeNull();
  });
});

import { predict, DEFAULT_PARAMS } from "@/model/predict";
import { RatingState } from "@/model/ratings";
describe("odds in the prediction", () => {
  const st = new RatingState();
  let d = Date.parse("2025-01-01");
  for (let i = 0; i < 20; i++) {
    d += 4 * 86400000;
    const date = new Date(d).toISOString().slice(0, 10);
    st.process({ date, home: "a", away: "x" + i, hg: 2, ag: 0, comp: "l" });
    st.process({ date, home: "y" + i, away: "b", hg: 1, ag: 1, comp: "l" });
  }
  const fx = { date: "2025-06-01", home: "a", away: "b" };
  const market = { probs: { home: 0.4, draw: 0.3, away: 0.3 }, over25: 0.7, books: 12 };
  it("without odds nothing changes", () => {
    const p = predict(st, fx);
    expect(p.factors.some((f) => f.key === "market")).toBe(false);
  });
  it("odds pull the probabilities toward the market and adjust goals", () => {
    const base = predict(st, fx);
    const p = predict(st, { ...fx, market });
    expect(p.probs.home).toBeLessThan(base.probs.home);
    expect(p.probs.home).toBeGreaterThan(0.4);
    expect(p.modelProbs!.home).toBeCloseTo(base.probs.home, 9);
    expect(p.factors.some((f) => f.key === "market")).toBe(true);
    expect(p.goals.over25).toBeGreaterThan(base.goals.over25);
  });
  it("marketWeight 0 ignores the odds", () => {
    const p = predict(st, { ...fx, market }, { ...DEFAULT_PARAMS, marketWeight: 0 });
    expect(p.probs.home).toBeCloseTo(predict(st, fx).probs.home, 9);
  });
});

import { parseEvent } from "@/lib/odds";
describe("odds-api response", () => {
  it("takes the median price per outcome and the 2.5 goal line", () => {
    const e = {
      commence_time: "2026-12-06T20:00:00Z", home_team: "Real Madrid", away_team: "Girona",
      bookmakers: [
        { markets: [
          { key: "h2h", outcomes: [{ name: "Real Madrid", price: 1.3 }, { name: "Girona", price: 9 }, { name: "Draw", price: 5.5 }] },
          { key: "totals", outcomes: [{ name: "Over", price: 1.6, point: 2.5 }, { name: "Under", price: 2.3, point: 2.5 }, { name: "Over", price: 1.2, point: 1.5 }] },
        ] },
        { markets: [{ key: "h2h", outcomes: [{ name: "Real Madrid", price: 1.34 }, { name: "Girona", price: 8.5 }, { name: "Draw", price: 5.2 }] }] },
        { markets: [{ key: "h2h", outcomes: [{ name: "Real Madrid", price: 1.32 }, { name: "Girona", price: 8 }, { name: "Draw", price: 5.4 }] }] },
      ],
    };
    const o = parseEvent(e)!;
    expect(o.h).toBe(1.32);
    expect(o.a).toBe(8.5);
    expect(o.books).toBe(3);
    expect(o.over25).toBe(1.6);
    expect(o.probs.home + o.probs.draw + o.probs.away).toBeCloseTo(1, 9);
    expect(o.pOver25!).toBeGreaterThan(0.55);
  });
  it("returns null without 1X2 prices", () => {
    expect(parseEvent({ commence_time: "", home_team: "a", away_team: "b", bookmakers: [] })).toBeNull();
  });
});
