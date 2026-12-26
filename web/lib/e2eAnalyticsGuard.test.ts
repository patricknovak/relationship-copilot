import { describe, expect, it } from "vitest";
import publicSuite from "../playwright.config";
import coreSuite from "../playwright.core.config";

describe("test browsers and Google Analytics", () => {
  it("can't reach it, so CI runs are never counted as visitors", () => {
    for (const config of [publicSuite, coreSuite]) {
      const rules = (config.use?.launchOptions?.args ?? []).join(" ");
      for (const host of ["googletagmanager.com", "google-analytics.com", "analytics.google.com"]) {
        expect(rules).toContain(`MAP *.${host} ~NOTFOUND`);
      }
      // A project with its own launch options would replace the shared ones.
      for (const project of config.projects ?? []) {
        expect(project.use?.launchOptions).toBeUndefined();
      }
    }
  });
});
