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
import { buildCalibration, marketsFor } from "../src/model/markets";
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
    samples[kind][m.date >= validFrom ? "valid" : "train"].push({ ctx: contextFor(state, fx), fx, hg: m.hg, ag: m.ag });
  }
  state.process(m);
}

const summary = (x: Metrics) => ({
  n: x.n, accuracy: x.accuracy, brier: x.brier, logLoss: x.logLoss,
  goalsLogLoss: x.goalsLogLoss, over25Accuracy: x.over25Accuracy, goalsMae: x.goalsMae,
});
const report: any = { createdAt: new Date().toISOString(), trainFrom, validFrom };
const calRows: Parameters<typeof buildCalibration>[0] = [];
const pct = (x: number) => (x * 100).toFixed(1) + "%";

for (const kind of ["club", "nat"] as const) {
  const { train, valid } = samples[kind];
  const current: ModelParams = { ...DEFAULT_PARAMS, ...readJson(FILES[kind], {}) };
  const res = learn(train, valid, current);
  fs.writeFileSync(FILES[kind], JSON.stringify(res.params, null, 2));

  const eloOnly: ModelParams = { ...res.params, eloWeight: 1, formWeight: 0, h2hWeight: 0, temperature: 1, drawShift: 0 };
  const br = baseRates(train.map((s) => ({ ...s.fx, hg: s.hg, ag: s.ag, comp: "" })));
  const model = metrics(evaluate(valid, res.params));
  for (const s of valid) calRows.push({ markets: marketsFor(predictFrom(s.ctx, s.fx, res.params)), hg: s.hg, ag: s.ag });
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

fs.writeFileSync(path.join(DATA, "backtest.json"), JSON.stringify(report, null, 2));
const cal = buildCalibration(calRows);
fs.writeFileSync(CAL, JSON.stringify(cal, null, 2));
console.log("\nTipp-Arten – gemessen auf Testspielen (Modell ≥ 80 %):");
for (const [k, list] of Object.entries(cal)) {
  const sel = list!.filter((b) => b.lo >= 0.8);
  const n = sel.reduce((a, b) => a + b.n, 0), h = sel.reduce((a, b) => a + b.hit, 0);
  if (n) console.log(`  ${k.padEnd(7)} n=${String(n).padStart(4)}  eingetroffen ${pct(h / n)}`);
}
fs.writeFileSync(LOG, JSON.stringify(log.slice(-104), null, 2));
