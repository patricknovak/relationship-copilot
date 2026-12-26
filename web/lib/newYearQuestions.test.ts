import { readFileSync, readdirSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import {
  NEW_YEAR_GROUPS,
  NEW_YEAR_PAGE,
  newYearIsOn,
  newYearTryPeople,
} from "@/lib/newYearQuestions";
import { homeTryPeople } from "@/lib/tryQuestion";
import type { ConnectionType } from "@/lib/database.types";

const TYPE: Record<string, ConnectionType> = {
  partners: "romantic",
  friends: "friend",
  family: "family",
  siblings: "sibling",
};

const DIR = path.join(__dirname, "../../supabase/migrations");
const SQL = readdirSync(DIR)
  .filter((f) => f.endsWith(".sql"))
  .map((f) => readFileSync(path.join(DIR, f), "utf8"))
  .join("\n");

/** Free-text questions seeded for this kind of pair, or for any pair. */
function seededFor(type: ConnectionType): Set<string> {
  const out = new Set<string>();
  // Each seed row opens with ('daily'|'onboarding', 'type'|null, …
  const rows = SQL.split(/(?=\('(?:daily|onboarding|quiz|challenge)',)/).slice(1);
  for (const row of rows) {
    const head = /^\('(daily|onboarding)',\s*(?:'([a-z_]+)'|null)/.exec(row);
    if (!head || (head[2] && head[2] !== type)) continue;
    for (const q of row.matchAll(/"text":\s*"([^"]+)",\s*"format":\s*"free_text"/g)) out.add(q[1]);
  }
  return out;
}

describe("New Year questions", () => {
  it("are all real product questions for that kind of pair, none repeated", () => {
    const all: string[] = [];
    for (const g of NEW_YEAR_GROUPS) {
      const seeded = seededFor(TYPE[g.slug]);
      expect(seeded.size).toBeGreaterThan(20);
      for (const q of [...g.back, ...g.ahead]) {
        expect(seeded.has(q), `${g.slug}: ${q}`).toBe(true);
        all.push(q);
      }
      expect(g.back).toHaveLength(4);
      expect(g.ahead).toHaveLength(4);
    }
    expect(new Set(all).size).toBe(all.length);
    expect(NEW_YEAR_PAGE.metaDescription).toContain(`${all.length} questions`);
  });

  it("only offers real questions to try, on both pages", () => {
    for (const p of [...homeTryPeople(), ...newYearTryPeople()]) {
      expect(p.questions.length, p.slug).toBeGreaterThan(3);
      const seeded = seededFor(TYPE[p.slug]);
      for (const q of p.questions) expect(seeded.has(q), `${p.slug}: ${q}`).toBe(true);
    }
  });

  it("promises nothing the product rules out", () => {
    const words = `${NEW_YEAR_PAGE.title} ${NEW_YEAR_PAGE.metaTitle} ${NEW_YEAR_PAGE.metaDescription} ${NEW_YEAR_PAGE.intro}`;
    expect(words).not.toMatch(/therap|counsel|guarantee|heal|fix your|better relationship/i);
  });

  it("is in the sitemap, and leaves the home page in February", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.filter((u) => u.endsWith("/questions/new-year"))).toHaveLength(1);
    expect(newYearIsOn(Date.parse("2027-01-31T12:00:00-08:00"))).toBe(true);
    expect(newYearIsOn(Date.parse("2027-02-01T12:00:00-08:00"))).toBe(false);
  });
});
