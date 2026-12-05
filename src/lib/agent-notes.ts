import { getDb } from "./db";
import { TeamMatcher, tokens } from "./teammatch";

/**
 * Warnings from the Claude check agents ("Spieltag-Check", "Aufstellungs-Check").
 * The agents write a Markdown table into a GitHub issue (the "Agent-Protokoll");
 * the sync reads it and attaches the latest rating to each upcoming game.
 * Stage 1: only shown on the page, the "Beste 5" are not changed.
 */

export type Verdict = "ok" | "warn" | "no" | "unknown";

export interface AgentNote {
  source: string; // "Spieltag-Check" | "Aufstellungs-Check"
  createdAt: string; // ISO time of the comment
  verdict: Verdict;
  home: string;
  away: string;
  market: string | null; // e.g. "1X", "O15"
  tip: string; // tip as the agent wrote it
  reason: string | null;
}

const VERDICT: [string, Verdict][] = [
  ["✅", "ok"],
  ["⚠", "warn"],
  ["❌", "no"],
  ["❔", "unknown"],
  ["❓", "unknown"],
];

function verdictOf(cell: string): Verdict | null {
  for (const [sym, v] of VERDICT) if (cell.includes(sym)) return v;
  return null;
}

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim());

/** Reads all rating rows out of one agent comment. Other comments (e.g. weekly reviews) give []. */
export function parseAgentComment(body: string, createdAt: string): AgentNote[] {
  const head = body.match(/^#{1,4}\s*(Spieltag-Check|Aufstellungs-Check)\b/m);
  if (!head) return [];
  const source = head[1];
  const out: AgentNote[] = [];
  let cols: string[] | null = null;
  for (const raw of body.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("|")) {
      cols = null;
      continue;
    }
    const c = cells(line);
    if (c.every((x) => /^:?-{2,}:?$/.test(x) || x === "")) continue; // separator row
    if (!cols) {
      cols = c.map((x) => x.toLowerCase());
      continue;
    }
    const at = (name: RegExp, fallback: number) => {
      const i = cols!.findIndex((x) => name.test(x));
      return c[i >= 0 ? i : fallback] ?? "";
    };
    const verdict = verdictOf(c.find((x) => verdictOf(x)) ?? "");
    const game = at(/spiel/, 2);
    const parts = game.split(/\s+[–—-]\s+/);
    if (!verdict || parts.length !== 2) continue;
    const tip = at(/tipp/, 3);
    const market = tip.match(/\(([0-9XUOBTS.]+)\)/i)?.[1]?.toUpperCase() ?? null;
    const reason = (cols.some((x) => /grund/.test(x)) ? at(/grund/, 5) : "") || null;
    out.push({ source, createdAt, verdict, home: parts[0].trim(), away: parts[1].trim(), market, tip: tip.replace(/\s*\([^)]*\)\s*$/, ""), reason });
  }
  return out;
}

type Fixture = { id: number; kickoff: string; home_name: string; away_name: string };

/** Latest note per game. A note only counts if it was written before kickoff. */
export function matchNotes(notes: AgentNote[], fixtures: Fixture[]): Map<number, AgentNote> {
  const homes = new TeamMatcher(fixtures.map((f) => f.home_name));
  const aways = new TeamMatcher(fixtures.map((f) => f.away_name));
  const out = new Map<number, AgentNote>();
  for (const n of [...notes].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const t = Date.parse(n.createdAt);
    const open = fixtures.filter((x) => t < Date.parse(x.kickoff) && Date.parse(x.kickoff) - t < 8 * 86400000);
    const h = homes.find(n.home), a = aways.find(n.away);
    let f = h && a ? open.find((x) => x.home_name === h && x.away_name === a) : undefined;
    if (!f) {
      // agents write German names ("Slavia Prag"): accept the one game where both sides share a word
      const share = (x: string, y: string) => { const ty = new Set(tokens(y)); return tokens(x).some((w) => ty.has(w)); };
      const cand = open.filter((x) => (h ? x.home_name === h : share(n.home, x.home_name)) && (a ? x.away_name === a : share(n.away, x.away_name)));
      if (cand.length === 1) f = cand[0];
    }
    if (f) out.set(f.id, n);
  }
  return out;
}

/** Fetches the agent log from GitHub and stores the latest rating per game. Never throws. */
export async function syncAgentNotes(log: (s: string) => void) {
  const repo = process.env.AGENT_LOG_REPO ?? process.env.GITHUB_REPOSITORY ?? "cengiz68/Tippy";
  const issue = process.env.AGENT_LOG_ISSUE ?? "1";
  if (issue === "0") return;
  const headers: Record<string, string> = { Accept: "application/vnd.github+json", "User-Agent": "tippwert" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const db = getDb();
  try {
    const notes: AgentNote[] = [];
    for (let page = 1; page <= 10; page++) {
      const res = await fetch(`https://api.github.com/repos/${repo}/issues/${issue}/comments?per_page=100&page=${page}`, { headers });
      if (!res.ok) {
        log(`Agent-Protokoll: HTTP ${res.status}`);
        return;
      }
      const list = (await res.json()) as { body?: string; created_at: string }[];
      for (const c of list) notes.push(...parseAgentComment(c.body ?? "", c.created_at));
      if (list.length < 100) break;
    }
    const fixtures = db
      .prepare("SELECT id, kickoff, home_name, away_name FROM fixtures WHERE kickoff > ?")
      .all(new Date(Date.now() - 3 * 86400000).toISOString()) as Fixture[];
    const matched = matchNotes(notes, fixtures);
    const save = db.prepare(`INSERT OR REPLACE INTO agent_notes(fixture_id, verdict, source, market, tip, reason, created_at) VALUES(?,?,?,?,?,?,?)`);
    db.transaction(() => {
      for (const [id, n] of matched) save.run(id, n.verdict, n.source, n.market, n.tip, n.reason, n.createdAt);
    })();
    log(`Agent-Protokoll: ${notes.length} Bewertungen gelesen, ${matched.size} Spielen zugeordnet`);
  } catch (e) {
    log(`Agent-Protokoll: ${(e as Error).message}`);
  }
}

export type StoredNote = { verdict: Verdict; source: string; market: string | null; tip: string; reason: string | null; created_at: string };

export function agentNoteFor(fixtureId: number): StoredNote | undefined {
  return getDb().prepare("SELECT * FROM agent_notes WHERE fixture_id = ?").get(fixtureId) as StoredNote | undefined;
}
