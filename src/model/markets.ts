import type { Prediction } from "./types";

export type MarketKey = "1" | "X" | "2" | "1X" | "X2" | "12" | "O15" | "O25" | "U25" | "U35" | "BTTS" | "NOBTTS";
export type Family = "ergebnis" | "doppelt" | "tore" | "beide";

export const MARKETS: { key: MarketKey; family: Family }[] = [
  { key: "1", family: "ergebnis" }, { key: "X", family: "ergebnis" }, { key: "2", family: "ergebnis" },
  { key: "1X", family: "doppelt" }, { key: "X2", family: "doppelt" }, { key: "12", family: "doppelt" },
  { key: "O15", family: "tore" }, { key: "O25", family: "tore" }, { key: "U25", family: "tore" }, { key: "U35", family: "tore" },
  { key: "BTTS", family: "beide" }, { key: "NOBTTS", family: "beide" },
];
export const FAMILY_OF = Object.fromEntries(MARKETS.map((m) => [m.key, m.family])) as Record<MarketKey, Family>;
export const FAMILY_LABEL: Record<Family, string> = { ergebnis: "Sieg/Remis", doppelt: "Doppelte Chance", tore: "Anzahl Tore", beide: "Beide treffen" };

export function marketsFor(p: Prediction): { key: MarketKey; p: number }[] {
  const { home, draw, away } = p.probs;
  const g = p.goals;
  const over15 = g?.over15 ?? NaN, over25 = g?.over25 ?? p.over25, over35 = g?.over35 ?? NaN;
  const list: { key: MarketKey; p: number }[] = [
    { key: "1", p: home }, { key: "X", p: draw }, { key: "2", p: away },
    { key: "1X", p: home + draw }, { key: "X2", p: draw + away }, { key: "12", p: home + away },
    { key: "O15", p: over15 }, { key: "O25", p: over25 }, { key: "U25", p: 1 - over25 }, { key: "U35", p: 1 - over35 },
    { key: "BTTS", p: p.btts }, { key: "NOBTTS", p: 1 - p.btts },
  ];
  return list.filter((m) => Number.isFinite(m.p));
}

export function hits(key: MarketKey, hg: number, ag: number): boolean {
  const t = hg + ag;
  switch (key) {
    case "1": return hg > ag;
    case "X": return hg === ag;
    case "2": return hg < ag;
    case "1X": return hg >= ag;
    case "X2": return hg <= ag;
    case "12": return hg !== ag;
    case "O15": return t >= 2;
    case "O25": return t >= 3;
    case "U25": return t <= 2;
    case "U35": return t <= 3;
    case "BTTS": return hg > 0 && ag > 0;
    case "NOBTTS": return hg === 0 || ag === 0;
  }
}

export function marketLabel(key: MarketKey, home: string, away: string): string {
  switch (key) {
    case "1": return `Sieg ${home}`;
    case "X": return "Unentschieden";
    case "2": return `Sieg ${away}`;
    case "1X": return `${home} verliert nicht (1X)`;
    case "X2": return `${away} verliert nicht (X2)`;
    case "12": return "Kein Unentschieden (12)";
    case "O15": return "Über 1.5 Tore (mind. 2 Tore)";
    case "O25": return "Über 2.5 Tore (mind. 3 Tore)";
    case "U25": return "Unter 2.5 Tore (max. 2 Tore)";
    case "U35": return "Unter 3.5 Tore (max. 3 Tore)";
    case "BTTS": return "Beide Teams treffen";
    case "NOBTTS": return "Nicht beide Teams treffen";
  }
}

/** how often a market really came true at a given model probability (measured weekly on unseen games) */
export type MarketCalibration = Partial<Record<MarketKey, { lo: number; n: number; hit: number }[]>>;

/** overall calibration plus one per competition (PL, LL, …, "nat") */
export interface CalibrationSet {
  all: MarketCalibration;
  byComp: Record<string, MarketCalibration>;
}

/** accepts the old file format (a plain MarketCalibration) as well */
export function toCalibrationSet(raw: unknown): CalibrationSet | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as any;
  if (r.all && r.byComp) return r as CalibrationSet;
  return { all: r as MarketCalibration, byComp: {} };
}

export const BUCKET = 0.05;

function pooled(key: MarketKey, p: number, cal: MarketCalibration | undefined, minN: number): { n: number; hit: number } | null {
  const list = cal?.[key];
  if (!list?.length) return null;
  const near = [...list].sort((a, b) => Math.abs(a.lo + BUCKET / 2 - p) - Math.abs(b.lo + BUCKET / 2 - p));
  let n = 0, hit = 0;
  for (const b of near) {
    if (Math.abs(b.lo + BUCKET / 2 - p) > 0.15) break;
    n += b.n;
    hit += b.hit;
    if (n >= minN) break;
  }
  return n >= minN ? { n, hit } : null;
}

