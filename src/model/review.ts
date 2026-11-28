import type { Prediction } from "./types";

export type MissKind = "richtig" | "remis-verpasst" | "favorit-verloren" | "knapp";

export interface Review {
  correct: boolean;
  pickCorrect: boolean;
  kind: MissKind;
  overUnderCorrect: boolean;
  reasons: string[];
}

const pct = (x: number) => `${Math.round(x * 100)}\u00a0%`;

/** explains, after the final whistle, why a tip was right or wrong */
export function explainMiss(p: Prediction, hg: number, ag: number, names: { home: string; away: string }): Review {
  const o = hg > ag ? "1" : hg === ag ? "X" : "2";
  const pOf = { "1": p.probs.home, X: p.probs.draw, "2": p.probs.away };
  const correct = o === p.tip;
  const pick = p.pick?.label ?? p.tip;
  const pickCorrect = pick.includes(o);
  const total = hg + ag;
  const overUnderCorrect = (p.goals?.over25 ?? p.over25) >= 0.5 === total > 2;
  const winner = o === "1" ? names.home : names.away;
  const reasons: string[] = [];
  let kind: MissKind = "richtig";

  if (correct) {
    reasons.push(o === "X" ? `Unentschieden wie erwartet (${pct(pOf.X)}).` : `${winner} gewann wie erwartet (${pct(pOf[o])}).`);
  } else if (o === "X") {
    kind = "remis-verpasst";
    reasons.push(`Unentschieden – dafür gab das Modell nur ${pct(pOf.X)}. Etwa jedes 4. Spiel endet unentschieden, das ist der häufigste Fehler.`);
  } else if (pOf[o] < 0.3) {
    kind = "favorit-verloren";
    reasons.push(`Überraschung: ${winner} gewann mit nur ${pct(pOf[o])} Chance. So etwas passiert etwa in jedem ${Math.max(2, Math.round(1 / pOf[o]))}. Spiel.`);
  } else {
    kind = "knapp";
    reasons.push(`Knappes Spiel: ${pct(pOf[o])} für ${winner} gegen ${pct(pOf[p.tip])} für den Tipp – fast ein Münzwurf.`);
  }

  if (!correct && pickCorrect && pick.length === 2) reasons.push(`Die Empfehlung „Doppelte Chance ${pick}“ war richtig.`);

  const exp = p.goals?.expected ?? p.lambdas.home + p.lambdas.away;
  if (total >= exp + 2) reasons.push(`Viel mehr Tore als erwartet: ${total} statt etwa ${exp.toFixed(1)}.`);
  else if (total <= exp - 2) reasons.push(`Viel weniger Tore als erwartet: ${total} statt etwa ${exp.toFixed(1)}.`);
  reasons.push(`Über/Unter 2.5 Tore: ${overUnderCorrect ? "richtig" : "falsch"} getippt.`);

  for (const [t, n] of [[p.teams.home, names.home], [p.teams.away, names.away]] as const) {
    if (t.matches < 15) reasons.push(`Wenig Spieldaten zu ${n} (${t.matches} Spiele) – die Prognose war unsicher.`);
  }
  if (!correct && p.confidence.level === "niedrig") reasons.push("Die Sicherheit war schon vorher „niedrig“.");
  if (!p.confidence.reasons.every((r) => !r.includes("Verletzten"))) {
    if (!correct) reasons.push("Ausfälle (Verletzte/Sperren) kannte das Modell nicht.");
  }
  return { correct, pickCorrect, kind, overUnderCorrect, reasons };
}
