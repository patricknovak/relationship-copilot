import { describe, expect, it } from "vitest";
import { exportInsights, exportSafetyEvents } from "./exportInsights";

describe("exportInsights", () => {
  it("keeps a reflection as it is", () => {
    const row = { id: "1", payload: { strengths: ["x"], reflection: "y" } };
    expect(exportInsights([row])).toEqual([row]);
  });

  it("says only that support was shown", () => {
    const out = exportInsights([{ id: "1", payload: { safety: true, categories: ["abuse"] } }]);
    expect(out).toEqual([{ id: "1", payload: { safety: true } }]);
    expect(JSON.stringify(out)).not.toContain("abuse");
  });

  it("handles no rows", () => {
    expect(exportInsights(null)).toEqual([]);
  });
});

describe("exportSafetyEvents", () => {
  it("keeps the detail for the person's own words", () => {
    const row = { id: "1", category: "self_harm", surfaced_resources: { categories: ["self_harm"], source: "answer" } };
    expect(exportSafetyEvents([row])).toEqual([row]);
  });

  it("leaves out the detail when it was about both people's answers", () => {
    for (const surfaced_resources of [{ categories: ["abuse"], source: "shared_answers" }, { categories: ["abuse"] }, null]) {
      const out = exportSafetyEvents([{ id: "1", category: "abuse", surfaced_resources }]);
      expect(out).toEqual([{ id: "1", category: "shared", surfaced_resources: null }]);
    }
  });
});