/** measured hit rate for this market and probability – from the same competition if there is enough data, else overall */
export function calibratedFor(key: MarketKey, p: number, set: CalibrationSet | null, comp?: string, minN = 30): { p: number; measured: number | null } {
  if (!set) return { p, measured: null };
  const m = (comp && pooled(key, p, set.byComp[comp], minN)) || pooled(key, p, set.all, minN);
  if (!m) return { p, measured: null };
  const rate = m.hit / m.n;
  const w = m.n / (m.n + 40);
  return { p: w * rate + (1 - w) * p, measured: rate };
}

export function calibrated(key: MarketKey, p: number, cal: MarketCalibration | null, minN = 30): { p: number; measured: number | null } {
  const list = cal?.[key];
  if (!list?.length) return { p, measured: null };
  // take the nearest probability ranges until there are enough games (thin ranges at the extremes get pooled)
  const near = [...list].sort((a, b) => Math.abs(a.lo + BUCKET / 2 - p) - Math.abs(b.lo + BUCKET / 2 - p));
  let n = 0, hit = 0;
  for (const b of near) {
    if (Math.abs(b.lo + BUCKET / 2 - p) > 0.15) break;
    n += b.n;
    hit += b.hit;
    if (n >= minN) break;
  }
  if (n < minN) return { p, measured: null };
  const rate = hit / n;
  // blend measured rate with the model, the more games the more weight
  const w = n / (n + 40);
  return { p: w * rate + (1 - w) * p, measured: rate };
}

export function buildCalibrationSet(rows: { markets: { key: MarketKey; p: number }[]; hg: number; ag: number; comp: string }[]): CalibrationSet {
  const byComp: Record<string, MarketCalibration> = {};
  for (const c of new Set(rows.map((r) => r.comp))) byComp[c] = buildCalibration(rows.filter((r) => r.comp === c));
  return { all: buildCalibration(rows), byComp };
}

export function buildCalibration(rows: { markets: { key: MarketKey; p: number }[]; hg: number; ag: number }[]): MarketCalibration {
  const cal: MarketCalibration = {};
  for (const r of rows) {
    for (const m of r.markets) {
      const lo = Math.floor(m.p / BUCKET) * BUCKET;
      if (lo < 0.5) continue;
      const list = (cal[m.key] ??= []);
      let b = list.find((x) => Math.abs(x.lo - lo) < 1e-9);
      if (!b) list.push((b = { lo: Math.round(lo * 100) / 100, n: 0, hit: 0 }));
      b.n++;
      if (hits(m.key, r.hg, r.ag)) b.hit++;
    }
  }
  for (const k of Object.keys(cal) as MarketKey[]) cal[k]!.sort((a, b) => a.lo - b.lo);
  return cal;
}

export interface TipCandidate {
  fixtureId: number;
  key: MarketKey;
  p: number;
  score: number;
  measured: number | null;
}

/** the safest tips: at most one per match and at most `perFamily` of each kind so the list stays mixed */
export function bestTips(
  fixtures: { id: number; pred: Prediction; comp?: string }[],
  cal: CalibrationSet | MarketCalibration | null,
  n = 5,
  perFamily = 2,
  /** goal tips only on the 2.5 line: "over 1.5" and "under 3.5" are not offered as best tips */
  exclude: MarketKey[] = ["O15", "U35"],
): TipCandidate[] {
  const all: TipCandidate[] = [];
  for (const f of fixtures) {
    if (f.pred.teams.home.matches < 10 || f.pred.teams.away.matches < 10) continue;
    for (const m of marketsFor(f.pred)) {
      if (exclude.includes(m.key)) continue;
      const c = calibratedFor(m.key, m.p, toCalibrationSet(cal), f.comp);
      all.push({ fixtureId: f.id, key: m.key, p: m.p, score: c.p, measured: c.measured });
    }
  }
  all.sort((a, b) => b.score - a.score);
  const usedFix = new Set<number>();
  const famCount = new Map<Family, number>();
  const out: TipCandidate[] = [];
  for (const c of all) {
    if (out.length >= n) break;
    const fam = FAMILY_OF[c.key];
    if (usedFix.has(c.fixtureId) || (famCount.get(fam) ?? 0) >= perFamily) continue;
    out.push(c);
    usedFix.add(c.fixtureId);
    famCount.set(fam, (famCount.get(fam) ?? 0) + 1);
  }
  return out;
}

/** how often "all k best tips of a day" were completely right */
export function measureCombos(
  days: { id: number; pred: Prediction; comp?: string; hg: number; ag: number }[][],
  cal: CalibrationSet | null,
  sizes = [2, 3, 5],
): Record<number, { n: number; hit: number; expected: number }> {
  const out: Record<number, { n: number; hit: number; expected: number }> = {};
  for (const k of sizes) {
    let n = 0, hit = 0, exp = 0;
    for (const day of days) {
      const tips = bestTips(day, cal, k, 2);
      if (tips.length < k) continue;
      n++;
      const byId = new Map(day.map((g) => [g.id, g]));
      if (tips.every((t) => hits(t.key, byId.get(t.fixtureId)!.hg, byId.get(t.fixtureId)!.ag))) hit++;
      exp += tips.reduce((a, t) => a * t.score, 1);
    }
    out[k] = { n, hit, expected: n ? exp / n : 0 };
  }
  return out;
}
