import { getDb } from "./db";
import { HISTORY_LEAGUES, NATION_PRIOR, UNKNOWN_CLUB_PRIOR, kFor } from "./competitions";
import { RatingState } from "@/model/ratings";
import type { MatchRecord } from "@/model/types";
import { DEFAULT_PARAMS, type ModelParams } from "@/model/predict";
import fs from "node:fs";
import path from "node:path";

export function loadHistory(until?: string): MatchRecord[] {
  const rows = getDb()
    .prepare(`SELECT date, comp, home, away, hg, ag, neutral FROM history ${until ? "WHERE date < ?" : ""} ORDER BY date, id`)
    .all(...(until ? [until] : [])) as (Omit<MatchRecord, "neutral"> & { neutral: number })[];
  return rows.map((r) => ({ ...r, neutral: !!r.neutral }));
}

export function priorFn(): (key: string) => number {
  const rows = getDb().prepare("SELECT team, league FROM team_league").all() as { team: string; league: string }[];
  const leaguePrior = new Map(HISTORY_LEAGUES.map((l) => [l.comp, l.prior]));
  const prior = new Map(rows.map((r) => [r.team, leaguePrior.get(r.league) ?? UNKNOWN_CLUB_PRIOR]));
  return (key) => (key.startsWith("nat:") ? NATION_PRIOR : prior.get(key) ?? UNKNOWN_CLUB_PRIOR);
}

export function buildState(history: MatchRecord[], halfLifeDays = 240): RatingState {
  const state = new RatingState({ prior: priorFn(), kFor, halfLifeDays });
  for (const m of history) state.process(m);
  return state;
}

const PARAMS_FILE = path.join(process.cwd(), "data", "params.json");

export function loadParams(): ModelParams {
  try {
    return { ...DEFAULT_PARAMS, ...JSON.parse(fs.readFileSync(PARAMS_FILE, "utf8")) };
  } catch {
    return DEFAULT_PARAMS;
  }
}

export function saveParams(p: Partial<ModelParams>) {
  fs.writeFileSync(PARAMS_FILE, JSON.stringify(p, null, 2));
}
