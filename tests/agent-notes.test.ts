import { describe, it, expect } from "vitest";
import { matchNotes, parseAgentComment } from "@/lib/agent-notes";

const spieltag = `### Spieltag-Check Sa 05.12.2026

| Symbol | Anstoß | Spiel | Tipp | Modell | Grund |
|---|---|---|---|---|---|
| ✅ | Sa 05.12. 15:30 | Freiburg – Hoffenheim | über 1,5 Tore (O15) | 90 % | Hoffenheim ohne Kabak und Rots |
| ⚠️ | Di 08.12. 21:00 | Bayern – Slavia Prag | Heimsieg (1) | 80 % | Kane, Musiala und Neuer fehlen |
| ❌ | So 06.12. 18:30 | Monza - Como | Auswärtssieg (2) | 71 % | Kean fehlt |
`;

describe("agent log parsing", () => {
  it("reads every rating row", () => {
    const n = parseAgentComment(spieltag, "2026-12-05T10:00:00Z");
    expect(n).toHaveLength(3);
    expect(n[0]).toMatchObject({ source: "Spieltag-Check", verdict: "ok", home: "Freiburg", away: "Hoffenheim", market: "O15", tip: "über 1,5 Tore", reason: "Hoffenheim ohne Kabak und Rots" });
    expect(n[1]).toMatchObject({ verdict: "warn", home: "Bayern", away: "Slavia Prag", market: "1" });
    expect(n[2]).toMatchObject({ verdict: "no", home: "Monza", away: "Como", market: "2" });
  });

  it("works without a reason column (first test entry)", () => {
    const n = parseAgentComment(
      "### Spieltag-Check Sa 05.12.2026 (Testlauf)\n\n| | Anstoß | Spiel | Tipp | Modell |\n|---|---|---|---|---|\n| ✅ | So 06.12. 20:45 | AC Milan – Parma | Milan gewinnt oder Remis (1X) | 92 % |\n\nGründe: …",
      "2026-12-05T10:00:00Z",
    );
    expect(n).toEqual([expect.objectContaining({ verdict: "ok", home: "AC Milan", away: "Parma", market: "1X", reason: null })]);
  });

  it("ignores weekly reviews and other comments", () => {
    expect(parseAgentComment("### Wochen-Rückblick 07.12.2026\n\n| Symbol | Spiel |\n|---|---|\n| ✅ | A – B |", "2026-12-07T10:00:00Z")).toEqual([]);
    expect(parseAgentComment("Danke!", "2026-12-07T10:00:00Z")).toEqual([]);
  });
});

describe("matching ratings to games", () => {
  const fixtures = [
    { id: 1, kickoff: "2026-12-05T14:30:00Z", home_name: "SC Freiburg", away_name: "TSG 1899 Hoffenheim" },
    { id: 2, kickoff: "2026-12-08T20:00:00Z", home_name: "FC Bayern München", away_name: "SK Slavia Praha" },
  ];

  it("finds the game with the full club names", () => {
    const m = matchNotes(parseAgentComment(spieltag, "2026-12-05T10:00:00Z"), fixtures);
    expect(m.get(1)?.verdict).toBe("ok");
    expect(m.get(2)?.verdict).toBe("warn"); // "Slavia Prag" ↔ "SK Slavia Praha"
  });

  it("the latest rating before kickoff wins", () => {
    const early = parseAgentComment(spieltag, "2026-12-05T10:00:00Z");
    const late = parseAgentComment(spieltag.replace("| ✅ |", "| ❌ |").replace("Spieltag-Check", "Aufstellungs-Check"), "2026-12-05T13:45:00Z");
    expect(matchNotes([...late, ...early], fixtures).get(1)).toMatchObject({ verdict: "no", source: "Aufstellungs-Check" });
  });

  it("ignores ratings written after kickoff", () => {
    const after = parseAgentComment(spieltag, "2026-12-05T16:00:00Z");
    expect(matchNotes(after, fixtures).has(1)).toBe(false);
  });
});
