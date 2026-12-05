/**
 * Weekly self-learning step.
 * 1. Walk through all real results in date order; every game is predicted only with data from before it.
 * 2. Tune the model on ~18 months of games, then test it on the most recent 6 months (unseen while tuning).
 * 3. Adopt the new settings only if they make fewer/smaller mistakes on those unseen games.
 */
import fs from "node:fs";
import path from "node:path";
import { loadHistory, buildState } from "../src/lib/engine";
import { contextFor, DEFAULT_PARAMS, type ModelParams } from "../src/model/predict";
import { learn, evaluate, type Sample } from "../src/model/learn";
import { metrics, baseRates, type Metrics } from "../src/model/backtest";
import { buildCalibrationSet, marketsFor, measureCombos } from "../src/model/markets";
import { blend } from "../src/model/odds";
import { getDb } from "../src/lib/db";
import { predictFrom } from "../src/model/predict";
import type { MatchRecord } from "../src/model/types";

const DATA = path.join(process.cwd(), "data");
const FILES = { club: path.join(DATA, "params.json"), nat: path.join(DATA, "params-nat.json") };
const LOG = path.join(DATA, "model-log.json");
const DAY = 86400000;

const CLUB_EVAL = new Set(["PL", "LL", "BL", "SA", "L1", "CL", "EL"]);
const isNat = (m: MatchRecord) => m.comp.startsWith("nat:") && !m.comp.toLowerCase().includes("friendly");

const readJson = <T>(p: string, fallback: T): T => {
  try {
    return JSON.parse(fs.readFileSync(p, "utf8"));
  } catch {
    return fallback;
  }
};

const log: any[] = readJson(LOG, []);
const CAL = path.join(DATA, "market-calibration.json");
if (process.argv.includes("--if-due") && log.length && fs.existsSync(CAL)) {
  const last = Date.parse(log[log.length - 1].date);
  if (Date.now() - last < 6 * DAY) {
    console.log(`Lernen übersprungen – letztes Training am ${log[log.length - 1].date.slice(0, 10)}`);
    process.exit(0);
  }
}

const history = loadHistory();
const lastDate = history.filter((m) => CLUB_EVAL.has(m.comp)).at(-1)?.date ?? history.at(-1)!.date;
const validFrom = new Date(Date.parse(lastDate) - 180 * DAY).toISOString().slice(0, 10);
const trainFrom = new Date(Date.parse(validFrom) - 540 * DAY).toISOString().slice(0, 10);

const samples = { club: { train: [] as Sample[], valid: [] as Sample[] }, nat: { train: [] as Sample[], valid: [] as Sample[] } };
const state = buildState([]);
console.log(`Gehe ${history.length} Spiele durch (Training ab ${trainFrom}, Test ab ${validFrom}) …`);
for (const m of history) {
  const kind = CLUB_EVAL.has(m.comp) ? "club" : isNat(m) ? "nat" : null;
  if (kind && m.date >= trainFrom && state.known(m.home) && state.known(m.away)) {
    const fx = { date: m.date, home: m.home, away: m.away, neutral: m.neutral };
    samples[kind][m.date >= validFrom ? "valid" : "train"].push({ ctx: contextFor(state, fx), fx, hg: m.hg, ag: m.ag, comp: kind === "club" ? m.comp : "nat" });
  }
  state.process(m);
}

const summary = (x: Metrics) => ({
  n: x.n, accuracy: x.accuracy, brier: x.brier, logLoss: x.logLoss,
  goalsLogLoss: x.goalsLogLoss, over25Accuracy: x.over25Accuracy, goalsMae: x.goalsMae,
});
const report: any = { createdAt: new Date().toISOString(), trainFrom, validFrom };
const calRows: Parameters<typeof buildCalibrationSet>[0] = [];
const allPreds: { id: number; pred: ReturnType<typeof predictFrom>; comp: string; hg: number; ag: number; date: string }[] = [];
const pct = (x: number) => (x * 100).toFixed(1) + "%";

