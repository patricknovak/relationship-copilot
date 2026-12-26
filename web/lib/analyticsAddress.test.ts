import { readdirSync, readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { GA4_MEASUREMENT_ID, PRIVATE_PATH_PREFIXES } from "./analytics";
import { analyticsAddress } from "./analyticsAddress";

const SITE = "https://relationshipcopilot.com";
const ID = "3f2b8c1e-9d47-4a6b-8e15-0c7d2f9a4b61";
const CODE = "K7WQ2MXR9TPA";

/** Every page and route in app/, as "/connections/[id]/prompts/[instanceId]". */
const ROUTES = readdirSync(path.join(__dirname, "../app"), { recursive: true })
  .map(String)
  .filter((f) => /(^|\/)(page\.tsx|route\.ts)$/.test(f))
  .map((f) => `/${path.dirname(f)}`.replace(/^\/\.$/, "/"));

describe("analyticsAddress", () => {
  it("replaces the id or code in every private route, and keeps the route's own words", () => {
    const routes = ROUTES.filter((r) =>
      PRIVATE_PATH_PREFIXES.some((p) => r === p || r.startsWith(`${p}/`)),
    );
    expect(routes).toContain("/connections/[id]/prompts/[instanceId]");
    expect(routes).toContain("/invite/[code]");
    for (const route of routes) {
      for (const value of [ID, CODE, CODE.toLowerCase(), "anything-else"]) {
        const address = analyticsAddress(SITE + route.replace(/\[\w+\]/g, value));
        expect(address, route).toBe(SITE + route.replace(/\[\w+\]/g, "[id]"));
      }
    }
  });

  it("leaves public pages as they are", () => {
    for (const p of ["/", "/pricing", "/login", "/questions/new-year", "/questions/mentors", "/for/siblings", "/library/36-questions"]) {
      expect(analyticsAddress(SITE + p)).toBe(SITE + p);
    }
    expect(analyticsAddress(`${SITE}/library/${ID}`)).toBe(`${SITE}/library/[id]`);
  });

  it("keeps only campaign tags and Google click ids from the query, and no fragment", () => {
    for (const next of [`/invite/${CODE}`, `/connections/${ID}/prompts/${ID}`, "/connections/new?type=mentor&list=mentors"]) {
      expect(analyticsAddress(`${SITE}/login?next=${encodeURIComponent(next)}`)).toBe(`${SITE}/login`);
      expect(analyticsAddress(`${SITE}/login?switch=1&next=${next}`)).toBe(`${SITE}/login`);
    }
    expect(
      analyticsAddress(`${SITE}/?utm_source=sak&next=/invite/${CODE}&utm_campaign=rc_x&gclid=a1&gbraid=b2&wbraid=c3&code=${CODE}#access_token=t`),
    ).toBe(`${SITE}/?utm_source=sak&utm_campaign=rc_x&gclid=a1&gbraid=b2&wbraid=c3`);
  });

  it("works for the page before, including none and another site", () => {
    expect(analyticsAddress("")).toBe("");
    expect(analyticsAddress("https://www.google.com/")).toBe("https://www.google.com/");
    expect(analyticsAddress(`${SITE}/invite/${CODE}?join=1`)).toBe(`${SITE}/invite/[id]`);
  });

  it("switches off the property the site reports to", () => {
    const wrangler = readFileSync(path.join(__dirname, "../wrangler.jsonc"), "utf8");
    expect(wrangler).toContain(`"GA4_MEASUREMENT_ID": "${GA4_MEASUREMENT_ID}"`);
  });
});
