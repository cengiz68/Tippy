import type { ConfidenceLevel, MatchRecord, Probs } from "./types";

export interface Evaluated {
  probs: Probs;
  level: ConfidenceLevel;
  hg: number;
  ag: number;
  /** P(total goals = 0..4, 5+) and expected total */
  goals?: { dist: number[]; expected: number };
}

export interface Metrics {
  n: number;
  accuracy: number;
  brier: number;
  logLoss: number;
  byLevel: Record<ConfidenceLevel, { n: number; hit: number }>;
  calibration: { bucket: string; n: number; predicted: number; actual: number }[];
  goalsLogLoss: number;
  over25Accuracy: number;
  goalsMae: number;
}

export function outcome(hg: number, ag: number): "home" | "draw" | "away" {
  return hg > ag ? "home" : hg === ag ? "draw" : "away";
}

export function metrics(rows: Evaluated[]): Metrics {
  let hit = 0, brier = 0, ll = 0, gll = 0, ouHit = 0, mae = 0, gn = 0;
  const byLevel: Metrics["byLevel"] = { hoch: { n: 0, hit: 0 }, mittel: { n: 0, hit: 0 }, niedrig: { n: 0, hit: 0 } };
  const buckets = new Map<number, { n: number; p: number; a: number }>();
  for (const r of rows) {
    const o = outcome(r.hg, r.ag);
    const keys = ["home", "draw", "away"] as const;
    const pick = keys.reduce((a, b) => (r.probs[b] > r.probs[a] ? b : a));
    const ok = pick === o;
    if (ok) hit++;
    for (const k of keys) brier += (r.probs[k] - (k === o ? 1 : 0)) ** 2;
    ll -= Math.log(Math.max(1e-9, r.probs[o]));
    if (r.goals) {
      const t = r.hg + r.ag;
      gll -= Math.log(Math.max(1e-9, r.goals.dist[Math.min(5, t)]));
      const pOver = 1 - r.goals.dist[0] - r.goals.dist[1] - r.goals.dist[2];
      if ((pOver >= 0.5) === (t > 2)) ouHit++;
      mae += Math.abs(r.goals.expected - t);
      gn++;
    }
    byLevel[r.level].n++;
    if (ok) byLevel[r.level].hit++;
    // calibration of the favourite's probability
    const pmax = r.probs[pick];
    const b = Math.min(9, Math.floor(pmax * 10));
    const e = buckets.get(b) ?? { n: 0, p: 0, a: 0 };
    e.n++;
    e.p += pmax;
    e.a += ok ? 1 : 0;
    buckets.set(b, e);
  }
  const n = rows.length || 1;
  return {
    n: rows.length,
    accuracy: hit / n,
    brier: brier / n,
    logLoss: ll / n,
    byLevel,
    calibration: [...buckets.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([b, e]) => ({ bucket: `${b * 10}-${b * 10 + 10}%`, n: e.n, predicted: e.p / e.n, actual: e.a / e.n })),
    goalsLogLoss: gn ? gll / gn : 0,
    over25Accuracy: gn ? ouHit / gn : 0,
    goalsMae: gn ? mae / gn : 0,
  };
}

export function baseRates(matches: MatchRecord[]): Probs {
  const c = { home: 0, draw: 0, away: 0 };
  for (const m of matches) c[outcome(m.hg, m.ag)]++;
  const n = matches.length || 1;
  return { home: c.home / n, draw: c.draw / n, away: c.away / n };
}
