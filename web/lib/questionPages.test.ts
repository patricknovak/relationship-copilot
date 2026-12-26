import { describe, expect, it } from "vitest";
import { forPageBySlug } from "./forPages";
import { seededFor } from "./seededQuestions.fixture";
import {
  QUESTION_PAGES,
  QUESTIONS_BLOCK_COPY,
  QUESTIONS_CTA_HREF,
  QUESTIONS_CTA_LABEL,
  QUESTIONS_HUB,
  QUESTIONS_SHARED_FAQS,
  QUESTIONS_SIGN_IN_HINT,
  questionPageBySlug,
} from "./questionPages";

describe("questionPages", () => {
  it("exposes all 7 relationship types with verbatim seeded questions", () => {
    expect(QUESTION_PAGES.map((p) => p.slug)).toEqual([
      "partners",
      "friends",
      "family",
      "coworkers",
      "siblings",
      "mentors",
      "parents-and-teens",
    ]);
    for (const page of QUESTION_PAGES) {
      expect(page.questions.length).toBeGreaterThanOrEqual(8);
      // Longer than 15 only when grouped by situation.
      expect(page.questions.length).toBeLessThanOrEqual(page.sections ? 40 : 15);
      for (const q of page.questions) {
        expect(q.text.length).toBeGreaterThan(8);
        expect(q.source.file).toMatch(/supabase\/migrations\//);
      }
    }
  });

  it("groups friends, siblings and mentors by situation, from the real packs only", () => {
    const grouped = QUESTION_PAGES.filter((p) => p.sections);
    expect(grouped.map((p) => p.slug)).toEqual(["friends", "siblings", "mentors"]);
    for (const page of grouped) {
      const seeded = seededFor(forPageBySlug(page.forSlug)!.type);
      const texts = page.questions.map((q) => q.text);
      for (const t of texts) expect(seeded.has(t), `${page.slug}: ${t}`).toBe(true);
      expect(new Set(texts).size).toBe(texts.length);
      // The count people read in search results is the count on the page.
      expect(page.metaDescription).toMatch(new RegExp(`^${texts.length} questions`));
      expect(page.metaDescription.length).toBeLessThanOrEqual(155);
      const ids = page.sections!.map((s) => s.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(page.howTo).toBeTruthy();
    }
  });

  it("keeps what a mentee asks apart from what a mentor asks", () => {
    const page = questionPageBySlug("mentors")!;
    const count = (id: string) =>
      page.sections!.find((s) => s.id === id)!.groups.flatMap((g) => g.questions).length;
    expect(page.sections!.map((s) => s.title)).toEqual([
      "Questions to ask your mentor",
      "Questions to ask your mentee",
    ]);
    expect(page.intro).toContain(`${count("ask-your-mentor")} questions a mentee can ask a mentor`);
    expect(page.intro).toContain(`${count("ask-your-mentee")} a mentor can ask a mentee`);
  });

  it("promises nothing the product rules out", () => {
    for (const page of QUESTION_PAGES) {
      const words = JSON.stringify([page.metaTitle, page.metaDescription, page.intro, page.howTo, page.sections, page.faqs]);
      expect(words, page.slug).not.toMatch(/therap|counsel|guarantee|heal|fix your|better relationship|research|proven/i);
    }
  });

  it("uses the required titles, hub meta, and CTA copy", () => {
    expect(questionPageBySlug("partners")?.title).toBe(
      "Questions to ask your partner",
    );
    expect(questionPageBySlug("friends")?.title).toBe(
      "Questions to ask a friend",
    );
    expect(questionPageBySlug("family")?.title).toBe(
      "Questions to ask family",
    );
    expect(questionPageBySlug("coworkers")?.title).toBe(
      "Questions to ask a coworker",
    );
    expect(questionPageBySlug("siblings")?.title).toBe(
      "Questions to ask your brother or sister",
    );
    expect(questionPageBySlug("mentors")?.title).toBe(
      "Questions to ask a mentor or mentee",
    );
    expect(questionPageBySlug("parents-and-teens")?.title).toBe(
      "Questions for parents and teens",
    );
    expect(QUESTIONS_HUB.metaTitle).toBe(
      "Questions to ask — partners, friends, family, and more",
    );
    expect(QUESTIONS_HUB.metaDescription).toBe(
      "Questions to ask a partner, friend, family member, sibling, coworker, mentor, or teen — answered in private and revealed together. Free for up to 3 connections.",
    );
    expect(QUESTIONS_CTA_LABEL).toBe("Start a connection");
    expect(QUESTIONS_CTA_HREF).toBe("/login?next=/connections/new");
    expect(QUESTIONS_BLOCK_COPY).toContain("honest way");
    expect(QUESTIONS_SIGN_IN_HINT.toLowerCase()).toContain("google");
  });

  it("keeps FAQ answers factual (privacy gate, free safety, $18/mo)", () => {
    expect(QUESTIONS_SHARED_FAQS).toHaveLength(3);
    const blob = QUESTIONS_SHARED_FAQS.map((f) => `${f.q} ${f.a}`).join(" ");
    expect(blob.toLowerCase()).toContain("database");
    expect(blob).toContain(
      "Yes. Safety resources are always free and never paywalled.",
    );
    expect(blob).toContain(
      "Premium is $18/mo and optional. Free covers up to 3 connections, with the questions, mutual reveal, and Safety resources included.",
    );
    expect(blob.toLowerCase()).not.toContain("20 questions");
    expect(blob.toLowerCase()).not.toMatch(/train(ing)? (ai|models)/);
  });

  it("never invents '20 questions' marketing on these pages", () => {
    for (const page of QUESTION_PAGES) {
      const blob = [
        page.title,
        page.metaTitle,
        page.metaDescription,
        page.intro,
        ...page.questions.map((q) => q.text),
      ]
        .join(" ")
        .toLowerCase();
      expect(blob).not.toContain("20 questions");
    }
  });

  it("counts 7 question URLs toward a 35-URL sitemap with 11 free articles", () => {
    // 10 static marketing (with /questions/new-year) + 7 /for + 7 /questions type pages + 11 free
    // published library articles = 35 (sitemap derives type pages from
    // QUESTION_PAGES).
    const staticMarketing = 10;
    const forPages = 7;
    const freeArticles = 11;
    expect(
      staticMarketing + forPages + QUESTION_PAGES.length + freeArticles,
    ).toBe(35);
  });
});
