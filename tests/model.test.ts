import { describe, it, expect } from "vitest";
import { scoreMatrix, summarize, poissonPmf } from "@/model/poisson";
import { expectedScore, goalMultiplier, EloTable } from "@/model/elo";
import { RatingState } from "@/model/ratings";
import { predict, DEFAULT_PARAMS } from "@/model/predict";
import { confidence } from "@/model/confidence";
import type { MatchRecord } from "@/model/types";

const sum3 = (p: { home: number; draw: number; away: number }) => p.home + p.draw + p.away;

describe("poisson", () => {
  it("pmf sums to ~1", () => {
    let s = 0;
    for (let k = 0; k < 20; k++) s += poissonPmf(k, 1.7);
    expect(s).toBeCloseTo(1, 6);
  });
  it("matrix is normalised and symmetric lambdas give equal win chances", () => {
    const s = summarize(scoreMatrix(1.3, 1.3, -0.1));
    expect(sum3(s)).toBeCloseTo(1, 6);
    expect(s.home).toBeCloseTo(s.away, 6);
    expect(s.draw).toBeGreaterThan(0.2);
  });
  it("higher home lambda favours home; markets are sane", () => {
    const s = summarize(scoreMatrix(2.2, 0.8, -0.1));
    expect(s.home).toBeGreaterThan(0.6);
    expect(s.over25).toBeGreaterThan(0.4);
    expect(s.over25).toBeLessThan(0.8);
    expect(s.btts).toBeGreaterThan(0.2);
    expect(s.topScores[0].p).toBeGreaterThanOrEqual(s.topScores[1].p);
  });
});

describe("elo", () => {
  it("expected score is 0.5 for equal ratings and grows with difference", () => {
    expect(expectedScore(0)).toBeCloseTo(0.5);
    expect(expectedScore(100)).toBeGreaterThan(0.6);
  });
  it("goal multiplier grows with margin", () => {
    expect(goalMultiplier(1)).toBe(1);
    expect(goalMultiplier(3)).toBeGreaterThan(goalMultiplier(2));
  });
  it("update is zero-sum and rewards the winner", () => {
    const t = new EloTable();
    const m: MatchRecord = { date: "2025-01-01", home: "a", away: "b", hg: 2, ag: 0, comp: "x" };
    t.update(m);
    expect(t.get("a")).toBeGreaterThan(1500);
    expect(t.get("a") + t.get("b")).toBeCloseTo(3000, 6);
  });
});

function season(strong: string, weak: string, others: string[], n = 10): MatchRecord[] {
  const out: MatchRecord[] = [];
  let d = Date.parse("2025-01-01");
  for (let i = 0; i < n; i++) {
    for (const o of others) {
      d += 3 * 86400000;
      const date = new Date(d).toISOString().slice(0, 10);
      out.push({ date, home: strong, away: o, hg: 3, ag: 0, comp: "l" });
      out.push({ date, home: o, away: weak, hg: 2, ag: 0, comp: "l" });
      out.push({ date, home: o, away: o + "2", hg: 1, ag: 1, comp: "l" });
    }
  }
  return out;
}

describe("ratings + predict", () => {
  const state = new RatingState();
  for (const m of season("stark", "schwach", ["c", "d", "e"])) state.process(m);

  it("strong team has higher elo and attack", () => {
    const s = state.snapshot("stark");
    const w = state.snapshot("schwach");
    expect(s.elo).toBeGreaterThan(w.elo);
    expect(s.attack).toBeGreaterThan(w.attack);
    expect(s.matches).toBeGreaterThan(5);
    expect(s.form.length).toBeGreaterThan(0);
  });

  it("predicts the strong team as favourite, probabilities sum to 1", () => {
    const p = predict(state, { date: "2025-12-01", home: "stark", away: "schwach" });
    expect(sum3(p.probs)).toBeCloseTo(1, 6);
    expect(p.probs.home).toBeGreaterThan(0.6);
    expect(p.factors.length).toBeGreaterThan(0);
    expect(p.lambdas.home).toBeGreaterThan(p.lambdas.away);
  });

  it("home advantage disappears on neutral ground", () => {
    const a = predict(state, { date: "2025-12-01", home: "c", away: "d" });
    const n = predict(state, { date: "2025-12-01", home: "c", away: "d", neutral: true });
    expect(a.probs.home).toBeGreaterThan(n.probs.home);
  });

  it("missing key players lower the win chance", () => {
    const base = predict(state, { date: "2025-12-01", home: "stark", away: "c" });
    const hurt = predict(state, {
      date: "2025-12-01", home: "stark", away: "c",
      absences: [{ side: "home", player: "Star", importance: 0.9, position: "F" }, { side: "home", player: "Star2", importance: 0.8, position: "M" }],
    });
    expect(hurt.probs.home).toBeLessThan(base.probs.home);
    expect(hurt.factors.some((f) => f.key === "absences")).toBe(true);
  });

  it("unknown teams still get a valid (low confidence) prediction", () => {
    const p = predict(state, { date: "2025-12-01", home: "neu1", away: "neu2" });
    expect(sum3(p.probs)).toBeCloseTo(1, 6);
    expect(p.confidence.level).toBe("niedrig");
  });

  it("params can disable adjustments", () => {
    const p = predict(state, { date: "2025-12-01", home: "stark", away: "schwach" }, { ...DEFAULT_PARAMS, formWeight: 0, h2hWeight: 0 });
    expect(sum3(p.probs)).toBeCloseTo(1, 6);
  });
});

