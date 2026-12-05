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

import { shortName } from "@/components/ui";
describe("shortName", () => {
  it("drops club suffixes", () => {
    expect(shortName("Manchester United FC")).toBe("Manchester United");
    expect(shortName("1. FC Köln")).toBe("Köln");
    expect(shortName("FC Bayern München")).toBe("Bayern München");
    expect(shortName("Hamburger SV")).toBe("Hamburger SV");
    expect(shortName("1. FSV Mainz 05")).toBe("Mainz");
    expect(shortName("AS Roma")).toBe("Roma");
    expect(shortName("Germany")).toBe("Germany");
  });
});

describe("odds-api spellings", () => {
  const m = new TeamMatcher(["FC Internazionale Milano", "AC Milan", "Club Atlético de Madrid", "Real Madrid CF", "TSG 1899 Hoffenheim", "Borussia Mönchengladbach", "Wolverhampton Wanderers FC", "Tottenham Hotspur FC", "Brighton & Hove Albion FC", "Newcastle United FC", "West Ham United FC", "Manchester United FC"]);
  it("maps common bookmaker names", () => {
    expect(m.find("Inter Milan")).toBe("FC Internazionale Milano");
    expect(m.find("AC Milan")).toBe("AC Milan");
    expect(m.find("Atletico Madrid")).toBe("Club Atlético de Madrid");
    expect(m.find("Real Madrid")).toBe("Real Madrid CF");
    expect(m.find("TSG Hoffenheim")).toBe("TSG 1899 Hoffenheim");
    expect(m.find("Borussia Monchengladbach")).toBe("Borussia Mönchengladbach");
    expect(m.find("Wolverhampton Wanderers")).toBe("Wolverhampton Wanderers FC");
    expect(m.find("Tottenham Hotspur")).toBe("Tottenham Hotspur FC");
    expect(m.find("Brighton and Hove Albion")).toBe("Brighton & Hove Albion FC");
    expect(m.find("Newcastle United")).toBe("Newcastle United FC");
    expect(m.find("Manchester United")).toBe("Manchester United FC");
  });
});
