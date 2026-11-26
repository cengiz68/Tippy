import { describe, it, expect } from "vitest";
import { normalizeTeam, TeamMatcher } from "@/lib/teammatch";

describe("team matching", () => {
  const m = new TeamMatcher(["FC Bayern München", "Manchester United FC", "Manchester City FC", "Borussia Dortmund", "Paris Saint-Germain FC", "Olympique de Marseille", "Inter", "Atlético Madrid"]);
  it("normalises accents and club suffixes", () => {
    expect(normalizeTeam("FC Bayern München")).toBe(normalizeTeam("Bayern Munchen"));
  });
  it("finds the right club", () => {
    expect(m.find("Bayern München")).toBe("FC Bayern München");
    expect(m.find("Bayern Munich")).toBe("FC Bayern München");
    expect(m.find("Manchester United")).toBe("Manchester United FC");
    expect(m.find("Manchester City")).toBe("Manchester City FC");
    expect(m.find("Paris Saint Germain")).toBe("Paris Saint-Germain FC");
    expect(m.find("Marseille")).toBe("Olympique de Marseille");
    expect(m.find("Inter Milan")).toBe("Inter");
    expect(m.find("Atletico Madrid")).toBe("Atlético Madrid");
  });
  it("returns null for unknown clubs", () => {
    expect(m.find("Kairat Almaty")).toBeNull();
    expect(m.find("Real Madrid")).toBeNull();
  });
});

describe("tricky names", () => {
  const m = new TeamMatcher(["Paris Saint-Germain FC", "Paris FC", "FC Köln", "1. FC Köln", "Germany", "United States", "Turkey"]);
  it("keeps Paris FC and PSG apart", () => {
    expect(m.find("Paris FC")).toBe("Paris FC");
    expect(m.find("Paris Saint Germain")).toBe("Paris Saint-Germain FC");
    expect(m.find("PSG")).toBe("Paris Saint-Germain FC");
  });
  it("handles national team aliases", () => {
    expect(m.find("USA")).toBe("United States");
    expect(m.find("Türkiye")).toBe("Turkey");
  });
});
