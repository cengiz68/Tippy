import { getDb } from "./db";

const BASE = "https://api.football-data.org/v4";
const calls: number[] = [];

export interface FdMatch {
  id: number;
  utcDate: string;
  status: string;
  matchday: number | null;
  stage: string | null;
  homeTeam: { id: number | null; name: string | null; crest?: string | null };
  awayTeam: { id: number | null; name: string | null; crest?: string | null };
  score: { fullTime: { home: number | null; away: number | null } };
  competition: { code: string; emblem?: string | null };
}

/** football-data ids are offset so they never collide with API-Football fixture ids */
export const FD_ID_OFFSET = 1_000_000_000;

const STATUS: Record<string, string> = {
  SCHEDULED: "NS", TIMED: "NS", IN_PLAY: "LIVE", PAUSED: "HT", FINISHED: "FT", AWARDED: "FT",
  POSTPONED: "PST", SUSPENDED: "SUSP", CANCELLED: "CANC",
};

const STAGES: Record<string, string> = {
  LEAGUE_STAGE: "Ligaphase", GROUP_STAGE: "Gruppenphase", PLAYOFFS: "Playoffs", LAST_16: "Achtelfinal",
  QUARTER_FINALS: "Viertelfinal", SEMI_FINALS: "Halbfinal", FINAL: "Final",
};

export function fdStatus(s: string): string {
  return STATUS[s] ?? s;
}

export function fdRound(m: Pick<FdMatch, "matchday" | "stage">): string {
  if (m.stage && m.stage !== "REGULAR_SEASON") {
    const st = STAGES[m.stage] ?? m.stage;
    return m.matchday && m.stage.endsWith("STAGE") ? `${st} · Spieltag ${m.matchday}` : st;
  }
  return m.matchday ? `Spieltag ${m.matchday}` : "";
}

async function throttle() {
  // free plan: 10 requests per minute
  const now = Date.now();
  while (calls.length && now - calls[0] > 60_000) calls.shift();
  if (calls.length >= 9) await new Promise((r) => setTimeout(r, 61_000 - (now - calls[0])));
  calls.push(Date.now());
}

export async function fdGet<T = any>(pathAndQuery: string, ttlSec = 1800): Promise<T> {
  const url = `${BASE}${pathAndQuery}`;
  const db = getDb();
  const cached = db.prepare("SELECT fetched_at, body FROM api_cache WHERE url = ?").get(url) as { fetched_at: number; body: string } | undefined;
  if (cached && Date.now() - cached.fetched_at < ttlSec * 1000) return JSON.parse(cached.body);
  await throttle();
  const res = await fetch(url, { headers: { "X-Auth-Token": process.env.FOOTBALL_DATA_KEY || "proxy-injected" } });
  if (!res.ok) throw new Error(`football-data ${pathAndQuery}: HTTP ${res.status}`);
  const body = await res.text();
  db.prepare("INSERT OR REPLACE INTO api_cache(url, fetched_at, body) VALUES(?, ?, ?)").run(url, Date.now(), body);
  return JSON.parse(body);
}
