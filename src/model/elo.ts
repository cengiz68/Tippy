import type { MatchRecord } from "./types";

export function expectedScore(diff: number): number {
  return 1 / (1 + Math.pow(10, -diff / 400));
}

/** World-Football-Elo style margin multiplier */
export function goalMultiplier(goalDiff: number): number {
  const d = Math.abs(goalDiff);
  if (d <= 1) return 1;
  if (d === 2) return 1.5;
  return (11 + d) / 8;
}

export interface EloConfig {
  k: number;
  homeAdv: number;
  /** days without a match after which a rating is pulled back toward its prior */
  regressAfterDays: number;
  regressShare: number;
}

export const DEFAULT_ELO: EloConfig = { k: 22, homeAdv: 60, regressAfterDays: 75, regressShare: 0.2 };

export class EloTable {
  private ratings = new Map<string, number>();
  private last = new Map<string, number>();
  constructor(
    private prior: (key: string) => number = () => 1500,
    private cfg: EloConfig = DEFAULT_ELO,
  ) {}

  get(key: string): number {
    return this.ratings.get(key) ?? this.prior(key);
  }

  has(key: string): boolean {
    return this.ratings.has(key);
  }

  private touch(key: string, t: number) {
    const last = this.last.get(key);
    if (last !== undefined && (t - last) / 86400000 > this.cfg.regressAfterDays && this.ratings.has(key)) {
      const p = this.prior(key);
      this.ratings.set(key, p + (1 - this.cfg.regressShare) * (this.get(key) - p));
    }
    this.last.set(key, t);
  }

  /** returns the pre-match expected score of the home team */
  update(m: MatchRecord, kFactor = this.cfg.k): number {
    const t = Date.parse(m.date);
    this.touch(m.home, t);
    this.touch(m.away, t);
    const rh = this.get(m.home);
    const ra = this.get(m.away);
    const e = expectedScore(rh - ra + (m.neutral ? 0 : this.cfg.homeAdv));
    const s = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
    const delta = kFactor * goalMultiplier(m.hg - m.ag) * (s - e);
    this.ratings.set(m.home, rh + delta);
    this.ratings.set(m.away, ra - delta);
    return e;
  }
}
