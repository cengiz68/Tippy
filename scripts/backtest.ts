/**
 * Walk-forward backtest on real results: every match is predicted using only games played before it.
 * Parameters are tuned on season 2024-25 and then judged on 2025-26 + 2026-27 (never seen during tuning).
 */
import fs from "node:fs";
import path from "node:path";
import { loadHistory, buildState, saveParams } from "../src/lib/engine";
import { predict, DEFAULT_PARAMS, type ModelParams } from "../src/model/predict";
import { metrics, baseRates, type Evaluated } from "../src/model/backtest";
import type { MatchRecord } from "../src/model/types";

const TUNE = ["2024-07-01", "2025-07-01"];
const TEST = ["2025-07-01", "2099-01-01"];
const CLUB_EVAL = new Set(["PL", "LL", "BL", "SA", "L1", "CL", "EL"]);
const isNatEval = (m: MatchRecord) => m.comp.startsWith("nat:") && !m.comp.toLowerCase().includes("friendly");

const grid: ModelParams[] = [];
for (const eloWeight of [0.3, 0.5, 0.7, 1])
  for (const formWeight of [0, 0.1, 0.2])
    for (const homeAdvElo of [60, 80])
      for (const supremacyScale of [3.8, 4.4, 5.2, 6.2, 7.4])
        grid.push({ ...DEFAULT_PARAMS, eloWeight, formWeight, homeAdvElo, supremacyScale, h2hWeight: 0.03 });
const ELO_ONLY: ModelParams = { ...DEFAULT_PARAMS, eloWeight: 1, formWeight: 0, h2hWeight: 0 };

const history = loadHistory();
const state = buildState([]);
const clubTune: Evaluated[][] = grid.map(() => []);
const natTune: Evaluated[][] = grid.map(() => []);
const pending: { m: MatchRecord; kind: "club" | "nat"; set: "tune" | "test" }[] = [];
const testMatches: MatchRecord[] = [];
const testPreds = new Map<MatchRecord, Map<number, Evaluated>>();

console.log(`Walk-forward über ${history.length} Spiele …`);
for (const m of history) {
  const club = CLUB_EVAL.has(m.comp);
  const nat = isNatEval(m) && m.date >= "2022-07-01";
  const inTune = m.date >= TUNE[0] && m.date < TUNE[1];
  const inTest = m.date >= TEST[0] && m.date < TEST[1];
  if ((club || nat) && (inTune || inTest) && state.known(m.home) && state.known(m.away)) {
    const fx = { date: m.date, home: m.home, away: m.away, neutral: m.neutral };
    if (inTune) {
      grid.forEach((p, i) => {
        const r = predict(state, fx, p);
        (club ? clubTune : natTune)[i].push({ probs: r.probs, level: r.confidence.level, hg: m.hg, ag: m.ag });
      });
    } else {
      // keep the state at this point by predicting now for a few candidate parameter sets
      const preds = new Map<number, Evaluated>();
      grid.forEach((p, i) => {
        const r = predict(state, fx, p);
        preds.set(i, { probs: r.probs, level: r.confidence.level, hg: m.hg, ag: m.ag });
      });
      const e = predict(state, fx, ELO_ONLY);
      preds.set(-1, { probs: e.probs, level: e.confidence.level, hg: m.hg, ag: m.ag });
      testPreds.set(m, preds);
      testMatches.push(m);
      pending.push({ m, kind: club ? "club" : "nat", set: "test" });
    }
  }
  state.process(m);
}

function best(sets: Evaluated[][]) {
  let bi = 0, bb = Infinity;
  sets.forEach((s, i) => {
    const b = metrics(s).brier;
    if (b < bb) (bb = b), (bi = i);
  });
  return bi;
}
const bestClub = best(clubTune);
const bestNat = best(natTune);
console.log("Beste Parameter (Vereine):", grid[bestClub]);
console.log("Beste Parameter (Länder):", grid[bestNat]);

function report(kind: "club" | "nat", idx: number) {
  const rows = pending.filter((p) => p.kind === kind);
  const model = rows.map((p) => testPreds.get(p.m)!.get(idx)!);
  const eloOnly = rows.map((p) => testPreds.get(p.m)!.get(-1)!);
  const tuneMatches = history.filter((m) => m.date >= TUNE[0] && m.date < TUNE[1] && (kind === "club" ? CLUB_EVAL.has(m.comp) : isNatEval(m)));
  const br = baseRates(tuneMatches);
  const base = rows.map((p) => ({ probs: br, level: "niedrig" as const, hg: p.m.hg, ag: p.m.ag }));
  const mm = metrics(model), me = metrics(eloOnly), mb = metrics(base);
  return { model: mm, eloOnly: me, baseline: mb, period: `${rows[0]?.m.date} – ${rows[rows.length - 1]?.m.date}` };
}

const result = {
  createdAt: new Date().toISOString(),
  tunePeriod: TUNE,
  club: { params: grid[bestClub], ...report("club", bestClub) },
  nat: { params: grid[bestNat], ...report("nat", bestNat) },
};
fs.writeFileSync(path.join(process.cwd(), "data", "backtest.json"), JSON.stringify(result, null, 2));
saveParams({ ...grid[bestClub] });
fs.writeFileSync(path.join(process.cwd(), "data", "params-nat.json"), JSON.stringify(grid[bestNat], null, 2));

const f = (x: number) => (x * 100).toFixed(1) + "%";
for (const k of ["club", "nat"] as const) {
  const r = result[k];
  console.log(`\n=== ${k === "club" ? "Vereine (Top 5 + CL/EL)" : "Länderspiele (Pflichtspiele)"}: Testzeitraum ${r.period}, n=${r.model.n}`);
  console.log(`Modell      Treffer ${f(r.model.accuracy)}  Brier ${r.model.brier.toFixed(4)}  LogLoss ${r.model.logLoss.toFixed(4)}`);
  console.log(`Nur Elo     Treffer ${f(r.eloOnly.accuracy)}  Brier ${r.eloOnly.brier.toFixed(4)}  LogLoss ${r.eloOnly.logLoss.toFixed(4)}`);
  console.log(`Basisrate   Treffer ${f(r.baseline.accuracy)}  Brier ${r.baseline.brier.toFixed(4)}  LogLoss ${r.baseline.logLoss.toFixed(4)}`);
  for (const [lvl, v] of Object.entries(r.model.byLevel)) console.log(`  Sicherheit ${lvl.padEnd(8)} n=${String(v.n).padStart(5)}  Treffer ${f(v.hit / (v.n || 1))}`);
  console.table(r.model.calibration.map((c) => ({ ...c, predicted: f(c.predicted), actual: f(c.actual) })));
}
