import fs from "node:fs";
import path from "node:path";
import { getDb, getMeta, setMeta } from "./db";
import { AccessError, apiGet, PlanError, requestsToday } from "./api-football";
import { enabledCompetitions, COMP_BY_ID, COMP_BY_FD, FINISHED, NOT_STARTED } from "./competitions";
import { fdGet, fdRound, fdStatus, FD_ID_OFFSET, type FdMatch } from "./football-data";
import { importClubHistory, importNationalHistory, scheduledFromOpenfootball, fallbackId, canonicalizeTeams } from "./history";
import { TeamMatcher } from "./teammatch";
import { buildState, loadHistory, loadParams } from "./engine";
import { predict, DEFAULT_PARAMS, type ModelParams } from "@/model/predict";
import { bestTips, toCalibrationSet, type CalibrationSet } from "@/model/markets";
import { syncOdds, oddsFor } from "./odds";
import { syncAgentNotes } from "./agent-notes";
import type { Absence } from "@/model/types";

export const TZ = "Europe/Zurich";

export function localDay(offsetDays = 0, base = new Date()): string {
  const d = new Date(base.getTime() + offsetDays * 86400000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

function natParams(): ModelParams {
  try {
    return { ...DEFAULT_PARAMS, ...JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "params-nat.json"), "utf8")) };
  } catch {
    return loadParams();
  }
}

const POS: Record<string, string> = { Goalkeeper: "G", Defender: "D", Midfielder: "M", Attacker: "F" };

/** importance (0..1) and position of every squad player, plus average rating of the 11 most used players */
async function squadInfo(teamId: number, season: number) {
  const rows = await apiGet<any>("players", { team: teamId, season }, 24 * 3600);
  const players = rows.map((r) => {
    const st = (r.statistics ?? []).reduce(
      (a: any, s: any) => ({
        min: a.min + (s.games?.minutes ?? 0),
        ga: a.ga + (s.goals?.total ?? 0) + (s.goals?.assists ?? 0),
        rating: s.games?.rating ? Number(s.games.rating) : a.rating,
        pos: s.games?.position ?? a.pos,
      }),
      { min: 0, ga: 0, rating: 0, pos: "" },
    );
    return { id: r.player.id as number, name: r.player.name as string, ...st };
  });
  const maxMin = Math.max(1, ...players.map((p) => p.min));
  const maxGa = Math.max(1, ...players.map((p) => p.ga));
  const byId = new Map<number, { importance: number; position: string }>();
  for (const p of players) byId.set(p.id, { importance: Math.min(1, 0.75 * (p.min / maxMin) + 0.25 * (p.ga / maxGa)), position: POS[p.pos] ?? "M" });
  const top = players.filter((p) => p.rating).sort((a, b) => b.min - a.min).slice(0, 11);
  const rating = top.length >= 7 ? top.reduce((s, p) => s + p.rating, 0) / top.length : undefined;
  return { byId, rating };
}

function marketFor(fixtureId: number) {
  const o = oddsFor(fixtureId);
  return o ? { probs: { home: o.p_home, draw: o.p_draw, away: o.p_away }, over25: o.p_over25, books: o.books } : undefined;
}

