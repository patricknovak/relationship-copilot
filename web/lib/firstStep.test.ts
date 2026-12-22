import { describe, expect, it } from "vitest";
import { chooseFirstStep } from "./firstStep";

const base = {
  connectionId: "c1",
  openDailyIds: [] as string[],
  firstSetId: "set",
  answeredByThem: new Set<string>(),
  todayId: "today",
};

describe("chooseFirstStep", () => {
  it("opens today's single question when nobody has answered anything", () => {
    expect(chooseFirstStep(base)).toBe("/connections/c1/prompts/today");
  });

  it("opens the question the inviter already answered, newest first", () => {
    expect(
      chooseFirstStep({
        ...base,
        openDailyIds: ["untouched", "tuesday", "monday"],
        answeredByThem: new Set(["monday", "tuesday"]),
      }),
    ).toBe("/connections/c1/prompts/tuesday");
  });

  it("prefers one waiting question to a whole waiting set", () => {
    expect(
      chooseFirstStep({
        ...base,
        openDailyIds: ["monday"],
        answeredByThem: new Set(["monday", "set"]),
      }),
    ).toBe("/connections/c1/prompts/monday");
  });

  it("opens the first set when that is what the inviter answered", () => {
    expect(
      chooseFirstStep({ ...base, answeredByThem: new Set(["set"]), todayId: null }),
    ).toBe("/connections/c1/onboarding");
  });

  it("falls back to the first set when there is no question for today", () => {
    expect(chooseFirstStep({ ...base, todayId: null })).toBe("/connections/c1/onboarding");
  });
});
