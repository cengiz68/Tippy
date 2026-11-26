import { describe, it, expect } from "vitest";
import { fdRound, fdStatus } from "@/lib/football-data";

describe("football-data mapping", () => {
  it("maps statuses", () => {
    expect(fdStatus("TIMED")).toBe("NS");
    expect(fdStatus("SCHEDULED")).toBe("NS");
    expect(fdStatus("FINISHED")).toBe("FT");
    expect(fdStatus("IN_PLAY")).toBe("LIVE");
    expect(fdStatus("POSTPONED")).toBe("PST");
  });
  it("builds German round labels", () => {
    expect(fdRound({ matchday: 12, stage: "REGULAR_SEASON" })).toBe("Spieltag 12");
    expect(fdRound({ matchday: 5, stage: "LEAGUE_STAGE" })).toBe("Ligaphase · Spieltag 5");
    expect(fdRound({ matchday: null, stage: "QUARTER_FINALS" })).toBe("Viertelfinal");
  });
});
