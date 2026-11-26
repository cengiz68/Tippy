export interface MatchRecord {
  date: string; // YYYY-MM-DD
  home: string; // canonical team key
  away: string;
  hg: number;
  ag: number;
  neutral?: boolean;
  comp: string;
}

export interface Probs {
  home: number;
  draw: number;
  away: number;
}

export interface Absence {
  side: "home" | "away";
  player: string;
  /** 0..1 – how important the player is for the team (minutes share, goals, rating) */
  importance: number;
  /** G, D, M or F */
  position?: string;
  reason?: string;
}

export interface FixtureInput {
  date: string;
  home: string;
  away: string;
  neutral?: boolean;
  absences?: Absence[];
  /** true when absence data was available for this fixture (even if nobody is missing) */
  hasAbsenceData?: boolean;
  /** average recent player rating of the likely starting XI (API-Football rating scale ~6–8) */
  squadRating?: { home?: number; away?: number };
}

export interface Factor {
  key: string;
  label: string;
  detail: string;
  /** change of the home-win probability in percentage points caused by this factor */
  deltaHome: number;
  /** change of the away-win probability in percentage points caused by this factor */
  deltaAway: number;
}

export type ConfidenceLevel = "hoch" | "mittel" | "niedrig";

export interface Confidence {
  score: number;
  level: ConfidenceLevel;
  reasons: string[];
}

export interface Prediction {
  probs: Probs;
  lambdas: { home: number; away: number };
  over25: number;
  btts: number;
  topScores: { h: number; a: number; p: number }[];
  tip: "1" | "X" | "2";
  doubleChance: { tip: "1X" | "X2" | "12"; p: number };
  factors: Factor[];
  confidence: Confidence;
  teams: { home: TeamSnapshot; away: TeamSnapshot };
  h2h: MatchRecord[];
}

export interface FormEntry {
  date: string;
  opp: string;
  gf: number;
  ga: number;
  home: boolean;
  result: "S" | "U" | "N";
}

export interface TeamSnapshot {
  key: string;
  elo: number;
  attack: number;
  defense: number;
  matches: number;
  /** date of the latest known game */
  lastDate: string | null;
  form: FormEntry[];
  formResidual: number;
}
