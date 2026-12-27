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

export type NewYearQuestion = {
  /**
   * The end of the question's own address, /questions/new-year/<id>. People
   * send these to each other: never rename or reuse one.
   */
  id: string;
  text: string;
};

export type NewYearGroup = {
  slug: Extract<TrySlug, "partners" | "friends" | "family">;
  title: string;
  back: NewYearQuestion[];
  ahead: NewYearQuestion[];
};

export const NEW_YEAR_GROUPS: NewYearGroup[] = [
  {
    slug: "partners",
    title: "For couples",
    back: [
      { id: "memory-that-makes-you-smile", text: "What's a memory of us that makes you smile?" },
      { id: "proud-to-be-with-me", text: "When did you feel most proud to be with me?" },
      { id: "easier-than-a-year-ago", text: "What's something that felt hard a year ago and feels easier now?" },
      { id: "something-to-celebrate", text: "What's something you'd like us to celebrate, that we haven't?" },
    ],
    ahead: [
      { id: "dream-i-have-not-asked-about", text: "What's a dream of yours I might not have asked about lately?" },
      { id: "learn-together", text: "What's something you'd like us to learn together?" },
      { id: "date-we-have-never-had", text: "What's a date we've never had that you'd want to try?" },
      { id: "goal-of-mine", text: "What's a goal of mine you'd like to help with?" },
    ],
  },
  {
    slug: "friends",
    title: "For friends",
    back: [
      { id: "how-our-friendship-changed-you", text: "What's a way our friendship has changed you?" },
      { id: "changed-your-mind", text: "What's something you've changed your mind about in the last year?" },
      { id: "learned-from-me", text: "What's something you've learned from me?" },
      { id: "win-big-or-small", text: "What's a win, big or small, you want to celebrate?" },
    ],
    ahead: [
      { id: "memory-to-make-this-year", text: "What's a memory you'd want us to make this year?" },
      { id: "goal-to-check-in-on", text: "What's a goal for this year you'd like me to check in on?" },
      { id: "dream-to-dust-off", text: "What's a dream you've shelved that you'd like to dust off?" },
      { id: "more-of-next-year", text: "What's something you want to do more of in the next year?" },
    ],
  },
  {
    slug: "family",
    title: "For family",
    back: [
      { id: "memory-to-relive", text: "What's a memory of us that you'd want to relive?" },
      { id: "proud-of-in-me", text: "What's something you're proud of in me that you don't say enough?" },
      { id: "how-you-have-changed", text: "What's a way you've changed that you'd like the family to see?" },
      { id: "family-story-to-pass-on", text: "What's a family story you'd want the next generation to know?" },
    ],
    ahead: [
      { id: "hope-for-the-coming-year", text: "What's a hope you have for the coming year?" },
      { id: "tradition-just-between-us", text: "What's a tradition you'd like to start just between us?" },
      { id: "together-more-often", text: "What's something you'd like us to do together more often?" },
      { id: "support-each-other-better", text: "What's a way our family could support each other better?" },
    ],
  },
];

/** The try-it card on that page: looking ahead first. */
export function newYearTryPeople(): TryPerson[] {
  return NEW_YEAR_GROUPS.map((g) => tryPerson(g.slug, [...g.ahead, ...g.back].map((q) => q.text)));
}

export type NewYearQuestionPage = {
  question: NewYearQuestion;
  group: NewYearGroup;
  /** "3 of 8" within its group. */
  position: number;
  total: number;
  /** The one after it for the same two people; the last leads to the first. */
  next: NewYearQuestion;
};

export function newYearQuestionPath(id: string): string {
  return `${NEW_YEAR_PATH}/${id}`;
}

/** The question an address names, or null: only ids on the list exist. */
export function newYearQuestionById(id: string): NewYearQuestionPage | null {
  for (const group of NEW_YEAR_GROUPS) {
    const all = [...group.back, ...group.ahead];
    const i = all.findIndex((q) => q.id === id);
    if (i >= 0) {
      return { question: all[i], group, position: i + 1, total: all.length, next: all[(i + 1) % all.length] };
    }
  }
  return null;
}

// The home page mentions the list in season only. Read at build time, like
// the Christmas banner; the page itself and its other links stay all year.
export const NEW_YEAR_UNTIL = Date.parse("2027-02-01T00:00:00-08:00");

export function newYearIsOn(now = Date.now()): boolean {
  return now < NEW_YEAR_UNTIL;
}
