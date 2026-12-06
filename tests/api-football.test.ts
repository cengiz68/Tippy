import { describe, it, expect } from "vitest";
import { AccessError, apiError, PlanError } from "@/lib/api-football";

describe("API-Football errors", () => {
  it("no error for a normal answer", () => {
    expect(apiError("fixtures", { errors: [], response: [] })).toBeNull();
    expect(apiError("fixtures", { response: [] })).toBeNull();
  });
  it("recognises a suspended account", () => {
    const e = apiError("fixtures", { errors: { access: "Your account is suspended, check on https://dashboard.api-football.com." } });
    expect(e).toBeInstanceOf(AccessError);
    expect(e?.message).toContain("suspended");
  });
  it("recognises a missing plan", () => {
    expect(apiError("injuries", { errors: { plan: "Free plans do not have access" } })).toBeInstanceOf(PlanError);
  });
  it("other errors stay normal errors", () => {
    const e = apiError("fixtures", { errors: { rateLimit: "Too many requests" } });
    expect(e).not.toBeInstanceOf(AccessError);
    expect(e?.message).toContain("rateLimit");
  });
});
