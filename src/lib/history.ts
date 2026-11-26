import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";
import { HISTORY_LEAGUES } from "./competitions";
import { TeamMatcher, normalizeTeam } from "./teammatch";

const OPENFOOTBALL = "https://raw.githubusercontent.com/openfootball/football.json/master";
const INTERNATIONAL = "https://raw.githubusercontent.com/martj42/international_results/master/results.csv";
const CACHE = path.join(process.cwd(), "data", "cache");
const HOURS = 3600 * 1000;

/** season strings like 2024-25, the last one being the season running on `today` */
export function seasons(today = new Date(), count = 5): string[] {
  const y = today.getUTCMonth() >= 6 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
  const out: string[] = [];
  for (let s = y - count + 1; s <= y; s++) out.push(`${s}-${String((s + 1) % 100).padStart(2, "0")}`);
  return out;
}

async function cachedFetch(url: string, file: string, maxAgeMs: number): Promise<string | null> {
  const p = path.join(CACHE, file);
  if (fs.existsSync(p) && Date.now() - fs.statSync(p).mtimeMs < maxAgeMs) {
    const body = fs.readFileSync(p, "utf8");
    return body === "404" ? null : body;
  }
  const res = await fetch(url);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  if (res.status === 404) {
    fs.writeFileSync(p, "404");
    return null;
  }
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const body = await res.text();
  fs.writeFileSync(p, body);
  return body;
}

interface OFMatch {
  date: string;
  team1: string;
  team2: string;
  score?: { ft?: [number, number]; et?: [number, number] };
}

const stripCountry = (n: string) => n.replace(/\s*\([A-Z]{2,3}\)\s*$/, "").trim();

export async function importClubHistory(log = console.log) {
  const db = getDb();
  const insert = db.prepare(
    "INSERT OR REPLACE INTO history(id, date, comp, home, away, hg, ag, neutral, source) VALUES(?,?,?,?,?,?,?,0,'openfootball')",
  );
  const setLeague = db.prepare("INSERT OR REPLACE INTO team_league(team, league) VALUES(?, ?)");
  const all = seasons();
  const current = all[all.length - 1];
  const leagueTeams = new Set<string>();
  const cups: { comp: string; matches: OFMatch[] }[] = [];
  let count = 0;

  for (const season of all) {
    for (const lg of HISTORY_LEAGUES) {
      const maxAge = season === current ? 12 * HOURS : 365 * 24 * HOURS;
      const body = await cachedFetch(`${OPENFOOTBALL}/${season}/${lg.file}.json`, `openfootball/${season}/${lg.file}.json`, maxAge);
      if (!body) continue;
      const matches: OFMatch[] = JSON.parse(body).matches ?? [];
      if (lg.comp === "CL" || lg.comp === "EL") {
        cups.push({ comp: lg.comp, matches });
        continue;
      }
      const tx = db.transaction(() => {
        for (const m of matches) {
          const ft = m.score?.ft;
          if (!ft || !m.date) continue;
          insert.run(`${m.date}|${m.team1}|${m.team2}`, m.date, lg.comp, m.team1, m.team2, ft[0], ft[1]);
          leagueTeams.add(m.team1);
          leagueTeams.add(m.team2);
          setLeague.run(m.team1, lg.comp);
          setLeague.run(m.team2, lg.comp);
          count++;
        }
      });
      tx();
    }
  }
  // European cup games: map "Club (POR)" names onto the league names
  const matcher = new TeamMatcher(leagueTeams);
  const map = (n: string) => matcher.find(stripCountry(n)) ?? stripCountry(n);
  for (const cup of cups) {
    db.transaction(() => {
      for (const m of cup.matches) {
        const ft = m.score?.et ?? m.score?.ft;
        if (!ft || !m.date) continue;
        const h = map(m.team1), a = map(m.team2);
        insert.run(`${m.date}|${h}|${a}`, m.date, cup.comp, h, a, ft[0], ft[1]);
        count++;
      }
    })();
  }
  log(`Vereins-Historie: ${count} Spiele importiert`);
}