for (const kind of ["club", "nat"] as const) {
  const { train, valid } = samples[kind];
  const current: ModelParams = { ...DEFAULT_PARAMS, ...readJson(FILES[kind], {}) };
  const res = learn(train, valid, current);
  fs.writeFileSync(FILES[kind], JSON.stringify(res.params, null, 2));

  const eloOnly: ModelParams = { ...res.params, eloWeight: 1, formWeight: 0, h2hWeight: 0, temperature: 1, drawShift: 0 };
  const br = baseRates(train.map((s) => ({ ...s.fx, hg: s.hg, ag: s.ag, comp: "" })));
  const model = metrics(evaluate(valid, res.params));
  for (const s of valid) calRows.push({ markets: marketsFor(predictFrom(s.ctx, s.fx, res.params)), hg: s.hg, ag: s.ag, comp: s.comp ?? kind });
  // league reliability and combos are measured on all ~2 years of games (more data, less noise)
  for (const s of [...train, ...valid]) {
    allPreds.push({ id: allPreds.length, pred: predictFrom(s.ctx, s.fx, res.params), comp: s.comp ?? kind, hg: s.hg, ag: s.ag, date: s.fx.date });
  }
  report[kind] = {
    params: res.params,
    period: `${valid[0]?.fx.date} – ${valid.at(-1)?.fx.date}`,
    model,
    eloOnly: metrics(evaluate(valid, eloOnly)),
    baseline: metrics(valid.map((s) => ({ probs: br, level: "niedrig" as const, hg: s.hg, ag: s.ag }))),
  };
  log.push({
    date: report.createdAt, kind, nTrain: train.length, nValid: valid.length, adopted: res.adopted,
    current: summary(res.current), candidate: summary(res.candidate), changes: res.changes,
  });
  console.log(`\n${kind === "club" ? "Vereine" : "Länderspiele"}: ${train.length} Trainings-, ${valid.length} Testspiele`);
  const line = (m: Metrics) => `Treffer ${pct(m.accuracy)}  LogLoss ${m.logLoss.toFixed(4)}  Ü/U2.5 ${pct(m.over25Accuracy)}  Tor-Abweichung ${m.goalsMae.toFixed(2)}`;
  console.log(`  bisher: ${line(res.current)}`);
  console.log(`  neu:    ${line(res.candidate)}`);
  console.log(`  "Sicherheit hoch" ab ${Math.round(res.params.confHigh * 100)} % Favoriten-Chance`);
  console.log(`  ${res.adopted ? "→ übernommen" : "→ nicht übernommen (nicht besser)"}`, res.changes);
}

const cal = buildCalibrationSet(calRows);
fs.writeFileSync(CAL, JSON.stringify(cal, null, 2));

// how reliable is the app per competition?
const byComp: Record<string, any> = {};
for (const comp of [...new Set(allPreds.map((x) => x.comp))]) {
  const sel = allPreds.filter((x) => x.comp === comp);
  const outcome = (x: (typeof sel)[0]) => (x.hg > x.ag ? "1" : x.hg === x.ag ? "X" : "2");
  const fav = sel.filter((x) => Math.max(x.pred.probs.home, x.pred.probs.away) >= 0.6);
  const favHit = fav.filter((x) => (x.pred.probs.home > x.pred.probs.away ? x.hg > x.ag : x.ag > x.hg)).length;
  const dc = sel.filter((x) => Math.max(x.pred.probs.home, x.pred.probs.away) + x.pred.probs.draw >= 0.85);
  const dcHit = dc.filter((x) => (x.pred.probs.home >= x.pred.probs.away ? x.hg >= x.ag : x.ag >= x.hg)).length;
  byComp[comp] = {
    n: sel.length,
    accuracy: sel.filter((x) => outcome(x) === x.pred.tip).length / sel.length,
    favourite: { n: fav.length, hit: favHit },
    doubleChance: { n: dc.length, hit: dcHit },
  };
}
report.byComp = byComp;

