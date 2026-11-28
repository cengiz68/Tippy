import { EloTable, DEFAULT_ELO, type EloConfig } from "./elo";
import type { FormEntry, MatchRecord, TeamSnapshot } from "./types";

interface TeamGame {
  date: string;
  t: number;
  opp: string;
  gf: number;
  ga: number;
  home: boolean;
  /** actual score (1/0.5/0) minus Elo expectation before the game */
  residual: number;
}

export interface RatingOptions {
  prior?: (key: string) => number;
  elo?: EloConfig;
  /** K-factor per competition (e.g. friendlies count less) */
  kFor?: (comp: string) => number;
  halfLifeDays?: number;
  /** pseudo-games pulling attack/defence toward 1.0 */
  priorGames?: number;
  /** average goals per team and game */
  goalMean?: number;
}

const KEEP = 80;

export class RatingState {
  readonly elo: EloTable;
  private games = new Map<string, TeamGame[]>();
  private opts: Required<Omit<RatingOptions, "elo" | "prior">>;
  private eloCfg: EloConfig;
  lastDate = "";

  constructor(opts: RatingOptions = {}) {
    this.eloCfg = opts.elo ?? DEFAULT_ELO;
    this.elo = new EloTable(opts.prior ?? (() => 1500), this.eloCfg);
    this.opts = {
      kFor: opts.kFor ?? (() => this.eloCfg.k),
      halfLifeDays: opts.halfLifeDays ?? 240,
      priorGames: opts.priorGames ?? 4,
      goalMean: opts.goalMean ?? 1.4,
    };
  }

  /** feed results in chronological order */
  process(m: MatchRecord) {
    const e = this.elo.update(m, this.opts.kFor(m.comp));
    const s = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
    const t = Date.parse(m.date);
    this.push(m.home, { date: m.date, t, opp: m.away, gf: m.hg, ga: m.ag, home: !m.neutral, residual: s - e });
    this.push(m.away, { date: m.date, t, opp: m.home, gf: m.ag, ga: m.hg, home: false, residual: 1 - s - (1 - e) });
    if (m.date > this.lastDate) this.lastDate = m.date;
  }

  private push(key: string, g: TeamGame) {
    let list = this.games.get(key);
    if (!list) this.games.set(key, (list = []));
    list.push(g);
    if (list.length > KEEP) list.shift();
  }

  known(key: string): boolean {
    return this.games.has(key);
  }

  snapshot(key: string, asOf?: string): TeamSnapshot {
    const list = this.games.get(key) ?? [];
    const now = asOf ? Date.parse(asOf) : list.length ? list[list.length - 1].t : Date.now();
    const { halfLifeDays, priorGames, goalMean } = this.opts;
    let w = 0, gf = 0, ga = 0;
    for (const g of list) {
      const age = Math.max(0, (now - g.t) / 86400000);
      const wi = Math.pow(0.5, age / halfLifeDays);
      w += wi;
      gf += wi * g.gf;
      ga += wi * g.ga;
    }
    const attack = (gf + priorGames * goalMean) / ((w + priorGames) * goalMean);
    const defense = (ga + priorGames * goalMean) / ((w + priorGames) * goalMean);

    // venue-specific strength, shrunk toward the overall values
    const venue = (home: boolean) => {
      let vw = 0, vf = 0, va = 0;
      for (const g of list) {
        if (g.home !== home) continue;
        const wi = Math.pow(0.5, Math.max(0, (now - g.t) / 86400000) / halfLifeDays);
        vw += wi;
        vf += wi * g.gf;
        va += wi * g.ga;
      }
      const k = 2 * priorGames;
      return {
        att: (vf + k * attack * goalMean) / ((vw + k) * goalMean),
        def: (va + k * defense * goalMean) / ((vw + k) * goalMean),
      };
    };
    const hv = venue(true), av = venue(false);

    const last6 = list.slice(-6);
    const longTotal = w ? (gf + ga) / w : 2 * goalMean;
    const recentGoalsRatio =
      last6.length >= 4 && longTotal > 0
        ? Math.min(2, Math.max(0.5, last6.reduce((s, g) => s + g.gf + g.ga, 0) / last6.length / longTotal))
        : 1;

    const recent = list.slice(-6);
    let rw = 0, rs = 0;
    recent.forEach((g, i) => {
      const wi = 0.6 + 0.4 * (i / Math.max(1, recent.length - 1)); // newer games count more
      rw += wi;
      rs += wi * g.residual;
    });
    const form: FormEntry[] = list.slice(-10).reverse().map((g) => ({
      date: g.date, opp: g.opp, gf: g.gf, ga: g.ga, home: g.home,
      result: g.gf > g.ga ? "S" : g.gf === g.ga ? "U" : "N",
    }));
    return {
      key,
      elo: this.elo.get(key),
      attack,
      defense,
      matches: list.length,
      lastDate: list.length ? list[list.length - 1].date : null,
      form,
      formResidual: rw ? rs / rw : 0,
      homeAttack: hv.att,
      homeDefense: hv.def,
      awayAttack: av.att,
      awayDefense: av.def,
      recentGoalsRatio,
    };
  }

  /** previous meetings, newest first, seen from `home`'s perspective as stored */
  headToHead(home: string, away: string, limit = 6, sinceDays = 1500, asOf?: string): MatchRecord[] {
    const list = this.games.get(home) ?? [];
    const now = asOf ? Date.parse(asOf) : Date.now();
    return list
      .filter((g) => g.opp === away && (now - g.t) / 86400000 <= sinceDays)
      .slice(-limit)
      .reverse()
      .map((g) =>
        g.home
          ? { date: g.date, home, away, hg: g.gf, ag: g.ga, comp: "" }
          : { date: g.date, home: away, away: home, hg: g.ga, ag: g.gf, comp: "" },
      );
  }
}
