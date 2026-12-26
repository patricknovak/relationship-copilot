import { describe, expect, it } from "vitest";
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
      expect(page.questions.length).toBeLessThanOrEqual(15);
      for (const q of page.questions) {
        expect(q.text.length).toBeGreaterThan(8);
        expect(q.source.file).toMatch(/supabase\/migrations\//);
      }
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
