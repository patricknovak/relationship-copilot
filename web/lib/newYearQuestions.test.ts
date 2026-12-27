import { describe, expect, it } from "vitest";
import sitemap from "@/app/sitemap";
import {
  NEW_YEAR_GROUPS,
  NEW_YEAR_PAGE,
  newYearIsOn,
  newYearQuestionById,
  newYearTryPeople,
} from "@/lib/newYearQuestions";
import { homeTryPeople } from "@/lib/tryQuestion";
import type { ConnectionType } from "@/lib/database.types";
import { seededFor } from "@/lib/seededQuestions.fixture";

const TYPE: Record<string, ConnectionType> = {
  partners: "romantic",
  friends: "friend",
  family: "family",
  siblings: "sibling",
};

describe("New Year questions", () => {
  it("are all real product questions for that kind of pair, none repeated", () => {
    const all: string[] = [];
    for (const g of NEW_YEAR_GROUPS) {
      const seeded = seededFor(TYPE[g.slug]);
      expect(seeded.size).toBeGreaterThan(20);
      for (const { text: q } of [...g.back, ...g.ahead]) {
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

  it("gives each question an address that keeps working once it has been sent", () => {
    // Links in people's chats: add to this list, never rename or remove one.
    expect(NEW_YEAR_GROUPS.flatMap((g) => [...g.back, ...g.ahead]).map((q) => q.id)).toEqual([
      "memory-that-makes-you-smile",
      "proud-to-be-with-me",
      "easier-than-a-year-ago",
      "something-to-celebrate",
      "dream-i-have-not-asked-about",
      "learn-together",
      "date-we-have-never-had",
      "goal-of-mine",
      "how-our-friendship-changed-you",
      "changed-your-mind",
      "learned-from-me",
      "win-big-or-small",
      "memory-to-make-this-year",
      "goal-to-check-in-on",
      "dream-to-dust-off",
      "more-of-next-year",
      "memory-to-relive",
      "proud-of-in-me",
      "how-you-have-changed",
      "family-story-to-pass-on",
      "hope-for-the-coming-year",
      "tradition-just-between-us",
      "together-more-often",
      "support-each-other-better",
    ]);
    for (const g of NEW_YEAR_GROUPS) {
      const all = [...g.back, ...g.ahead];
      all.forEach((q, i) => {
        // Letters and dashes only: the edge cache rule for the pictures relies on it.
        expect(q.id).toMatch(/^[a-z-]+$/);
        const found = newYearQuestionById(q.id);
        expect(found).toMatchObject({ question: q, position: i + 1, total: 8 });
        expect(found?.group.slug).toBe(g.slug);
        // Next goes through all eight for the same two people, then round again.
        expect(found?.next).toBe(all[(i + 1) % 8]);
      });
    }
  });

  it("finds nothing for an address that is not on the list", () => {
    for (const id of ["", "partners", "Learn-Together", "learn-together/", "<b>hi</b>", "constructor", "__proto__"]) {
      expect(newYearQuestionById(id), id).toBeNull();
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
