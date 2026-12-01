import { predictFrom, type MatchContext, type ModelParams } from "./predict";
import { metrics, type Evaluated, type Metrics } from "./backtest";
import type { FixtureInput } from "./types";

export interface Sample {
  ctx: MatchContext;
  fx: FixtureInput;
  hg: number;
  ag: number;
  /** competition code (PL, LL, … or "nat") */
  comp?: string;
}

export const SEARCH_SPACE: Partial<Record<keyof ModelParams, number[]>> = {
  eloWeight: [0.3, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
  supremacyScale: [2.6, 3.4, 4.4, 5.4, 6.4, 7.4, 8.6],
  homeAdvElo: [30, 45, 60, 75, 90],
  formWeight: [0, 0.05, 0.1, 0.2, 0.3],
  h2hWeight: [0, 0.02, 0.04],
  rho: [-0.2, -0.15, -0.1, -0.05, 0],
  temperature: [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.2],
  drawShift: [-0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15],
  homeFormWeight: [0, 0.25, 0.5, 0.75, 1],
  recentGoalsWeight: [0, 0.25, 0.5, 1],
  restWeight: [0, 0.05, 0.1, 0.2],
  goalsScale: [0.9, 0.95, 1, 1.05, 1.1],
};

/** what the tuning minimises: mistakes on 1/X/2 plus mistakes on the number of goals */
export const objective = (m: Metrics) => m.logLoss + m.goalsLogLoss;

export function evaluate(samples: Sample[], params: ModelParams): Evaluated[] {
  return samples.map((s) => {
    const p = predictFrom(s.ctx, s.fx, params);
    return { probs: p.probs, level: p.confidence.level, hg: s.hg, ag: s.ag, goals: { dist: p.goals.dist, expected: p.goals.expected } };
  });
}

export function score(samples: Sample[], params: ModelParams): Metrics {
  return metrics(evaluate(samples, params));
}

/** coordinate descent on log-loss, starting from the current parameters */
export function tune(samples: Sample[], start: ModelParams, passes = 2): ModelParams {
  let best = { ...start };
  let bestLoss = objective(score(samples, best));
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    for (const [key, values] of Object.entries(SEARCH_SPACE) as [keyof ModelParams, number[]][]) {
      for (const v of values) {
        if (best[key] === v) continue;
        const cand = { ...best, [key]: v };
        const loss = objective(score(samples, cand));
        if (loss < bestLoss - 1e-6) {
          best = cand;
          bestLoss = loss;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }
  return best;
}

export interface LearnResult {
  params: ModelParams;
  adopted: boolean;
  current: Metrics;
  candidate: Metrics;
  changes: Record<string, [number, number]>;
}

/**
 * Learn new parameters on `train`, then compare against the current parameters on `valid`
 * (games the tuning never saw). Only adopt when the new model is clearly better.
 */
export function learn(train: Sample[], valid: Sample[], current: ModelParams, minGain = 0.002): LearnResult {
  const cand = tune(train, current);
  const cur = score(valid, current);
  const nxt = score(valid, cand);
  // adopt only if one part clearly improves and the other does not get worse
  const better1x2 = nxt.logLoss < cur.logLoss - minGain && nxt.goalsLogLoss <= cur.goalsLogLoss + minGain / 2;
  const betterGoals = nxt.goalsLogLoss < cur.goalsLogLoss - minGain && nxt.logLoss <= cur.logLoss + minGain / 4;
  const adopted = valid.length >= 50 && (better1x2 || betterGoals);
  const changes: Record<string, [number, number]> = {};
  for (const k of Object.keys(SEARCH_SPACE) as (keyof ModelParams)[]) if (cand[k] !== current[k]) changes[k] = [current[k], cand[k]];
  const chosen = adopted ? cand : current;
  return { params: { ...chosen, confHigh: highThreshold(train, chosen) }, adopted, current: cur, candidate: nxt, changes };
}

/**
 * Smallest favourite probability from which tips were right at least `target` of the time
 * (so "Sicherheit hoch" really means something).
 */
export function highThreshold(samples: Sample[], params: ModelParams, target = 0.65, minN = 40): number {
  const rows = evaluate(samples, params).map((r) => {
    const keys = ["home", "draw", "away"] as const;
    const pick = keys.reduce((a, b) => (r.probs[b] > r.probs[a] ? b : a));
    const o = r.hg > r.ag ? "home" : r.hg === r.ag ? "draw" : "away";
    return { p: r.probs[pick], ok: pick === o };
  });
  for (let t = 0.5; t <= 0.8 + 1e-9; t += 0.02) {
    const sel = rows.filter((r) => r.p >= t);
    if (sel.length < minN) break;
    if (sel.filter((r) => r.ok).length / sel.length >= target) return Math.round(t * 100) / 100;
  }
  return 0.7;
}
