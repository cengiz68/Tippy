import { describe, it, expect } from "vitest";
import { explainMiss } from "@/model/review";
import { predict } from "@/model/predict";
import { RatingState } from "@/model/ratings";

const names = { home: "Heim", away: "Gast" };
const base = () => {
  const st = new RatingState();
  let d = Date.parse("2025-01-01");
  for (let i = 0; i < 20; i++) {
    d += 4 * 86400000;
    const date = new Date(d).toISOString().slice(0, 10);
    st.process({ date, home: "fav", away: "u" + i, hg: 2, ag: 0, comp: "l" });
    st.process({ date, home: "w" + i, away: "dog", hg: 2, ag: 0, comp: "l" });
  }
  return predict(st, { date: "2025-06-01", home: "fav", away: "dog" });
};

describe("explainMiss", () => {
  const p = base();
  it("marks a correct favourite win", () => {
    const r = explainMiss(p, 2, 0, names);
    expect(r.correct).toBe(true);
    expect(r.kind).toBe("richtig");
    expect(r.reasons[0]).toMatch(/wie erwartet/);
  });
  it("explains a missed draw", () => {
    const r = explainMiss(p, 1, 1, names);
    expect(r.correct).toBe(false);
    expect(r.kind).toBe("remis-verpasst");
    expect(r.reasons[0]).toMatch(/Unentschieden/);
  });
  it("explains an upset", () => {
    const r = explainMiss(p, 0, 1, names);
    expect(r.kind).toBe("favorit-verloren");
    expect(r.reasons[0]).toMatch(/Überraschung: Gast/);
  });
  it("comments on far more goals than expected", () => {
    const r = explainMiss(p, 5, 3, names);
    expect(r.reasons.join(" ")).toMatch(/Viel mehr Tore/);
  });
});
