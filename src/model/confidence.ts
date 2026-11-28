import type { Confidence, Probs } from "./types";

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function confidence(i: { probs: Probs; matchesHome: number; matchesAway: number; hasAbsenceData: boolean; staleDays?: number; highMin?: number }): Confidence {
  const sorted = [i.probs.home, i.probs.draw, i.probs.away].sort((a, b) => b - a);
  const pmax = sorted[0];
  const clarity = clamp((pmax - 0.4) / 0.3, 0, 1);
  const minGames = Math.min(i.matchesHome, i.matchesAway);
  const stale = i.staleDays ?? 0;
  let data = clamp(minGames / 25, 0, 1);
  if (stale > 30) data *= 0.4;
  else if (stale > 21) data *= 0.7;
  const info = i.hasAbsenceData ? 1 : 0.5;
  // never claim certainty: football is too random for that
  const score = Math.round(Math.min(95, 100 * (0.55 * clarity + 0.35 * data + 0.1 * info)));

  const reasons: string[] = [];
  if (pmax >= 0.6) reasons.push("Klarer Favorit");
  else if (pmax < 0.45) reasons.push("Ausgeglichenes Spiel – Ausgang offen");
  if (minGames < 5) reasons.push("Wenig Spieldaten zu mindestens einem Team");
  else if (minGames >= 25) reasons.push("Viele Spieldaten vorhanden");
  if (stale > 21) reasons.push(`Daten veraltet: letztes bekanntes Spiel vor ${Math.round(stale)} Tagen`);
  if (!i.hasAbsenceData) reasons.push("Keine Infos zu Verletzten/Sperren");

  let level: Confidence["level"] = score >= 65 ? "hoch" : score >= 40 ? "mittel" : "niedrig";
  if (minGames < 5) level = "niedrig";
  else if (stale > 30 && level === "hoch") level = "mittel";
  if (level === "hoch" && pmax < (i.highMin ?? 0.6)) level = "mittel";
  return { score, level, reasons };
}
