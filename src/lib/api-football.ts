import { getDb } from "./db";

const BASE = "https://v3.football.api-sports.io";

export class PlanError extends Error {}

/** the API-Football account itself is blocked (e.g. suspended): every further call fails the same way */
export class AccessError extends Error {}

/** turns the `errors` field of an API-Football answer into the matching error (or null if there is none) */
export function apiError(endpoint: string, json: any): Error | null {
  const errors = json?.errors && !Array.isArray(json.errors) ? json.errors : {};
  if (errors.plan) return new PlanError(String(errors.plan));
  if (errors.access) return new AccessError(String(errors.access));
  // no or invalid key (e.g. GitHub secret missing): retrying every run is pointless, treat it like a blocked account
  if (errors.token) return new AccessError(String(errors.token));
  if (Object.keys(errors).length) return new Error(`API-Football ${endpoint}: ${JSON.stringify(errors)}`);
  return null;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

export function requestsToday(): number {
  const r = getDb().prepare("SELECT count FROM api_log WHERE day = ?").get(today()) as { count: number } | undefined;
  return r?.count ?? 0;
}

/**
 * GET an API-Football endpoint. Responses are cached in SQLite for `ttlSec`.
 * The key comes from API_FOOTBALL_KEY; in the Claude cloud environment the network proxy injects it.
 */
export async function apiGet<T = any>(endpoint: string, params: Record<string, string | number>, ttlSec = 3600): Promise<T[]> {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
  const url = `${BASE}/${endpoint}?${qs}`;
  const db = getDb();
  const cached = db.prepare("SELECT fetched_at, body FROM api_cache WHERE url = ?").get(url) as { fetched_at: number; body: string } | undefined;
  if (cached && Date.now() - cached.fetched_at < ttlSec * 1000) return JSON.parse(cached.body);

  const limit = Number(process.env.API_DAILY_LIMIT ?? 100);
  if (requestsToday() >= limit) throw new Error(`Tageslimit von ${limit} API-Abfragen erreicht`);

  const res = await fetch(url, { headers: { "x-apisports-key": process.env.API_FOOTBALL_KEY ?? "proxy-injected" } });
  db.prepare("INSERT INTO api_log(day, count) VALUES(?, 1) ON CONFLICT(day) DO UPDATE SET count = count + 1").run(today());
  if (!res.ok) throw new Error(`API-Football ${endpoint}: HTTP ${res.status}`);
  const json = await res.json();
  const err = apiError(endpoint, json);
  if (err) throw err;

  let response: T[] = json.response ?? [];
  // follow pagination (players endpoint)
  if (json.paging && json.paging.total > json.paging.current && json.paging.current < 5) {
    response = response.concat(await apiGet<T>(endpoint, { ...params, page: json.paging.current + 1 }, ttlSec));
  }
  db.prepare("INSERT OR REPLACE INTO api_cache(url, fetched_at, body) VALUES(?, ?, ?)").run(url, Date.now(), JSON.stringify(response));
  return response;
}