// how often were the k best tips of a day all right?
const daysMap = new Map<string, typeof allPreds>();
for (const x of allPreds) daysMap.set(x.date, [...(daysMap.get(x.date) ?? []), x]);
report.combos = measureCombos([...daysMap.values()], cal);
// how much should the bookmaker odds count? learned from our own stored tips (model vs. market before kick-off)
const oddRows = (getDb().prepare(`SELECT f.hg, f.ag, p.data FROM fixtures f JOIN predictions p ON p.fixture_id = f.id
  WHERE f.status IN ('FT','AET','PEN') AND f.hg IS NOT NULL AND p.created_at < f.kickoff`).all() as { hg: number; ag: number; data: string }[])
  .map((r) => ({ ...r, p: JSON.parse(r.data) }))
  .filter((r) => r.p.modelProbs && r.p.market?.probs);
if (oddRows.length) {
  const out = (r: (typeof oddRows)[0]) => (r.hg > r.ag ? "home" : r.hg === r.ag ? "draw" : "away") as "home" | "draw" | "away";
  const ll = (w: number) => oddRows.reduce((a, r) => a - Math.log(Math.max(1e-9, blend(r.p.modelProbs, r.p.market.probs, w)[out(r)])), 0) / oddRows.length;
  const acc = (w: number) => oddRows.filter((r) => {
    const b = blend(r.p.modelProbs, r.p.market.probs, w);
    const pick = (["home", "draw", "away"] as const).reduce((x, y) => (b[y] > b[x] ? y : x));
    return pick === out(r);
  }).length / oddRows.length;
  const clubParams = JSON.parse(fs.readFileSync(FILES.club, "utf8"));
  const before = clubParams.marketWeight ?? DEFAULT_PARAMS.marketWeight;
  let best = before;
  if (oddRows.length >= 80) {
    for (let w = 0; w <= 1.0001; w += 0.1) if (ll(w) < ll(best) - 1e-4) best = Math.round(w * 10) / 10;
  }
  report.marketCompare = { n: oddRows.length, app: acc(0), market: acc(1), mix: acc(best), weight: best };
  if (best !== before) {
    for (const f of [FILES.club, FILES.nat]) fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, "utf8")), marketWeight: best }, null, 2));
  }
  log.push({
    date: report.createdAt, kind: "markt", nTrain: oddRows.length, nValid: oddRows.length, adopted: best !== before,
    current: { accuracy: acc(before), logLoss: ll(before) }, candidate: { accuracy: acc(best), logLoss: ll(best) },
    changes: best !== before ? { marketWeight: [before, best] } : {},
  });
  console.log(`\nQuoten: ${oddRows.length} Spiele · Treffer App ${pct(acc(0))}, Quoten ${pct(acc(1))}, Mischung ${pct(acc(best))} (Gewicht ${best})${oddRows.length < 80 ? " – noch zu wenige Spiele zum Lernen" : ""}`);
}

fs.writeFileSync(path.join(DATA, "backtest.json"), JSON.stringify(report, null, 2));

console.log("\nPro Wettbewerb (Favorit ≥ 60 % / doppelte Chance ≥ 85 %):");
for (const [c, v] of Object.entries(byComp)) {
  console.log(`  ${c.padEnd(4)} Favorit ${pct(v.favourite.hit / (v.favourite.n || 1))} (n=${v.favourite.n})  DC ${pct(v.doubleChance.hit / (v.doubleChance.n || 1))} (n=${v.doubleChance.n})`);
}
console.log("Kombis (beste Tipps eines Tages, alle richtig):");
for (const [k, v] of Object.entries(report.combos as Record<string, any>)) console.log(`  ${k}er: ${pct(v.hit / (v.n || 1))} (n=${v.n}, erwartet ${pct(v.expected)})`);
fs.writeFileSync(LOG, JSON.stringify(log.slice(-104), null, 2));
