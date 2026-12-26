// "Try one question" on the public pages: a stranger picks who they have in
// mind, writes one real answer and sees what would happen next, before any
// sign-up. Everything stays in the browser tab. Nothing here is sent, saved to
// an account or measured, and the page says so: keep it true.
import { questionPageBySlug, type QuestionPage } from "@/lib/questionPages";

export type TryPerson = {
  /** A /questions list; sign-up then starts on the matching kind of pair. */
  slug: QuestionPage["slug"];
  label: string;
  /** "Invite {them}" */
  them: string;
  questions: string[];
};

const PEOPLE = {
  partners: { label: "Partner", them: "your partner" },
  friends: { label: "Friend", them: "your friend" },
  family: { label: "Family", them: "someone in your family" },
  siblings: { label: "Sibling", them: "your sibling" },
} as const;

export type TrySlug = keyof typeof PEOPLE;

export function tryPerson(slug: TrySlug, questions: string[]): TryPerson {
  return { slug, ...PEOPLE[slug], questions };
}

/** Home page: the first few questions of each public list, word for word. */
export function homeTryPeople(): TryPerson[] {
  return (Object.keys(PEOPLE) as TrySlug[]).map((slug) =>
    tryPerson(slug, (questionPageBySlug(slug)?.questions ?? []).slice(0, 5).map((q) => q.text)),
  );
}

// sessionStorage, not localStorage: the words outlive a trip to the sign-in
// page and back, and go when the tab closes. On a shared computer the next
// person to open the site must not find them.
const KEY = "rc-try";

export type TryDraft = { question: string; answer: string };

export function parseTryDraft(raw: string | null): TryDraft | null {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw) as Partial<TryDraft> | null;
    return typeof d?.question === "string" && typeof d.answer === "string" && d.answer.trim()
      ? { question: d.question, answer: d.answer }
      : null;
  } catch {
    return null;
  }
}

export function readTryDraft(): TryDraft | null {
  try {
    return parseTryDraft(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function keepTryDraft(draft: TryDraft): void {
  try {
    if (draft.answer.trim()) sessionStorage.setItem(KEY, JSON.stringify(draft));
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: the words are still in the box */
  }
}
