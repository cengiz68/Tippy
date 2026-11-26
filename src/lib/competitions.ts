export type Kind = "club" | "nat";

export interface Competition {
  id: number; // API-Football league id
  name: string;
  short: string;
  kind: Kind;
  /** football-data.org competition code (free plan) */
  fd?: string;
  /** neutral venue by default (tournament finals) */
  neutral?: boolean;
  enabled: boolean;
  order: number;
}

export const COMPETITIONS: Competition[] = [
  { id: 2, fd: "CL", name: "UEFA Champions League", short: "CL", kind: "club", enabled: true, order: 1 },
  { id: 3, name: "UEFA Europa League", short: "EL", kind: "club", enabled: true, order: 2 },
  { id: 848, name: "UEFA Conference League", short: "ECL", kind: "club", enabled: false, order: 3 },
  { id: 39, fd: "PL", name: "Premier League", short: "PL", kind: "club", enabled: true, order: 10 },
  { id: 140, fd: "PD", name: "LaLiga", short: "LL", kind: "club", enabled: true, order: 11 },
  { id: 78, fd: "BL1", name: "Bundesliga", short: "BL", kind: "club", enabled: true, order: 12 },
  { id: 135, fd: "SA", name: "Serie A", short: "SA", kind: "club", enabled: true, order: 13 },
  { id: 61, fd: "FL1", name: "Ligue 1", short: "L1", kind: "club", enabled: true, order: 14 },
  { id: 1, fd: "WC", name: "Weltmeisterschaft", short: "WM", kind: "nat", neutral: true, enabled: true, order: 20 },
  { id: 4, fd: "EC", name: "Europameisterschaft", short: "EM", kind: "nat", neutral: true, enabled: true, order: 21 },
  { id: 5, name: "UEFA Nations League", short: "UNL", kind: "nat", enabled: true, order: 22 },
  { id: 32, name: "WM-Qualifikation Europa", short: "WMQ", kind: "nat", enabled: true, order: 23 },
  { id: 960, name: "EM-Qualifikation", short: "EMQ", kind: "nat", enabled: true, order: 24 },
];

export const COMP_BY_FD = new Map(COMPETITIONS.filter((c) => c.fd).map((c) => [c.fd!, c]));
export const COMP_BY_ID = new Map(COMPETITIONS.map((c) => [c.id, c]));

export function enabledCompetitions(): Competition[] {
  const extra = (process.env.TIPPWERT_EXTRA_LEAGUES ?? "").split(",").map(Number).filter(Boolean);
  return COMPETITIONS.filter((c) => c.enabled || extra.includes(c.id));
}

/** openfootball league files used as history, with Elo starting values */
export const HISTORY_LEAGUES: { file: string; comp: string; prior: number }[] = [
  { file: "en.1", comp: "PL", prior: 1620 },
  { file: "es.1", comp: "LL", prior: 1600 },
  { file: "it.1", comp: "SA", prior: 1590 },
  { file: "de.1", comp: "BL", prior: 1580 },
  { file: "fr.1", comp: "L1", prior: 1540 },
  { file: "pt.1", comp: "PT", prior: 1500 },
  { file: "nl.1", comp: "NL", prior: 1500 },
  { file: "en.2", comp: "EN2", prior: 1450 },
  { file: "tr.1", comp: "TR", prior: 1450 },
  { file: "be.1", comp: "BE", prior: 1460 },
  { file: "gr.1", comp: "GR", prior: 1430 },
  { file: "at.1", comp: "AT", prior: 1440 },
  { file: "sco.1", comp: "SCO", prior: 1430 },
  { file: "uefa.cl", comp: "CL", prior: 1450 },
  { file: "uefa.el", comp: "EL", prior: 1450 },
];

export const UNKNOWN_CLUB_PRIOR = 1420;
export const NATION_PRIOR = 1500;

/** Elo K-factor by competition code */
export function kFor(comp: string): number {
  const c = comp.toLowerCase();
  if (c.startsWith("nat:")) {
    if (c.includes("friendly")) return 15;
    if (c.includes("qualification")) return 30;
    if (c.includes("nations league")) return 28;
    if (c.includes("fifa world cup") || c.includes("uefa euro") || c.includes("copa am") || c.includes("african cup")) return 40;
    return 25;
  }
  if (c === "cl" || c === "el") return 26;
  return 22;
}

export const FINISHED = new Set(["FT", "AET", "PEN"]);
export const NOT_STARTED = new Set(["NS", "TBD"]);
