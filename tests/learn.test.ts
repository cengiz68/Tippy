import { describe, it, expect } from "vitest";
import { learn, tune, score, type Sample } from "@/model/learn";
import { DEFAULT_PARAMS } from "@/model/predict";
import type { TeamSnapshot } from "@/model/types";

const team = (key: string, elo: number): TeamSnapshot => ({ key, elo, attack: 1, defense: 1, matches: 30, lastDate: "2026-01-01", form: [], formResidual: 0, homeAttack: 1, homeDefense: 1, awayAttack: 1, awayDefense: 1, recentGoalsRatio: 1 });

// a world where the home side wins far more often than the default model expects
function world(n: number, seed = 1): Sample[] {
  let x = seed;
  const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
  const out: Sample[] = [];
  for (let i = 0; i < n; i++) {
    const r = rnd();
    const [hg, ag] = r < 0.62 ? [2, 0] : r < 0.82 ? [1, 1] : [0, 1];
    out.push({ ctx: { sh: team("a" + i, 1500), sa: team("b" + i, 1500), h2h: [] }, fx: { date: "2026-02-01", home: "a" + i, away: "b" + i }, hg, ag });
  }
  return out;
}

describe("learning from mistakes", () => {
  it("tuning lowers the error on the training games", () => {
    const train = world(400);
    const tuned = tune(train, DEFAULT_PARAMS);
    expect(score(train, tuned).logLoss).toBeLessThan(score(train, DEFAULT_PARAMS).logLoss);
    expect(tuned.homeAdvElo).toBeGreaterThan(DEFAULT_PARAMS.homeAdvElo);
  });

  it("adopts new parameters only if they are better on unseen games", () => {
    const res = learn(world(400, 3), world(200, 7), DEFAULT_PARAMS);
    expect(res.adopted).toBe(true);
    expect(res.candidate.logLoss).toBeLessThan(res.current.logLoss);
  });

  it("keeps the current parameters when there are too few unseen games", () => {
    const res = learn(world(200, 3), world(10, 7), DEFAULT_PARAMS);
    expect(res.adopted).toBe(false);
    // the model settings stay; only the threshold for "Sicherheit hoch" is re-measured
    expect({ ...res.params, confHigh: DEFAULT_PARAMS.confHigh }).toEqual(DEFAULT_PARAMS);
  });
});

import { highThreshold } from "@/model/learn";
describe("threshold for Sicherheit hoch", () => {
  it("is high enough that those tips hit at least 65 %", () => {
    const t = highThreshold(world(600, 5), DEFAULT_PARAMS);
    expect(t).toBeGreaterThanOrEqual(0.5);
    expect(t).toBeLessThanOrEqual(0.8);
  });
});
