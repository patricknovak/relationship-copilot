// Public /questions hub + per-type landing pages.
// Listed questions are copied verbatim from the seed packs. Short lists come
// from the onboarding packs (supabase/migrations/0003_seed_content.sql;
// family q13–q15 from 0029). Friends, siblings and mentors are longer lists
// grouped by situation: lib/questionSections.ts.
// Do not invent new question text here.
import { PREMIUM_MONTHLY_DISPLAY } from "@/lib/pricing";
import {
  FRIEND_SECTIONS,
  MENTOR_SECTIONS,
  SIBLING_SECTIONS,
  sectionQuestions,
  type QuestionSection,
} from "@/lib/questionSections";
import { continueLine } from "@/lib/signInCopy";

export type QuestionSource = {
  file: string;
  note?: string;
};

export type ListedQuestion = {
  text: string;
  source: QuestionSource;
};

export type QuestionPage = {
  slug:
    | "partners"
    | "friends"
    | "family"
    | "coworkers"
    | "siblings"
    | "mentors"
    | "parents-and-teens";
  /** H1 / primary SEO title phrase. */
  title: string;
  /** Full <title> (with brand suffix added by the root layout if configured). */
  metaTitle: string;
  metaDescription: string;
  intro: string;
  /** Every question on the page, in order (from `sections` when grouped). */
  questions: ListedQuestion[];
  /** Longer lists are grouped by situation; short ones are one numbered list. */
  sections?: QuestionSection[];
  /** A few plain words on using the list with a real person. */
  howTo?: string;
  faqs: { q: string; a: string }[];
  /** Matching /for/* slug for cross-links. */
  forSlug: string;
  /** Human label for “questions for …” (not the raw slug). */
  forLabel: string;
};

/** Shared CTA / honesty block — exact marketing strings for HoM. */
export const QUESTIONS_BLOCK_COPY =
  "Ask these the honest way. You each answer in private, and neither of you sees the other's answers until you've both shared.";

export const QUESTIONS_CTA_LABEL = "Start a connection";

/** Hub CTA (no list) — list-aware hrefs live in `questionsCta.ts`. */
export const QUESTIONS_CTA_HREF = "/login?next=/connections/new";

export const QUESTIONS_SIGNED_IN_HREF = "/connections/new";

export const QUESTIONS_SIGN_IN_HINT = continueLine();

/** Three FAQ answers that mirror shipped product facts only. */
export const QUESTIONS_SHARED_FAQS: { q: string; a: string }[] = [
  {
    q: "Can they see my answer before I've shared mine?",
    a: "No. Each of you answers in private, and neither answer is shown until both are in. That rule is enforced in the database, not just the app.",
  },
  {
    q: "Are safety features free?",
    a: "Yes. Safety resources are always free and never paywalled.",
  },
  {
    q: "What does Premium cost?",
    a: `Premium is ${PREMIUM_MONTHLY_DISPLAY} and optional. Free covers up to 3 connections, with the questions, mutual reveal, and Safety resources included.`,
  },
];

const SRC_0003: QuestionSource = {
  file: "supabase/migrations/0003_seed_content.sql",
  note: "onboarding pack",
};

const SRC_PACKS: QuestionSource = {
  file: "supabase/migrations/*.sql",
  note: "daily and onboarding packs for this kind of pair",
};

const fromSections = (sections: QuestionSection[]): ListedQuestion[] =>
  sectionQuestions(sections).map((text) => ({ text, source: SRC_PACKS }));

const SRC_0029: QuestionSource = {
  file: "supabase/migrations/0029_first_twenty_everywhere.sql",
  note: "family onboarding extension",
};

