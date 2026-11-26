import { predictFrom, type MatchContext, type ModelParams } from "./predict";
import { metrics, type Evaluated, type Metrics } from "./backtest";
import type { FixtureInput } from "./types";

export interface Sample {
  ctx: MatchContext;
  fx: FixtureInput;
  hg: number;
  ag: number;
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
};

export function evaluate(samples: Sample[], params: ModelParams): Evaluated[] {
  return samples.map((s) => {
    const p = predictFrom(s.ctx, s.fx, params);
    return { probs: p.probs, level: p.confidence.level, hg: s.hg, ag: s.ag };
  });
}

export function score(samples: Sample[], params: ModelParams): Metrics {
  return metrics(evaluate(samples, params));
}

/** coordinate descent on log-loss, starting from the current parameters */
export function tune(samples: Sample[], start: ModelParams, passes = 2): ModelParams {
  let best = { ...start };
  let bestLoss = score(samples, best).logLoss;
  for (let pass = 0; pass < passes; pass++) {
    let improved = false;
    for (const [key, values] of Object.entries(SEARCH_SPACE) as [keyof ModelParams, number[]][]) {
      for (const v of values) {
        if (best[key] === v) continue;
        const cand = { ...best, [key]: v };
        const loss = score(samples, cand).logLoss;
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
  const adopted = valid.length >= 50 && nxt.logLoss < cur.logLoss - minGain;
  const changes: Record<string, [number, number]> = {};
  for (const k of Object.keys(SEARCH_SPACE) as (keyof ModelParams)[]) if (cand[k] !== current[k]) changes[k] = [current[k], cand[k]];
  return { params: adopted ? cand : current, adopted, current: cur, candidate: nxt, changes };
}
