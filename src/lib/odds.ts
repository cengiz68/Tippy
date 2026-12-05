import { getDb, setMeta } from "./db";
import { TeamMatcher } from "./teammatch";
import { fairProbs, median } from "@/model/odds";

const BASE = "https://api.the-odds-api.com/v4/sports";
export const ODDS_SPORTS: Record<string, number> = {
  soccer_epl: 39,
  soccer_spain_la_liga: 140,
  soccer_germany_bundesliga: 78,
  soccer_italy_serie_a: 135,
  soccer_france_ligue_one: 61,
  soccer_uefa_champs_league: 2,
};

interface OddsEvent {
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers: { markets: { key: string; outcomes: { name: string; price: number; point?: number }[] }[] }[];
}

export interface ParsedOdds {
  h: number; d: number; a: number;
  over25: number | null; under25: number | null;
  probs: { home: number; draw: number; away: number };
  pOver25: number | null;
  books: number;
}

/** median price per outcome over all bookmakers, plus fair probabilities */
export function parseEvent(e: OddsEvent): ParsedOdds | null {
  const H: number[] = [], D: number[] = [], A: number[] = [], O: number[] = [], U: number[] = [];
  for (const b of e.bookmakers ?? []) {
    for (const m of b.markets ?? []) {
      if (m.key === "h2h") {
        for (const o of m.outcomes) {
          if (o.name === e.home_team) H.push(o.price);
          else if (o.name === e.away_team) A.push(o.price);
          else if (o.name === "Draw") D.push(o.price);
        }
      } else if (m.key === "totals") {
        for (const o of m.outcomes) {
          if (o.point !== 2.5) continue;
          if (o.name === "Over") O.push(o.price);
          else if (o.name === "Under") U.push(o.price);
        }
      }
    }
  }
  if (!H.length || !D.length || !A.length) return null;
  const h = median(H), d = median(D), a = median(A);
  const [ph, pd, pa] = fairProbs([h, d, a]);
  const over25 = O.length ? median(O) : null, under25 = U.length ? median(U) : null;
  const pOver25 = over25 && under25 ? fairProbs([over25, under25])[0] : null;
  return { h, d, a, over25, under25, probs: { home: ph, draw: pd, away: pa }, pOver25, books: H.length };
}

/**
 * Fetch odds once a day (free plan: 500 credits/month, 2 credits per league) and attach them to our fixtures.
 * Needs ODDS_API_KEY; without it nothing happens.
 */
export async function syncOdds(log: (s: string) => void, localDay: (d: Date) => string) {
  const key = process.env.ODDS_API_KEY;
  if (!key) return;
  const db = getDb();
  const fixtures = db.prepare("SELECT id, day, league_id, home_name, away_name FROM fixtures WHERE status IN ('NS','TBD') AND id > 0").all() as {
    id: number; day: string; league_id: number; home_name: string; away_name: string;
  }[];
  if (!fixtures.length) return;
  const save = db.prepare(`INSERT OR REPLACE INTO odds(fixture_id, h, d, a, over25, under25, p_home, p_draw, p_away, p_over25, books, fetched_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
  let matched = 0, events = 0;
  for (const [sport, leagueId] of Object.entries(ODDS_SPORTS)) {
    const mine = fixtures.filter((f) => f.league_id === leagueId);
    if (!mine.length) continue;
    const cacheKey = `${BASE}/${sport}/odds?regions=eu&markets=h2h,totals`;
    const cached = db.prepare("SELECT fetched_at, body FROM api_cache WHERE url = ?").get(cacheKey) as { fetched_at: number; body: string } | undefined;
    let list: OddsEvent[];
    if (cached && Date.now() - cached.fetched_at < 20 * 3600 * 1000) list = JSON.parse(cached.body);
    else {
      try {
        const res = await fetch(`${BASE}/${sport}/odds?apiKey=${encodeURIComponent(key)}&regions=eu&markets=h2h,totals&oddsFormat=decimal`);
        if (!res.ok) {
          log(`Quoten ${sport}: HTTP ${res.status}`);
          continue;
        }
        list = await res.json();
        const left = res.headers.get("x-requests-remaining");
        if (left) setMeta("odds_credits_left", left);
        db.prepare("INSERT OR REPLACE INTO api_cache(url, fetched_at, body) VALUES(?,?,?)").run(cacheKey, Date.now(), JSON.stringify(list));
      } catch (e) {
        log(`Quoten ${sport}: ${(e as Error).message}`);
        continue;
      }
    }
    const homes = new TeamMatcher(mine.map((f) => f.home_name));
    const aways = new TeamMatcher(mine.map((f) => f.away_name));
    const now = new Date().toISOString();
    db.transaction(() => {
      for (const e of list) {
        events++;
        const day = localDay(new Date(e.commence_time));
        const hn = homes.find(e.home_team), an = aways.find(e.away_team);
        const f = mine.find((x) => x.home_name === hn && x.away_name === an && Math.abs(Date.parse(x.day) - Date.parse(day)) <= 86400000);
        const o = f && parseEvent(e);
        if (!f || !o) continue;
        save.run(f.id, o.h, o.d, o.a, o.over25, o.under25, o.probs.home, o.probs.draw, o.probs.away, o.pOver25, o.books, now);
        matched++;
      }
    })();
  }
  log(`Quoten: ${matched} von ${fixtures.length} offenen Spielen zugeordnet (${events} Angebote)`);
}

export function oddsFor(fixtureId: number) {
  return getDb().prepare("SELECT * FROM odds WHERE fixture_id = ?").get(fixtureId) as
    | { h: number; d: number; a: number; over25: number | null; under25: number | null; p_home: number; p_draw: number; p_away: number; p_over25: number | null; books: number; fetched_at: string }
    | undefined;
}