export const QUESTION_PAGES: QuestionPage[] = [
  {
    slug: "partners",
    title: "Questions to ask your partner",
    metaTitle: "Questions to ask your partner",
    metaDescription:
      "Thoughtful questions for couples, answered in private and revealed together. Free for up to 3 connections.",
    intro:
      "Questions couples answer when they start. Use them here as a list, or start a connection and answer each one in private.",
    forSlug: "partners",
    forLabel: "your partner",
    faqs: QUESTIONS_SHARED_FAQS,
    questions: [
      {
        text: "What first drew you to me, and has that changed?",
        source: SRC_0003,
      },
      {
        text: "What does a perfect, ordinary day together look like to you?",
        source: SRC_0003,
      },
      {
        text: "When do you feel most loved by me?",
        source: SRC_0003,
      },
      {
        text: "What's a dream you have that you haven't fully shared with me?",
        source: SRC_0003,
      },
      {
        text: "What does trust look like to you in a relationship?",
        source: SRC_0003,
      },
      {
        text: "How do you most like to be comforted when you're upset?",
        source: SRC_0003,
      },
      {
        text: "What's something you're proud of that you wish I noticed more?",
        source: SRC_0003,
      },
      {
        text: "What did love look like in the home you grew up in?",
        source: SRC_0003,
      },
      {
        text: "What's a fear you have about us, even a small one?",
        source: SRC_0003,
      },
      {
        text: "When you picture us in five years, what do you hope is true?",
        source: SRC_0003,
      },
      {
        text: "How do you prefer to handle disagreements between us?",
        source: SRC_0003,
      },
      {
        text: "What's a ritual or tradition you'd love for us to keep?",
        source: SRC_0003,
      },
      {
        text: "What makes you feel respected by me?",
        source: SRC_0003,
      },
      {
        text: "On a scale of 1-10, how connected do you feel to me right now?",
        source: SRC_0003,
      },
      {
        text: "What's something I do that you appreciate but rarely say out loud?",
        source: SRC_0003,
      },
    ],
  },
  {
    slug: "friends",
    title: "Questions to ask a friend",
    metaTitle: "Questions to ask friends: easy, deep and honest",
    metaDescription:
      "34 questions to ask a friend: easy ones to start, catching up, deep ones, and what to ask when things are hard. Free to read, no sign-up.",
    intro:
      "Start with an easy one, then go deeper if you both feel like it. They're grouped by the kind of conversation you want to have.",
    howTo:
      "One good question beats ten quick ones. Ask it when there's time for the answer, then answer it yourself so it doesn't feel like an interview. “I'd rather not” is always a fine reply.",
    forSlug: "friends",
    forLabel: "a friend",
    faqs: [
      {
        q: "What do I ask a friend I haven't talked to in a long time?",
        a: "Ask about their life now: what's been good lately, or what's been on their mind. Then tell them something real about yours. You don't have to explain the gap first.",
      },
      {
        q: "How do I ask a deep question without making it awkward?",
        a: "Pick a moment when nobody is rushing, offer your own answer first, and let them pass if they'd rather. A question lands better as part of a conversation than as a list.",
      },
      ...QUESTIONS_SHARED_FAQS,
    ],
    sections: FRIEND_SECTIONS,
    questions: fromSections(FRIEND_SECTIONS),
  },
  {
    slug: "family",
    title: "Questions to ask family",
    metaTitle: "Questions to ask family",
    metaDescription:
      "Conversation questions for family, answered in private and revealed together. Free for up to 3 connections.",
    intro:
      "Questions family members answer when they start. Private answers, shared only when you've both responded.",
    forSlug: "family",
    forLabel: "family",
    faqs: QUESTIONS_SHARED_FAQS,
    questions: [
      {
        text: "What's a family memory you treasure?",
        source: SRC_0003,
      },
      {
        text: "What tradition do you hope we keep?",
        source: SRC_0003,
      },
      {
        text: "What's something about you that you wish I understood better?",
        source: SRC_0003,
      },
      {
        text: "When do you feel most appreciated by me?",
        source: SRC_0003,
      },
      {
        text: "What's a value you hope our family stands for?",
        source: SRC_0003,
      },
      {
        text: "What's something you're proud of right now?",
        source: SRC_0003,
      },
      {
        text: "What do you need more of from me?",
        source: SRC_0003,
      },
      {
        text: "How do you prefer we work through disagreements?",
        source: SRC_0003,
      },
      {
        text: "What's a hope you have for the coming year?",
        source: SRC_0003,
      },
      {
        text: "What's a way our family could support each other better?",
        source: SRC_0003,
      },
      {
        text: "What's a story about our family you love retelling?",
        source: SRC_0003,
      },
      {
        text: "What's something you'd like us to do together more often?",
        source: SRC_0003,
      },
      {
        text: "What's a role you played in our family growing up that you'd like to step out of?",
        source: SRC_0029,
      },
      {
        text: "What's something our family doesn't talk about that you wish we could?",
        source: SRC_0029,
      },
      {
        text: "When you're going through something hard, do you want me to check in, give space, or just show up?",
        source: SRC_0029,
      },
    ],
  },
  {
    slug: "coworkers",
    title: "Questions to ask a coworker",
    metaTitle: "Questions to ask a coworker",
    metaDescription:
      "Questions for coworkers and teammates, answered in private and revealed together. Free for up to 3 connections.",
    intro:
      "Questions teammates answer when they start. Use them here as a list, or start a connection and answer each one in private.",
    forSlug: "coworkers",
    forLabel: "coworkers",
    faqs: QUESTIONS_SHARED_FAQS,
    questions: [
      {
        text: "How do you prefer to receive feedback?",
        source: SRC_0003,
      },
      {
        text: "What does great collaboration look like to you?",
        source: SRC_0003,
      },
      {
        text: "How do you like to communicate day to day (chat, calls, async)?",
        source: SRC_0003,
      },
      {
        text: "What are you trying to grow in professionally right now?",
        source: SRC_0003,
      },
      {
        text: "What helps you do your best work?",
        source: SRC_0003,
      },
      {
        text: "What's a working style of yours I should know about?",
        source: SRC_0003,
      },
      {
        text: "How do you prefer we handle disagreements about work?",
        source: SRC_0003,
      },
      {
        text: "What does recognition that feels meaningful look like for you?",
        source: SRC_0003,
      },
    ],
  },
  {
    slug: "siblings",
    title: "Questions to ask your brother or sister",
    metaTitle: "Questions to ask your siblings, brother or sister",
    metaDescription:
      "32 questions to ask a brother or sister: growing up, who you are now, your parents, and clearing the air. Free to read, no sign-up.",
    intro:
      "Growing up together doesn't mean you know each other now. These start with shared memories, move on to who you both are today, and leave the harder ones for last.",
    howTo:
      "Pick one and send it as a message, or save it for a drive or the dishes. Answer it yourself too. If you haven't talked in a while, start with growing up and leave the harder ones until you're both ready.",
    forSlug: "siblings",
    forLabel: "your brother or sister",
    faqs: [
      {
        q: "What can I ask a sibling I'm not close to?",
        a: "Something light and specific, like a favorite memory or a family story you each tell differently. Ask one, answer it too, and see where it goes. It doesn't have to turn into a big talk.",
      },
      {
        q: "Do these work for stepsiblings and half-siblings?",
        a: "Yes. If you didn't grow up in the same home, skip the childhood ones and start with who you are now.",
      },
      ...QUESTIONS_SHARED_FAQS,
    ],
    sections: SIBLING_SECTIONS,
    questions: fromSections(SIBLING_SECTIONS),
  },
  {
    slug: "mentors",
    title: "Questions to ask a mentor or mentee",
    metaTitle: "Mentor and mentee questions to ask each other",
    metaDescription:
      "36 questions: what to ask your mentor, and what to ask your mentee. For a first meeting, goals, feedback and check-ins. Free to read, no sign-up.",
    intro:
      "Two lists: 16 questions a mentee can ask a mentor, and 20 a mentor can ask a mentee. Each is sorted by the conversation you're about to have.",
    howTo:
      "Bring two or three to a meeting, not the whole list. Ask one, then stay with the answer before you move on. If a question needs some thought, send it a day ahead. Most of them work in both directions, so be ready to answer it yourself.",
    forSlug: "mentors",
    forLabel: "mentors and mentees",
    faqs: [
      {
        q: "What should a mentee ask in a first meeting with a mentor?",
        a: "Start with how you'll work together: what a good mentoring conversation looks like to them, and whether anything is off the table. Then ask for a story from their own path. Bring one thing you want to get better at, because a good mentor will ask.",
      },
      {
        q: "What should a mentor ask a new mentee?",
        a: "Ask what they hope to get from the next year, how they like to receive feedback, and what kind of help they find unhelpful. Hold the advice until you know what they're working toward.",
      },
      {
        q: "What do mentors and mentees talk about after the first few meetings?",
        a: "A short check-in works well: one win or loss worth unpacking, one thing they'd like to be pushed on, and one thing to finish before you next talk.",
      },
      ...QUESTIONS_SHARED_FAQS,
    ],
    sections: MENTOR_SECTIONS,
    questions: fromSections(MENTOR_SECTIONS),
  },
  {
    slug: "parents-and-teens",
    title: "Questions for parents and teens",
    metaTitle: "Questions for parents and teens",
    metaDescription:
      "Questions a parent and teen answer in private and reveal together. Free for up to 3 connections.",
    intro:
      "Questions a parent and teen answer when they start. Each of you answers in private, and you see each other's answers together.",
    forSlug: "parents-and-teens",
    forLabel: "parents and teens",
    faqs: QUESTIONS_SHARED_FAQS,
    questions: [
      {
        text: "What's something fun you'd want us to do together?",
        source: SRC_0003,
      },
      {
        text: "When you're upset, what actually helps from me?",
        source: SRC_0003,
      },
      {
        text: "What's something you're into right now that you'd like to share?",
        source: SRC_0003,
      },
      {
        text: "What's one thing you wish I understood about your world?",
        source: SRC_0003,
      },
      {
        text: "What's a way I could give you more space or trust?",
        source: SRC_0003,
      },
      {
        text: "What are you proud of lately?",
        source: SRC_0003,
      },
      {
        text: "When do you feel most listened to by me?",
        source: SRC_0003,
      },
      {
        text: "What's something you'd like to be able to talk to me about more easily?",
        source: SRC_0003,
      },
    ],
  },
];

export function questionPageBySlug(slug: string): QuestionPage | null {
  return QUESTION_PAGES.find((p) => p.slug === slug) ?? null;
}

export const QUESTIONS_HUB = {
  metaTitle: "Questions to ask — partners, friends, family, and more",
  metaDescription:
    "Questions to ask a partner, friend, family member, sibling, coworker, mentor, or teen — answered in private and revealed together. Free for up to 3 connections.",
  title: "Questions to ask",
  intro:
    "These are the same questions you'll answer in Relationship Copilot. Pick a relationship, browse the questions, then start a connection and answer the honest way.",
};