export async function importNationalHistory(log = console.log, since = "2000-01-01") {
  const body = await cachedFetch(INTERNATIONAL, "international/results.csv", 12 * HOURS);
  if (!body) return;
  const db = getDb();
  const insert = db.prepare(
    "INSERT OR REPLACE INTO history(id, date, comp, home, away, hg, ag, neutral, source) VALUES(?,?,?,?,?,?,?,?,'intl')",
  );
  let count = 0;
  const lines = body.split("\n").slice(1);
  db.transaction(() => {
    for (const line of lines) {
      if (!line.trim()) continue;
      // date,home_team,away_team,home_score,away_score,tournament,city,country,neutral
      const cols = parseCsvLine(line);
      const [date, home, away, hs, as, tournament, , , neutral] = cols;
      if (date < since || hs === "NA" || hs === "" || as === "NA") continue;
      const h = `nat:${home}`, a = `nat:${away}`;
      insert.run(`${date}|${h}|${a}`, date, `nat:${tournament}`, h, a, Number(hs), Number(as), neutral === "TRUE" ? 1 : 0);
      count++;
    }
  })();
  log(`Länderspiel-Historie: ${count} Spiele importiert`);
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "", q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === "," && !q) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const TOP5_LEAGUE_IDS: Record<string, number> = { "en.1": 39, "es.1": 140, "de.1": 78, "it.1": 135, "fr.1": 61 };

export interface ScheduledMatch {
  key: string;
  leagueId: number;
  date: string;
  kickoff: string;
  round: string;
  home: string;
  away: string;
}

/** Upcoming league games from the openfootball schedule (fallback when API-Football is unavailable) */
export function scheduledFromOpenfootball(fromDay: string, toDay: string): ScheduledMatch[] {
  const season = seasons().at(-1)!;
  const out: ScheduledMatch[] = [];
  for (const [file, leagueId] of Object.entries(TOP5_LEAGUE_IDS)) {
    const p = path.join(CACHE, "openfootball", season, `${file}.json`);
    if (!fs.existsSync(p)) continue;
    const body = fs.readFileSync(p, "utf8");
    if (body === "404") continue;
    for (const m of JSON.parse(body).matches as (OFMatch & { time?: string; round?: string })[]) {
      if (m.score?.ft || m.date < fromDay || m.date > toDay) continue;
      const month = Number(m.date.slice(5, 7));
      const offset = month >= 4 && month <= 10 ? "+02:00" : "+01:00";
      out.push({
        key: `${m.date}|${m.team1}|${m.team2}`,
        leagueId,
        date: m.date,
        kickoff: `${m.date}T${m.time ?? "15:00"}:00${offset}`,
        round: m.round ?? "",
        home: m.team1,
        away: m.team2,
      });
    }
  }
  return out;
}

export function fallbackId(key: string): number {
  let h = 0;
  for (const ch of key) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  return -Math.abs(h || 1);
}

/**
 * Different sources (and openfootball seasons) spell clubs differently ("AS Monaco" / "AS Monaco FC").
 * Merge every spelling with the same normalised name onto one canonical key so ratings are not split.
 */
export function canonicalizeTeams(log = console.log) {
  const db = getDb();
  const rows = db.prepare(`
    SELECT t AS name, MAX(d) AS last, SUM(league) AS lg FROM (
      SELECT home AS t, date AS d, (comp NOT IN ('CL','EL') AND source = 'openfootball') AS league FROM history WHERE home NOT LIKE 'nat:%'
      UNION ALL
      SELECT away, date, (comp NOT IN ('CL','EL') AND source = 'openfootball') FROM history WHERE away NOT LIKE 'nat:%'
    ) GROUP BY t`).all() as { name: string; last: string; lg: number }[];
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = normalizeTeam(r.name);
    if (!k) continue;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const renames: [string, string][] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    // prefer the spelling used in league files, then the most recent one
    list.sort((a, b) => (b.lg > 0 ? 1 : 0) - (a.lg > 0 ? 1 : 0) || b.last.localeCompare(a.last) || b.lg - a.lg);
    for (const r of list.slice(1)) renames.push([r.name, list[0].name]);
  }
  db.transaction(() => {
    for (const [from, to] of renames) {
      db.prepare("UPDATE history SET home = ? WHERE home = ?").run(to, from);
      db.prepare("UPDATE history SET away = ? WHERE away = ?").run(to, from);
      db.prepare("UPDATE fixtures SET home_key = ? WHERE home_key = ?").run(to, from);
      db.prepare("UPDATE fixtures SET away_key = ? WHERE away_key = ?").run(to, from);
      db.prepare("DELETE FROM team_league WHERE team = ?").run(from);
    }
    db.prepare("DELETE FROM history WHERE rowid NOT IN (SELECT MIN(rowid) FROM history GROUP BY date, home, away)").run();
  })();
  if (renames.length) log(`Teamnamen vereinheitlicht: ${renames.length}`);
}
