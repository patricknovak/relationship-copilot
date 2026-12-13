import { describe, expect, it } from "vitest";
import { CHRISTMAS_ADVENT_URL, CHRISTMAS_GUIDE_URL, christmasIsOn } from "./christmas";

describe("Christmas 2026 banner", () => {
  it("is on through January 6, 2027 (Pacific) and off after", () => {
    expect(christmasIsOn(Date.parse("2026-12-14T09:00:00-08:00"))).toBe(true);
    expect(christmasIsOn(Date.parse("2027-01-06T23:59:00-08:00"))).toBe(true);
    expect(christmasIsOn(Date.parse("2027-01-07T00:00:00-08:00"))).toBe(false);
  });

  it("tags both links under the cross-brand convention", () => {
    for (const href of [CHRISTMAS_GUIDE_URL, CHRISTMAS_ADVENT_URL]) {
      const url = new URL(href);
      expect(url.origin + url.pathname).toBe("https://planetterrian.com/christmas");
      expect(url.searchParams.get("utm_source")).toBe("relcopilot");
      expect(url.searchParams.get("utm_medium")).toBe("house_ad");
      expect(url.searchParams.get("utm_campaign")).toMatch(/^pv_x_rc_christmas$/);
    }
    expect(new URL(CHRISTMAS_ADVENT_URL).hash).toBe("#advent");
  });
});
