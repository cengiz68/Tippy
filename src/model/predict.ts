import { expectedScore } from "./elo";
import { scoreMatrix, summarize } from "./poisson";
import { confidence } from "./confidence";
import { blend, blendBinary, scaleToOver25 } from "./odds";
import type { RatingState } from "./ratings";
import type { Factor, FixtureInput, MatchRecord, Prediction, Probs, TeamSnapshot } from "./types";

export interface ModelParams {
  homeAdvElo: number;
  muHome: number;
  muAway: number;
  muNeutral: number;
  /** 0 = only goal-strength model, 1 = only Elo */
  eloWeight: number;
  /** goals of supremacy per unit of (expected score - 0.5) */
  supremacyScale: number;
  rho: number;
  formWeight: number;
  h2hWeight: number;
  absenceWeight: number;
  playerFormWeight: number;
  /** calibration: >1 makes probabilities less extreme, <1 more extreme */
  temperature: number;
  /** calibration: log-shift of the draw probability */
  drawShift: number;
  /** venue-specific strength (home team at home, away team away) */
  homeFormWeight: number;
  /** current goal trend of both teams (last 6 games) */
  recentGoalsWeight: number;
  /** fatigue: fewer than 4 days since the last game */
  restWeight: number;
  /** overall goal level */
  goalsScale: number;
  /** minimum favourite probability for "Sicherheit hoch" */
  confHigh: number;
  /** how much the bookmaker odds count (0 = ignore, 1 = only odds) */
  marketWeight: number;
}

