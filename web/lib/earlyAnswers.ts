import type { PromptQuestion } from "@/lib/database.types";

// Answers typed or tapped before the page's script was running, put together
// with what the form already knows. Pure; used once by AnswerForm on mount.

export type AnswerMap = Record<string, string>;

/** Whether the form holds anything the saved answer does not. */
export function hasUnsavedWords(
  questions: PromptQuestion[],
  saved: AnswerMap,
  current: AnswerMap,
): boolean {
  return questions.some((q) => (current[q.id] ?? "").trim() !== (saved[q.id] ?? "").trim());
}

export function mergeEarlyAnswers(input: {
  questions: PromptQuestion[];
  /** What the page arrived with (the saved answer, or nothing). */
  rendered: AnswerMap;
  /** The form's answers now: the saved ones, or a draft restored over them. */
  current: AnswerMap;
  /** What was actually in the page when the script started. */
  early: AnswerMap;
}): AnswerMap {
  const { questions, rendered, current, early } = input;
  const next = { ...current };
  for (const q of questions) {
    const value = early[q.id];
    if (value === undefined) continue;
    // One pick out of several: the last one made is the answer.
    next[q.id] =
      q.format === "scale" || q.format === "choice"
        ? value
        : mergeText(rendered[q.id] ?? "", current[q.id] ?? "", value);
  }
  return next;
}

function mergeText(base: string, draft: string, early: string): string {
  // They edited what the form still holds, so their version is the answer.
  if (draft === base || !draft.trim()) return early;
  // An unseen draft and an edit both grew out of `base`. Keep what each one
  // added, and the part they share once.
  const a = changed(base, draft);
  const b = changed(base, early);
  // Two separate places in the text: both changes stand.
  if (a.end < b.start) return base.slice(0, a.start) + a.text + base.slice(a.end, b.start) + b.text + base.slice(b.end);
  if (b.end < a.start) return base.slice(0, b.start) + b.text + base.slice(b.end, a.start) + a.text + base.slice(a.end);
  const start = Math.min(a.start, b.start);
  const end = Math.max(a.end, b.end);
  return base.slice(0, start) + joinWords(a.text, b.text) + base.slice(end);
}

/** The one stretch of `base` that `text` replaced, and what it put there. */
function changed(base: string, text: string) {
  const start = sharedStart(base, text);
  const tail = sharedEnd(base.slice(start), text.slice(start));
  return { start, end: base.length - tail, text: text.slice(start, text.length - tail) };
}

function joinWords(older: string, newer: string): string {
  if (older.includes(newer.trim())) return older;
  if (newer.includes(older.trim())) return newer;
  // Mostly the same words: the browser had put the draft back in the box
  // itself, and `newer` is an edit of it.
  const start = sharedStart(older, newer);
  const shared = start + sharedEnd(older.slice(start), newer.slice(start));
  if (shared >= 4 && shared * 2 >= Math.max(older.length, newer.length)) return newer;
  return `${older.trimEnd()}\n${newer.trimStart()}`;
}

function sharedStart(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

function sharedEnd(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}