describe("confidence", () => {
  it("clear favourite with lots of data beats a coin flip without data", () => {
    const hi = confidence({ probs: { home: 0.72, draw: 0.17, away: 0.11 }, matchesHome: 40, matchesAway: 40, hasAbsenceData: true });
    const lo = confidence({ probs: { home: 0.36, draw: 0.3, away: 0.34 }, matchesHome: 2, matchesAway: 1, hasAbsenceData: false });
    expect(hi.score).toBeGreaterThan(lo.score);
    expect(hi.level).toBe("hoch");
    expect(lo.level).toBe("niedrig");
    expect(hi.score).toBeLessThanOrEqual(100);
  });
});

describe("stale data", () => {
  it("old data caps the confidence level and explains why", () => {
    const fresh = confidence({ probs: { home: 0.75, draw: 0.15, away: 0.1 }, matchesHome: 40, matchesAway: 40, hasAbsenceData: false, staleDays: 5 });
    const stale = confidence({ probs: { home: 0.75, draw: 0.15, away: 0.1 }, matchesHome: 40, matchesAway: 40, hasAbsenceData: false, staleDays: 69 });
    expect(fresh.level).toBe("hoch");
    expect(stale.level).not.toBe("hoch");
    expect(stale.score).toBeLessThan(fresh.score);
    expect(stale.reasons.join(" ")).toMatch(/69 Tagen/);
  });
});

import { calibrate } from "@/model/predict";
describe("calibration", () => {
  const p = { home: 0.6, draw: 0.25, away: 0.15 };
  it("is the identity with neutral settings", () => {
    expect(calibrate(p, 1, 0)).toEqual(p);
  });
  it("temperature > 1 softens, drawShift raises draws, sums stay 1", () => {
    const soft = calibrate(p, 1.3, 0);
    expect(soft.home).toBeLessThan(p.home);
    expect(sum3(soft)).toBeCloseTo(1, 9);
    const draw = calibrate(p, 1, 0.2);
    expect(draw.draw).toBeGreaterThan(p.draw);
    expect(sum3(draw)).toBeCloseTo(1, 9);
  });
});

describe("goal forecast", () => {
  it("distribution sums to 1 and matches over/under", () => {
    const s = summarize(scoreMatrix(1.6, 1.2, -0.1));
    const g = s.goals;
    expect(g.dist.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(g.over25).toBeCloseTo(1 - g.dist[0] - g.dist[1] - g.dist[2], 9);
    expect(g.over15).toBeGreaterThan(g.over25);
    expect(g.over25).toBeGreaterThan(g.over35);
    expect(g.expected).toBeGreaterThan(2.5);
    expect(g.expected).toBeLessThan(3.1);
  });
  it("goal-rich teams get more expected goals", () => {
    const st = new RatingState();
    let d = Date.parse("2025-01-01");
    for (let i = 0; i < 20; i++) {
      d += 4 * 86400000;
      const date = new Date(d).toISOString().slice(0, 10);
      st.process({ date, home: "wild", away: "x" + i, hg: 4, ag: 3, comp: "l" });
      st.process({ date, home: "tight", away: "y" + i, hg: 0, ag: 0, comp: "l" });
    }
    const a = predict(st, { date: "2025-06-01", home: "wild", away: "x1" });
    const b = predict(st, { date: "2025-06-01", home: "tight", away: "y1" });
    expect(a.goals.expected).toBeGreaterThan(b.goals.expected + 1);
  });
});

describe("new factors", () => {
  const st = new RatingState();
  let d = Date.parse("2025-01-01");
  for (let i = 0; i < 16; i++) {
    d += 5 * 86400000;
    const date = new Date(d).toISOString().slice(0, 10);
    st.process({ date, home: "fortress", away: "o" + i, hg: 3, ag: 0, comp: "l" });
    st.process({ date, home: "p" + i, away: "fortress", hg: 2, ag: 0, comp: "l" });
    st.process({ date, home: "q" + i, away: "r" + i, hg: 1, ag: 1, comp: "l" });
  }
  it("a team strong only at home gets a boost at home when the factor is on", () => {
    const fx = { date: "2025-06-01", home: "fortress", away: "q3" };
    const off = predict(st, fx, { ...DEFAULT_PARAMS, homeFormWeight: 0 });
    const on = predict(st, fx, { ...DEFAULT_PARAMS, homeFormWeight: 1 });
    expect(on.probs.home).toBeGreaterThan(off.probs.home);
    expect(on.factors.some((f) => f.key === "venue")).toBe(true);
  });
  it("a tired team (2 days rest) loses a bit", () => {
    const last = st.snapshot("fortress").lastDate!;
    const soon = new Date(Date.parse(last) + 2 * 86400000).toISOString().slice(0, 10);
    const fx = { date: soon, home: "fortress", away: "q3" };
    const off = predict(st, fx, { ...DEFAULT_PARAMS, restWeight: 0 });
    const on = predict(st, fx, { ...DEFAULT_PARAMS, restWeight: 0.1 });
    expect(on.probs.home).toBeLessThan(off.probs.home);
  });
});

describe("pick and confidence threshold", () => {
  it("recommends a double chance when nothing is clear, and a single tip for a clear favourite", () => {
    const st = new RatingState();
    const even = predict(st, { date: "2025-01-01", home: "a", away: "b", neutral: true });
    expect(["1X", "X2", "12", "X"]).toContain(even.pick.label);
    const strong = new RatingState();
    for (const m of season("stark", "schwach", ["c", "d", "e"])) strong.process(m);
    const fav = predict(strong, { date: "2025-12-01", home: "stark", away: "schwach" });
    expect(fav.pick.label).toBe("1");
  });
  it("hoch needs at least the configured favourite probability", () => {
    const c = confidence({ probs: { home: 0.57, draw: 0.25, away: 0.18 }, matchesHome: 80, matchesAway: 80, hasAbsenceData: true, highMin: 0.6 });
    expect(c.level).not.toBe("hoch");
  });
});
