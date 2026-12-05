import fs from "node:fs";
import path from "node:path";
import { getDb, getMeta } from "./db";
import type { Prediction } from "@/model/types";
import { COMP_BY_ID } from "./competitions";

export interface FixtureRow {
  id: number;
  kickoff: string;
  day: string;
  league_id: number;
  league_name: string;
  league_logo: string | null;
  round: string | null;
  home_name: string;
  away_name: string;
  home_logo: string | null;
  away_logo: string | null;
  status: string;
  hg: number | null;
  ag: number | null;
  venue: string | null;
  kind: "club" | "nat";
  pred: Prediction | null;
  pred_created: string | null;
}

function rowToFixture(r: any): FixtureRow {
  return { ...r, pred: r.data ? JSON.parse(r.data) : null, pred_created: r.created_at ?? null };
}

const SELECT = "SELECT f.*, p.data, p.created_at FROM fixtures f LEFT JOIN predictions p ON p.fixture_id = f.id";

export function fixturesForDay(day: string): FixtureRow[] {
  return (getDb().prepare(`${SELECT} WHERE f.day = ? ORDER BY f.kickoff`).all(day) as any[]).map(rowToFixture);
}

export function availableDays(): string[] {
  const from = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
  return (getDb().prepare("SELECT DISTINCT day FROM fixtures WHERE day >= ? ORDER BY day").all(from) as { day: string }[]).map((r) => r.day);
}

export function fixture(id: number): FixtureRow | null {
  const r = getDb().prepare(`${SELECT} WHERE f.id = ?`).get(id);
  return r ? rowToFixture(r) : null;
}

export function absencesFor(id: number) {
  return getDb().prepare("SELECT * FROM absences WHERE fixture_id = ? ORDER BY importance DESC").all(id) as {
    side: string; player: string; importance: number; position: string | null; reason: string | null;
  }[];
}

export function upcomingTopTips(fromDay: string, limit = 30): FixtureRow[] {
  return (getDb()
    .prepare(`${SELECT} WHERE f.status IN ('NS','TBD') AND f.day >= ? AND p.conf_level = 'hoch' ORDER BY p.conf_score DESC, f.kickoff LIMIT ?`)
    .all(fromDay, limit) as any[]).map(rowToFixture);
}

/** finished games for which a prediction was stored before kick-off */
export function liveRecord(): FixtureRow[] {
  return (getDb()
    .prepare(`${SELECT} WHERE f.status IN ('FT','AET','PEN') AND p.created_at < f.kickoff ORDER BY f.kickoff DESC`)
    .all() as any[]).map(rowToFixture);
}

export function syncInfo() {
  return {
    lastSync: getMeta("last_sync"),
    historyUntil: getMeta("history_until"),
    source: getMeta("source") ?? "api-football",
    injuries: getMeta("injuries_available") === "1",
  };
}

export function backtest(): any | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "backtest.json"), "utf8"));
  } catch {
    return null;
  }
}

export function compOrder(id: number) {
  return COMP_BY_ID.get(id)?.order ?? 99;
}

export function teamLabel(key: string) {
  return key.replace(/^nat:/, "");
}

export function allFixtureIds(): number[] {
  return (getDb().prepare("SELECT id FROM fixtures").all() as { id: number }[]).map((r) => r.id);
}

export interface LearnEntry {
  date: string;
  kind: "club" | "nat" | "markt";
  nTrain: number;
  nValid: number;
  adopted: boolean;
  current: { accuracy: number; logLoss: number };
  candidate: { accuracy: number; logLoss: number };
  changes: Record<string, [number, number]>;
}

export function learnLog(): LearnEntry[] {
  try {
    return JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "model-log.json"), "utf8"));
  } catch {
    return [];
  }
}

export interface ScorerRow {
  comp: string;
  player: string;
  goals: number;
  assists: number;
  played: number;
}

/** top scorers of a team in league + Champions League (summed per player) */
export function scorersFor(teamKey: string, limit = 3): ScorerRow[] {
  return getDb()
    .prepare(
      `SELECT GROUP_CONCAT(comp, ' + ') AS comp, player, SUM(goals) goals, SUM(COALESCE(assists,0)) assists, SUM(played) played
       FROM scorers WHERE team_key = ? GROUP BY player ORDER BY goals DESC, assists DESC LIMIT ?`,
    )
    .all(teamKey, limit) as ScorerRow[];
}

/** goals the team scored this season in the competitions above (for the share of a scorer) */
export function teamGoalsThisSeason(teamKey: string, since: string): number {
  const r = getDb()
    .prepare(
      `SELECT COALESCE(SUM(CASE WHEN home = ? THEN hg ELSE ag END), 0) g FROM history
       WHERE (home = ? OR away = ?) AND date >= ? AND comp IN ('PL','LL','BL','SA','L1','CL')`,
    )
    .get(teamKey, teamKey, teamKey, since) as { g: number };
  return r.g;
}

export function fixtureKeys(id: number): { home_key: string; away_key: string } | null {
  return (getDb().prepare("SELECT home_key, away_key FROM fixtures WHERE id = ?").get(id) as any) ?? null;
}

export interface BestTipRow extends FixtureRow {
  market: import("@/model/markets").MarketKey;
  tip_p: number;
  tip_score: number;
  tip_measured: number | null;
  tip_rank: number;
}

const BEST_SELECT = `SELECT f.*, p.data, p.created_at, b.market, b.p AS tip_p, b.score AS tip_score, b.measured AS tip_measured, b.rank AS tip_rank
  FROM best_tips b JOIN fixtures f ON f.id = b.fixture_id LEFT JOIN predictions p ON p.fixture_id = f.id WHERE b.current = 1`;

/** the current "Beste 5" plus today's tips that already kicked off */
export function bestTipsFor(days: string[]): BestTipRow[] {
  return (getDb().prepare(`${BEST_SELECT} AND f.day IN (${days.map(() => "?").join(",")}) ORDER BY b.score DESC`).all(...days) as any[]).map(
    (r) => ({ ...rowToFixture(r), market: r.market, tip_p: r.tip_p, tip_score: r.tip_score, tip_measured: r.tip_measured, tip_rank: r.tip_rank }),
  );
}

/** all finished "Beste 5" tips, newest first */
export function bestTipsRecord(): BestTipRow[] {
  return (getDb().prepare(`${BEST_SELECT} AND f.status IN ('FT','AET','PEN') AND f.hg IS NOT NULL ORDER BY f.kickoff DESC`).all() as any[]).map(
    (r) => ({ ...rowToFixture(r), market: r.market, tip_p: r.tip_p, tip_score: r.tip_score, tip_measured: r.tip_measured, tip_rank: r.tip_rank }),
  );
}