export async function runSync(log: (s: string) => void = console.log) {
  const db = getDb();
  await importClubHistory(log);
  await importNationalHistory(log);
  canonicalizeTeams(log);

  const comps = enabledCompetitions();
  const clubNames = (db.prepare("SELECT DISTINCT home AS t FROM history WHERE home NOT LIKE 'nat:%' UNION SELECT DISTINCT away FROM history WHERE away NOT LIKE 'nat:%'").all() as { t: string }[]).map((r) => r.t);
  const natNames = (db.prepare("SELECT DISTINCT home AS t FROM history WHERE home LIKE 'nat:%'").all() as { t: string }[]).map((r) => r.t.slice(4));
  const clubMatcher = new TeamMatcher(clubNames);
  const natMatcher = new TeamMatcher(natNames);
  const keyFor = (name: string, kind: "club" | "nat") =>
    kind === "nat" ? `nat:${natMatcher.find(name) ?? name}` : clubMatcher.find(name) ?? name;

  const fin = [...FINISHED].map((s) => `'${s}'`).join(",");
  const KEEP = `fixtures.status IN (${fin}) AND fixtures.hg IS NOT NULL AND (excluded.status NOT IN (${fin}) OR excluded.hg IS NULL)`;
  const upsert = db.prepare(`INSERT INTO fixtures(id, kickoff, day, league_id, league_name, league_logo, round, home_name, away_name, home_logo, away_logo,
      home_id, away_id, home_key, away_key, status, hg, ag, venue, neutral, kind, updated_at)
    VALUES(@id,@kickoff,@day,@league_id,@league_name,@league_logo,@round,@home_name,@away_name,@home_logo,@away_logo,@home_id,@away_id,@home_key,@away_key,@status,@hg,@ag,@venue,@neutral,@kind,@updated_at)
    ON CONFLICT(id) DO UPDATE SET
      -- a finished game keeps its result: the API sometimes returns an outdated copy ("TIMED", no score) for hours
      kickoff=CASE WHEN ${KEEP} THEN fixtures.kickoff ELSE excluded.kickoff END,
      day=CASE WHEN ${KEEP} THEN fixtures.day ELSE excluded.day END,
      status=CASE WHEN ${KEEP} THEN fixtures.status ELSE excluded.status END,
      hg=CASE WHEN ${KEEP} THEN fixtures.hg ELSE excluded.hg END,
      ag=CASE WHEN ${KEEP} THEN fixtures.ag ELSE excluded.ag END,
      home_key=excluded.home_key, away_key=excluded.away_key, updated_at=excluded.updated_at`);
  const addHistory = db.prepare("INSERT OR IGNORE INTO history(id, date, comp, home, away, hg, ag, neutral, source) VALUES(?,?,?,?,?,?,?,?,'api')");

  const now = new Date().toISOString();

  // 1) football-data.org: main source (top 5 leagues, Champions League, WM/EM)
  let fdOk = false;
  const fdComps = comps.filter((c) => c.fd);
  try {
    for (const c of fdComps.filter((c) => c.kind === "club")) {
      const r = await fdGet<{ matches: FdMatch[] }>(`/competitions/${c.fd}/matches`, 6 * 3600);
      let n = 0;
      db.transaction(() => {
        for (const m of r.matches) {
          const { home, away } = m.score.fullTime;
          if (fdStatus(m.status) !== "FT" || home === null || away === null || !m.homeTeam.name || !m.awayTeam.name) continue;
          const day = localDay(0, new Date(m.utcDate));
          const h = keyFor(m.homeTeam.name, "club"), a = keyFor(m.awayTeam.name, "club");
          addHistory.run(`${day}|${h}|${a}`, day, c.short, h, a, home, away, 0);
          n++;
        }
      })();
      log(`football-data ${c.short}: ${n} Resultate dieser Saison`);
    }
    const win = await fdGet<{ matches: FdMatch[] }>(`/matches?dateFrom=${localDay(-1)}&dateTo=${localDay(7)}`, 1800);
    let n = 0;
    db.transaction(() => {
      for (const m of win.matches) {
        const comp = COMP_BY_FD.get(m.competition.code);
        if (!comp || !comps.includes(comp) || !m.homeTeam.name || !m.awayTeam.name) continue;
        const day = localDay(0, new Date(m.utcDate));
        const home_key = keyFor(m.homeTeam.name, comp.kind), away_key = keyFor(m.awayTeam.name, comp.kind);
        const status = fdStatus(m.status);
        upsert.run({
          id: FD_ID_OFFSET + m.id, kickoff: m.utcDate, day, league_id: comp.id, league_name: comp.name, league_logo: m.competition.emblem ?? null,
          round: fdRound(m), home_name: m.homeTeam.name, away_name: m.awayTeam.name, home_logo: m.homeTeam.crest ?? null, away_logo: m.awayTeam.crest ?? null,
          home_id: m.homeTeam.id, away_id: m.awayTeam.id, home_key, away_key, status, hg: m.score.fullTime.home, ag: m.score.fullTime.away,
          venue: null, neutral: comp.neutral ? 1 : 0, kind: comp.kind, updated_at: now,
        });
        if (status === "FT" && m.score.fullTime.home !== null) {
          const code = comp.kind === "nat" ? `nat:${comp.name}` : comp.short;
          addHistory.run(`${day}|${home_key}|${away_key}`, day, code, home_key, away_key, m.score.fullTime.home, m.score.fullTime.away!, comp.neutral ? 1 : 0);
        }
        n++;
      }
    })();
    // top scorers (football-data free plan): shown on the match page
    const saveScorer = db.prepare("INSERT OR REPLACE INTO scorers(comp, player, team, team_key, goals, assists, played) VALUES(?,?,?,?,?,?,?)");
    for (const c of fdComps.filter((c) => c.kind === "club")) {
      try {
        const r = await fdGet<{ scorers: any[] }>(`/competitions/${c.fd}/scorers?limit=80`, 12 * 3600);
        db.transaction(() => {
          db.prepare("DELETE FROM scorers WHERE comp = ?").run(c.short);
          for (const x of r.scorers ?? []) {
            if (!x.team?.name || !x.player?.name) continue;
            saveScorer.run(c.short, x.player.name, x.team.name, keyFor(x.team.name, "club"), x.goals ?? 0, x.assists ?? 0, x.playedMatches ?? 0);
          }
        })();
      } catch (e) {
        log(`Torschützen ${c.short}: ${(e as Error).message}`);
      }
    }
    fdOk = true;
    db.prepare("DELETE FROM fixtures WHERE id < 0").run(); // drop openfootball fallback games
    log(`football-data: ${n} Spiele von ${localDay(-1)} bis ${localDay(7)}`);
  } catch (e) {
    log(`football-data: ${(e as Error).message}`);
  }

  // 2) API-Football: only for competitions football-data does not cover (Europa League, Nations League, Qualifikationen)
  const apiCompIds = new Set(comps.filter((c) => !fdOk || !c.fd).map((c) => c.id));
  const days = fdOk ? Array.from({ length: 9 }, (_, i) => localDay(i - 1)) : [localDay(-1), localDay(0), localDay(1)];
  const apiDays = [localDay(-1), localDay(0), localDay(1)];
  const fixturesByDay = new Map<string, any[]>();
  // a blocked account (e.g. suspended) answers every call with the same error: pause API-Football for a day
  const apiBlockedUntil = getMeta("api_football_blocked_until");
  if (apiBlockedUntil && apiBlockedUntil >= localDay(0)) {
    log(`API-Football: Konto gesperrt – Abfragen pausiert bis ${apiBlockedUntil}.`);
  } else {
    for (const [i, day] of apiDays.entries()) {
      try {
        const all = await apiGet<any>("fixtures", { date: day, timezone: TZ }, i === 0 ? 6 * 3600 : 900);
        const mine = all.filter((f) => apiCompIds.has(f.league.id));
        fixturesByDay.set(day, mine);
        log(`${day}: ${mine.length} Spiele in den gewählten Wettbewerben`);
      } catch (e) {
        if (e instanceof AccessError) {
          setMeta("api_football_blocked_until", localDay(0));
          log(`API-Football: Konto gesperrt (${e.message}) – keine weiteren Abfragen bis morgen.`);
          break;
        }
        log(`${day}: ${(e as Error).message}`);
      }
    }
  }

  const apiOk = fixturesByDay.size > 0;
  setMeta("source", fdOk ? "football-data" : apiOk ? "api-football" : "openfootball");
  if (!apiOk && !fdOk) {
    // Fallback: league schedule from openfootball for the next 7 days (no CL/EL/Länderspiele, no live scores)
    const sched = scheduledFromOpenfootball(localDay(0), localDay(7));
    log(`API-Football nicht verfügbar – Ersatz-Spielplan von openfootball: ${sched.length} Ligaspiele in den nächsten 7 Tagen`);
    db.prepare("DELETE FROM fixtures WHERE id < 0").run();
    db.transaction(() => {
      for (const m of sched) {
        const comp = COMP_BY_ID.get(m.leagueId)!;
        upsert.run({
          id: fallbackId(m.key), kickoff: new Date(m.kickoff).toISOString(), day: m.date, league_id: m.leagueId, league_name: comp.name,
          league_logo: null, round: m.round.replace(/^Matchday/, "Spieltag"), home_name: m.home, away_name: m.away, home_logo: null, away_logo: null, home_id: null, away_id: null,
          home_key: m.home, away_key: m.away, status: "NS", hg: null, ag: null, venue: null, neutral: 0, kind: "club", updated_at: now,
        });
      }
    })();
    days.splice(0, days.length, ...Array.from({ length: 8 }, (_, i) => localDay(i)));
  }
  db.transaction(() => {
    for (const [day, list] of fixturesByDay) {
      for (const f of list) {
        const comp = COMP_BY_ID.get(f.league.id)!;
        const home_key = keyFor(f.teams.home.name, comp.kind);
        const away_key = keyFor(f.teams.away.name, comp.kind);
        const status = f.fixture.status.short as string;
        upsert.run({
          id: f.fixture.id, kickoff: f.fixture.date, day, league_id: f.league.id, league_name: comp.name, league_logo: f.league.logo,
          round: f.league.round, home_name: f.teams.home.name, away_name: f.teams.away.name, home_logo: f.teams.home.logo, away_logo: f.teams.away.logo,
          home_id: f.teams.home.id, away_id: f.teams.away.id, home_key, away_key, status, hg: f.goals.home, ag: f.goals.away,
          venue: [f.fixture.venue?.name, f.fixture.venue?.city].filter(Boolean).join(", "), neutral: comp.neutral ? 1 : 0, kind: comp.kind, updated_at: now,
        });
        if (FINISHED.has(status) && f.goals.home !== null) {
          const comp_code = comp.kind === "nat" ? `nat:${f.league.name}` : comp.short;
          addHistory.run(`${day}|${home_key}|${away_key}`, day, comp_code, home_key, away_key, f.goals.home, f.goals.away, comp.neutral ? 1 : 0);
        }
      }
    }
  })();

  // injuries + squad strength (needs a paid API-Football plan)
  const absences = new Map<number, Absence[]>();
  const squadRatings = new Map<number, { home?: number; away?: number }>();
  const blockedUntil = getMeta("injuries_blocked_until");
  if (apiOk && (!blockedUntil || blockedUntil < localDay(0))) {
    try {
      for (const day of apiDays.slice(1)) {
        const inj = await apiGet<any>("injuries", { date: day, timezone: TZ }, 3 * 3600);
        const fixtures = fixturesByDay.get(day) ?? [];
        for (const f of fixtures) {
          if (!NOT_STARTED.has(f.fixture.status.short)) continue;
          const season = f.league.season;
          const [hs, as] = await Promise.all([squadInfo(f.teams.home.id, season), squadInfo(f.teams.away.id, season)]);
          squadRatings.set(f.fixture.id, { home: hs.rating, away: as.rating });
          const list: Absence[] = inj
            .filter((x) => x.fixture?.id === f.fixture.id)
            .map((x) => {
              const side = x.team.id === f.teams.home.id ? "home" : "away";
              const info = (side === "home" ? hs : as).byId.get(x.player.id);
              return { side, player: x.player.name, importance: info?.importance ?? 0.2, position: info?.position, reason: x.player.reason };
            });
          absences.set(f.fixture.id, list);
        }
      }
      setMeta("injuries_available", "1");
    } catch (e) {
      if (e instanceof PlanError) {
        setMeta("injuries_available", "0");
        setMeta("injuries_blocked_until", localDay(7));
        log("Verletzte/Spielerdaten: im aktuellen API-Plan nicht enthalten – Prognosen ohne diese Infos.");
      } else log(`Verletzte/Spielerdaten: ${(e as Error).message}`);
    }
  }

  const saveAbs = db.prepare("INSERT OR REPLACE INTO absences(fixture_id, side, player, importance, position, reason) VALUES(?,?,?,?,?,?)");
  db.transaction(() => {
    for (const [fid, list] of absences) {
      db.prepare("DELETE FROM absences WHERE fixture_id = ?").run(fid);
      for (const a of list) saveAbs.run(fid, a.side, a.player, a.importance, a.position ?? null, a.reason ?? null);
    }
  })();

  canonicalizeTeams(log);
  await syncOdds(log, (d) => localDay(0, d));
  await syncAgentNotes(log);

  // predictions for all games that have not started yet
  const state = buildState(loadHistory());
  const clubP = loadParams();
  const natP = natParams();
  const open = db.prepare(`SELECT * FROM fixtures WHERE status IN ('NS','TBD') AND day IN (${days.map(() => "?").join(",")})`).all(...days) as any[];
  const savePred = db.prepare(`INSERT INTO predictions(fixture_id, created_at, tip, p_home, p_draw, p_away, conf_score, conf_level, data)
    VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(fixture_id) DO UPDATE SET created_at=excluded.created_at, tip=excluded.tip, p_home=excluded.p_home,
    p_draw=excluded.p_draw, p_away=excluded.p_away, conf_score=excluded.conf_score, conf_level=excluded.conf_level, data=excluded.data`);
  let n = 0;
  db.transaction(() => {
    for (const f of open) {
      const hasAbs = absences.has(f.id);
      const p = predict(
        state,
        {
          date: f.day, home: f.home_key, away: f.away_key, neutral: !!f.neutral,
          absences: absences.get(f.id), hasAbsenceData: hasAbs, squadRating: squadRatings.get(f.id),
          market: marketFor(f.id),
        },
        f.kind === "nat" ? natP : clubP,
      );
      savePred.run(f.id, now, p.tip, p.probs.home, p.probs.draw, p.probs.away, p.confidence.score, p.confidence.level, JSON.stringify(p));
      n++;
    }
  })();
  // "Beste Tipps": the 7 safest mixed tips for today and tomorrow. Tips of games that already started stay frozen.
  let cal: CalibrationSet | null = null;
  try {
    cal = toCalibrationSet(JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "market-calibration.json"), "utf8")));
  } catch {}
  const soon = (db.prepare(`SELECT f.id, f.league_id, f.kind, p.data FROM fixtures f JOIN predictions p ON p.fixture_id = f.id
    WHERE f.status IN ('NS','TBD') AND f.day IN (?, ?) AND f.kickoff > ?`).all(localDay(0), localDay(1), now) as { id: number; league_id: number; kind: string; data: string }[])
    .map((r) => ({ id: r.id, pred: JSON.parse(r.data), comp: r.kind === "nat" ? "nat" : COMP_BY_ID.get(r.league_id)?.short }));
  const best = bestTips(soon, cal, 7, 3);
  db.transaction(() => {
    db.prepare("UPDATE best_tips SET current = 0 WHERE fixture_id IN (SELECT id FROM fixtures WHERE status IN ('NS','TBD') AND kickoff > ?)").run(now);
    const ins = db.prepare(`INSERT INTO best_tips(fixture_id, market, p, score, measured, rank, current, updated_at) VALUES(?,?,?,?,?,?,1,?)
      ON CONFLICT(fixture_id) DO UPDATE SET market=excluded.market, p=excluded.p, score=excluded.score, measured=excluded.measured,
      rank=excluded.rank, current=1, updated_at=excluded.updated_at`);
    best.forEach((t, i) => ins.run(t.fixtureId, t.key, t.p, t.score, t.measured, i + 1, now));
  })();
  log(`Beste Tipps (Top 7): ${best.map((t) => t.key).join(", ")}`);

  setMeta("last_sync", now);
  const clubUntil = db.prepare("SELECT MAX(date) d FROM history WHERE home NOT LIKE 'nat:%'").get() as { d: string };
  setMeta("history_until", clubUntil.d);
  log(`${n} Prognosen berechnet · API-Abfragen heute: ${requestsToday()}`);
}