export const DEFAULT_PARAMS: ModelParams = {
  homeAdvElo: 60,
  muHome: 1.55,
  muAway: 1.2,
  muNeutral: 1.35,
  eloWeight: 0.6,
  supremacyScale: 2.6,
  rho: -0.1,
  formWeight: 0.15,
  h2hWeight: 0.03,
  absenceWeight: 0.18,
  playerFormWeight: 0.08,
  temperature: 1,
  drawShift: 0,
  homeFormWeight: 0,
  recentGoalsWeight: 0,
  restWeight: 0,
  goalsScale: 1,
  confHigh: 0.6,
  marketWeight: 0.5,
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const pct = (x: number) => Math.round(x * 1000) / 10;

function daysSince(last: string | null, date: string) {
  return last ? Math.max(0, (Date.parse(date) - Date.parse(last)) / 86400000) : 0;
}

function probsOf(lh: number, la: number, rho: number) {
  return summarize(scoreMatrix(lh, la, rho));
}

/** probability calibration learned from past mistakes (temperature scaling + draw correction) */
export function calibrate(p: Probs, temperature = 1, drawShift = 0): Probs {
  if (temperature === 1 && drawShift === 0) return p;
  const t = 1 / temperature;
  const h = Math.pow(p.home, t), d = Math.pow(p.draw, t) * Math.exp(drawShift), a = Math.pow(p.away, t);
  const z = h + d + a;
  return { home: h / z, draw: d / z, away: a / z };
}

export interface MatchContext {
  sh: TeamSnapshot;
  sa: TeamSnapshot;
  h2h: MatchRecord[];
}

export function contextFor(state: RatingState, fx: FixtureInput): MatchContext {
  return {
    sh: state.snapshot(fx.home, fx.date),
    sa: state.snapshot(fx.away, fx.date),
    h2h: state.headToHead(fx.home, fx.away, 6, 1500, fx.date),
  };
}

export function predict(state: RatingState, fx: FixtureInput, params: ModelParams = DEFAULT_PARAMS): Prediction {
  return predictFrom(contextFor(state, fx), fx, params);
}

export function predictFrom(ctx: MatchContext, fx: FixtureInput, params: ModelParams = DEFAULT_PARAMS): Prediction {
  const { sh, sa } = ctx;
  const neutral = !!fx.neutral;
  const muH = neutral ? params.muNeutral : params.muHome;
  const muA = neutral ? params.muNeutral : params.muAway;

  // 1) goal-strength model (recent goals scored / conceded, time-decayed)
  const lhS = muH * sh.attack * sa.defense;
  const laS = muA * sa.attack * sh.defense;
  // 2) Elo-implied goals
  const dr = sh.elo - sa.elo + (neutral ? 0 : params.homeAdvElo);
  const sup = params.supremacyScale * (expectedScore(dr) - 0.5);
  const total = lhS + laS;
  const lhE = Math.max(0.15, (total + sup) / 2);
  const laE = Math.max(0.15, (total - sup) / 2);
  const w = params.eloWeight;
  const gs = params.goalsScale ?? 1;
  let lh = gs * Math.exp((1 - w) * Math.log(lhS) + w * Math.log(lhE));
  let la = gs * Math.exp((1 - w) * Math.log(laS) + w * Math.log(laE));

  const factors: Factor[] = [];
  let cur: Probs = probsOf(lh, la, params.rho);
  factors.push({
    key: "base",
    label: "Teamstärke & Torbilanz",
    detail: `Elo ${Math.round(sh.elo)} : ${Math.round(sa.elo)}${neutral ? " (neutraler Platz)" : ", inkl. Heimvorteil"}; erwartete Tore ${lh.toFixed(2)} : ${la.toFixed(2)}`,
    deltaHome: pct(cur.home - 1 / 3),
    deltaAway: pct(cur.away - 1 / 3),
  });

  const apply = (key: string, label: string, detail: string, mh: number, ma: number) => {
    if (Math.abs(mh - 1) < 1e-4 && Math.abs(ma - 1) < 1e-4) return;
    lh *= mh;
    la *= ma;
    const next = probsOf(lh, la, params.rho);
    factors.push({ key, label, detail, deltaHome: pct(next.home - cur.home), deltaAway: pct(next.away - cur.away) });
    cur = next;
  };

  // 3) current form relative to expectation
  if (params.formWeight && sh.matches >= 3 && sa.matches >= 3) {
    const fr = clamp(sh.formResidual - sa.formResidual, -1, 1);
    const m = Math.exp(params.formWeight * fr);
    const word = (r: number) => (r > 0.15 ? "besser als erwartet" : r < -0.15 ? "schlechter als erwartet" : "wie erwartet");
    apply("form", "Aktuelle Form", `Heim ${word(sh.formResidual)}, Gast ${word(sa.formResidual)} (letzte 6 Spiele)`, m, 1 / m);
  }

  // 3b) home strength at home / away strength away
  const hw = params.homeFormWeight ?? 0;
  if (hw && !neutral && sh.homeAttack) {
    const mh = Math.pow((sh.homeAttack / sh.attack) * (sa.awayDefense / sa.defense), hw);
    const ma = Math.pow((sa.awayAttack / sa.attack) * (sh.homeDefense / sh.defense), hw);
    apply("venue", "Heim- & Auswärtsstärke", `Heimteam zu Hause: ${(sh.homeAttack * (params.muHome ?? 1.5)).toFixed(1)} Tore/Spiel · Gast auswärts: ${(sa.awayAttack * (params.muAway ?? 1.2)).toFixed(1)} Tore/Spiel`, mh, ma);
  }

  // 3c) fatigue
  const rw = params.restWeight ?? 0;
  if (rw) {
    const tired = (last: string | null) => {
      const d = daysSince(last, fx.date);
      return last && d > 0 && d < 4 ? (4 - d) / 3 : 0;
    };
    const th = tired(sh.lastDate), ta = tired(sa.lastDate);
    if (th || ta) {
      const rest = (last: string | null) => `${Math.round(daysSince(last, fx.date))} Tage Pause`;
      apply("rest", "Müdigkeit", `Heim: ${rest(sh.lastDate)} · Gast: ${rest(sa.lastDate)}`, Math.exp(-rw * th + 0.5 * rw * ta), Math.exp(-rw * ta + 0.5 * rw * th));
    }
  }

  // 4) head to head
  const h2h = ctx.h2h;
  if (params.h2hWeight && h2h.length >= 2) {
    const gd = h2h.reduce((s, m) => s + (m.home === fx.home ? m.hg - m.ag : m.ag - m.hg), 0) / h2h.length;
    const g = clamp(gd, -2, 2);
    const m = Math.exp(params.h2hWeight * g);
    apply("h2h", "Direkte Duelle", `${h2h.length} Duelle, Ø Tordifferenz ${gd >= 0 ? "+" : ""}${gd.toFixed(1)} für das Heimteam`, m, 1 / m);
  }

  // 5) injuries / suspensions
  if (fx.absences?.length) {
    const sideImpact = (side: "home" | "away") => {
      let att = 0, def = 0;
      for (const a of fx.absences!.filter((x) => x.side === side)) {
        const imp = clamp(a.importance, 0, 1);
        if (a.position === "D" || a.position === "G") def += imp;
        else att += imp;
      }
      return { att: Math.min(att, 1.5), def: Math.min(def, 1.5) };
    };
    const ih = sideImpact("home");
    const ia = sideImpact("away");
    const k = params.absenceWeight;
    const mh = Math.max(Math.exp(-0.25), Math.exp(-k * ih.att) * Math.exp(0.7 * k * ia.def));
    const ma = Math.max(Math.exp(-0.25), Math.exp(-k * ia.att) * Math.exp(0.7 * k * ih.def));
    const names = (side: "home" | "away") =>
      fx.absences!.filter((x) => x.side === side && x.importance >= 0.3).map((x) => x.player).slice(0, 3).join(", ") || "keine wichtigen";
    apply("absences", "Verletzte & Sperren", `Heim fehlt: ${names("home")} · Gast fehlt: ${names("away")}`, mh, ma);
  }

  // 6) player form (average rating of key players)
  if (params.playerFormWeight && fx.squadRating?.home && fx.squadRating?.away) {
    const d = clamp(fx.squadRating.home - fx.squadRating.away, -1, 1);
    const m = Math.exp(params.playerFormWeight * d);
    apply("players", "Form der Top-Spieler", `Ø Rating ${fx.squadRating.home.toFixed(2)} : ${fx.squadRating.away.toFixed(2)}`, m, 1 / m);
  }

  // 7) current goal trend (affects how many goals, not who wins)
  const gw = params.recentGoalsWeight ?? 0;
  if (gw && sh.recentGoalsRatio && sa.recentGoalsRatio) {
    const m = Math.pow(sh.recentGoalsRatio * sa.recentGoalsRatio, gw / 2);
    if (Math.abs(m - 1) > 0.01) {
      const word = m > 1 ? "mehr" : "weniger";
      apply("goaltrend", "Aktueller Tortrend", `In den letzten Spielen fielen ${word} Tore als sonst (Heim ×${sh.recentGoalsRatio.toFixed(2)}, Gast ×${sa.recentGoalsRatio.toFixed(2)})`, m, m);
    }
  }

  const final = probsOf(lh, la, params.rho);
  const raw = { home: final.home, draw: final.draw, away: final.away };
  let probs = calibrate(raw, params.temperature ?? 1, params.drawShift ?? 0);
  if (probs !== raw) {
    factors.push({
      key: "calibration",
      label: "Lernkorrektur",
      detail: "Ausgleich für systematische Fehler aus früheren Tipps",
      deltaHome: pct(probs.home - raw.home),
      deltaAway: pct(probs.away - raw.away),
    });
  }
  // bookmaker odds: they know things the free data does not (injuries, line-ups, insider news)
  const modelProbs = probs;
  let goalsSummary = final;
  const mw = params.marketWeight ?? 0;
  if (fx.market?.probs && mw > 0) {
    const mixed = blend(probs, fx.market.probs, mw);
    const mp = fx.market.probs;
    factors.push({
      key: "market",
      label: "Wettanbieter-Quoten",
      detail: `Quoten von ${fx.market.books ?? "mehreren"} Anbietern: ${Math.round(mp.home * 100)}/${Math.round(mp.draw * 100)}/${Math.round(mp.away * 100)} % · zählen zu ${Math.round(mw * 100)} %`,
      deltaHome: pct(mixed.home - probs.home),
      deltaAway: pct(mixed.away - probs.away),
    });
    probs = mixed;
    if (fx.market.over25 != null) {
      const target = blendBinary(final.over25, fx.market.over25, mw);
      const sc = scaleToOver25(lh, la, target, params.rho);
      lh *= sc;
      la *= sc;
      goalsSummary = probsOf(lh, la, params.rho);
    }
  }

  const tip = probs.home >= probs.draw && probs.home >= probs.away ? "1" : probs.away >= probs.draw ? "2" : "X";
  const dcs = [
    { tip: "1X" as const, p: probs.home + probs.draw },
    { tip: "X2" as const, p: probs.away + probs.draw },
    { tip: "12" as const, p: probs.home + probs.away },
  ].sort((a, b) => b.p - a.p);

  const pmax = Math.max(probs.home, probs.draw, probs.away);
  let pick: Prediction["pick"];
  if (probs.draw >= pmax - 0.03 && pmax >= 0.3 && probs.draw >= 0.3) pick = { label: "X", p: probs.draw };
  else if (pmax >= 0.45) pick = { label: tip, p: pmax };
  else pick = { label: dcs[0].tip, p: dcs[0].p };

  return {
    probs,
    pick,
    goals: goalsSummary.goals,
    modelProbs,
    market: fx.market,
    lambdas: { home: lh, away: la },
    over25: goalsSummary.over25,
    btts: goalsSummary.btts,
    topScores: goalsSummary.topScores.slice(0, 3),
    tip,
    doubleChance: dcs[0],
    factors,
    confidence: confidence({
      probs, matchesHome: sh.matches, matchesAway: sa.matches, hasAbsenceData: !!fx.hasAbsenceData,
      staleDays: Math.max(daysSince(sh.lastDate, fx.date), daysSince(sa.lastDate, fx.date)),
      highMin: params.confHigh ?? 0.6,
    }),
    teams: { home: sh, away: sa },
    h2h,
  };
}
