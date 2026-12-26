// /questions/new-year: looking back and looking ahead, for a couple, two
// friends or family. Every question is copied word for word from the daily
// and first-question packs (supabase/migrations), so it is one people may be
// asked in the app; the test checks each against those files.
import { tryPerson, type TryPerson, type TrySlug } from "@/lib/tryQuestion";

export const NEW_YEAR_PATH = "/questions/new-year";

export const NEW_YEAR_PAGE = {
  title: "New Year questions for the people you love",
  metaTitle: "New Year questions for couples, friends and family",
  metaDescription:
    "24 questions to look back on the year and ahead to the next one with your partner, a friend or your family. Free to read, and you can answer one here without signing up.",
  intro:
    "Eight each for a couple, two friends, or family: four that look back, four that look ahead. No resolutions needed.",
} as const;

export type NewYearGroup = {
  slug: Extract<TrySlug, "partners" | "friends" | "family">;
  title: string;
  back: string[];
  ahead: string[];
};

export const NEW_YEAR_GROUPS: NewYearGroup[] = [
  {
    slug: "partners",
    title: "For couples",
    back: [
      "What's a memory of us that makes you smile?",
      "When did you feel most proud to be with me?",
      "What's something that felt hard a year ago and feels easier now?",
      "What's something you'd like us to celebrate, that we haven't?",
    ],
    ahead: [
      "What's a dream of yours I might not have asked about lately?",
      "What's something you'd like us to learn together?",
      "What's a date we've never had that you'd want to try?",
      "What's a goal of mine you'd like to help with?",
    ],
  },
  {
    slug: "friends",
    title: "For friends",
    back: [
      "What's a way our friendship has changed you?",
      "What's something you've changed your mind about in the last year?",
      "What's something you've learned from me?",
      "What's a win, big or small, you want to celebrate?",
    ],
    ahead: [
      "What's a memory you'd want us to make this year?",
      "What's a goal for this year you'd like me to check in on?",
      "What's a dream you've shelved that you'd like to dust off?",
      "What's something you want to do more of in the next year?",
    ],
  },
  {
    slug: "family",
    title: "For family",
    back: [
      "What's a memory of us that you'd want to relive?",
      "What's something you're proud of in me that you don't say enough?",
      "What's a way you've changed that you'd like the family to see?",
      "What's a family story you'd want the next generation to know?",
    ],
    ahead: [
      "What's a hope you have for the coming year?",
      "What's a tradition you'd like to start just between us?",
      "What's something you'd like us to do together more often?",
      "What's a way our family could support each other better?",
    ],
  },
];

/** The try-it card on that page: looking ahead first. */
export function newYearTryPeople(): TryPerson[] {
  return NEW_YEAR_GROUPS.map((g) => tryPerson(g.slug, [...g.ahead, ...g.back]));
}

// The home page mentions the list in season only. Read at build time, like
// the Christmas banner; the page itself and its other links stay all year.
export const NEW_YEAR_UNTIL = Date.parse("2027-02-01T00:00:00-08:00");

export function newYearIsOn(now = Date.now()): boolean {
  return now < NEW_YEAR_UNTIL;
}
