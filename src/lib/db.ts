import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const DB_PATH = process.env.TIPPWERT_DB ?? path.join(process.cwd(), "data", "tippwert.db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS history (
      id TEXT PRIMARY KEY, date TEXT NOT NULL, comp TEXT NOT NULL, home TEXT NOT NULL, away TEXT NOT NULL,
      hg INTEGER NOT NULL, ag INTEGER NOT NULL, neutral INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS history_date ON history(date);
    CREATE TABLE IF NOT EXISTS team_league (team TEXT PRIMARY KEY, league TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS fixtures (
      id INTEGER PRIMARY KEY, kickoff TEXT NOT NULL, day TEXT NOT NULL, league_id INTEGER NOT NULL, league_name TEXT,
      league_logo TEXT, round TEXT, home_name TEXT, away_name TEXT, home_logo TEXT, away_logo TEXT, home_id INTEGER, away_id INTEGER,
      home_key TEXT, away_key TEXT, status TEXT, hg INTEGER, ag INTEGER, venue TEXT, neutral INTEGER DEFAULT 0, kind TEXT, updated_at TEXT
    );
    CREATE INDEX IF NOT EXISTS fixtures_day ON fixtures(day);
    CREATE TABLE IF NOT EXISTS predictions (
      fixture_id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, tip TEXT, p_home REAL, p_draw REAL, p_away REAL,
      conf_score INTEGER, conf_level TEXT, data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS absences (
      fixture_id INTEGER NOT NULL, side TEXT NOT NULL, player TEXT NOT NULL, importance REAL, position TEXT, reason TEXT,
      PRIMARY KEY (fixture_id, side, player)
    );
    CREATE TABLE IF NOT EXISTS api_cache (url TEXT PRIMARY KEY, fetched_at INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS api_log (day TEXT PRIMARY KEY, count INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS scorers (
      comp TEXT NOT NULL, player TEXT NOT NULL, team TEXT NOT NULL, team_key TEXT NOT NULL,
      goals INTEGER, assists INTEGER, played INTEGER, PRIMARY KEY (comp, player)
    );
    CREATE TABLE IF NOT EXISTS best_tips (
      fixture_id INTEGER PRIMARY KEY, market TEXT NOT NULL, p REAL NOT NULL, score REAL NOT NULL, measured REAL,
      rank INTEGER, current INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS odds (
      fixture_id INTEGER PRIMARY KEY, h REAL, d REAL, a REAL, over25 REAL, under25 REAL,
      p_home REAL, p_draw REAL, p_away REAL, p_over25 REAL, books INTEGER, fetched_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS agent_notes (
      fixture_id INTEGER PRIMARY KEY, verdict TEXT NOT NULL, source TEXT NOT NULL, market TEXT, tip TEXT, reason TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
  `);
  return db;
}

export function getMeta(key: string): string | null {
  const r = getDb().prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value: string } | undefined;
  return r?.value ?? null;
}

export function setMeta(key: string, value: string) {
  getDb().prepare("INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
}
