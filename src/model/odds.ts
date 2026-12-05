import type { Probs } from "./types";
import { scoreMatrix, summarize } from "./poisson";

/** bookmaker prices -> fair probabilities (the bookmaker's margin removed proportionally) */
export function fairProbs(prices: number[]): number[] {
  const inv = prices.map((p) => 1 / p);
  const s = inv.reduce((a, b) => a + b, 0);
  return inv.map((x) => x / s);
}

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** log-linear pool: weight 0 = only the model, 1 = only the market */
export function blend(model: Probs, market: Probs, w: number): Probs {
  if (w <= 0) return model;
  const f = (a: number, b: number) => Math.exp((1 - w) * Math.log(Math.max(a, 1e-9)) + w * Math.log(Math.max(b, 1e-9)));
  const h = f(model.home, market.home), d = f(model.draw, market.draw), a = f(model.away, market.away);
  const z = h + d + a;
  return { home: h / z, draw: d / z, away: a / z };
}

export function blendBinary(model: number, market: number, w: number): number {
  const p = blend({ home: model, draw: 0, away: 1 - model }, { home: market, draw: 0, away: 1 - market }, w);
  return p.home / (p.home + p.away);
}

/** scale both expected-goal values so that P(over 2.5) matches `target` */
export function scaleToOver25(lh: number, la: number, target: number, rho = -0.1): number {
  let lo = 0.3, hi = 3;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const o = summarize(scoreMatrix(lh * mid, la * mid, rho)).over25;
    if (o < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** decimal price a bookmaker roughly pays for a market, from the stored 1/X/2 and over/under prices */
export function priceFor(
  key: string,
  o: { h: number; d: number; a: number; over25: number | null; under25: number | null },
): number | null {
  switch (key) {
    case "1": return o.h;
    case "X": return o.d;
    case "2": return o.a;
    case "1X": return 1 / (1 / o.h + 1 / o.d);
    case "X2": return 1 / (1 / o.d + 1 / o.a);
    case "12": return 1 / (1 / o.h + 1 / o.a);
    case "O25": return o.over25;
    case "U25": return o.under25;
    default: return null;
  }
}
