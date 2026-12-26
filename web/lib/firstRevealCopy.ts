// In-product first-reveal prompt copy (Patrick-approved activation package).
// Keep trust/privacy language aligned with LIVE Privacy / mutual-reveal FAQ.
// Prefer "your person" — not couples-only.
import { PREMIUM_MONTHLY_DISPLAY } from "@/lib/pricing";

export const EMPTY_STATE = {
  headline: "Answer in private. Reveal together.",
  body: "Your person can't see your answers until you've both shared this prompt. That rule lives in the product — not only in the interface.",
  primaryCta: "Start answering",
  secondaryCta: "Invite your person",
  trustLine: "Safety resources are always free.",
} as const;

// Both members joined, onboarding instance ready, nobody has answered yet.
// `{n}` is the real question count for this connection's pack — never hardcode.
export const BOTH_JOINED = {
  headline: "You're both here.",
  primaryCta: "Start answering",
  secondaryCta: "Nudge them",
  reminderLink: "Not now? Add a reminder",
} as const;

export function bothJoinedBody(questionCount: number): string {
  // Never render "Your first 0 questions" if the pack is missing/empty.
  if (!Number.isFinite(questionCount) || questionCount < 1) {
    return "Your first questions are ready. Answer in private — your person can't see your answers until you've both shared.";
  }
  return `Your first ${questionCount} questions are ready. Answer in private — your person can't see your answers until you've both shared.`;
}

export function nudgeStartMessage(connectionUrl: string): string {
  return `We're both in on Relationship Copilot — want to answer our first questions this week? Designed so neither of us sees the other's answers until we've both shared.\n\n${connectionUrl}`;
}

export function nudgeFinishMessage(
  inviterName: string | null | undefined,
  connectionUrl: string,
): string {
  const who = inviterName?.trim() || "I";
  return `${who === "I" ? "I've" : `${who} has`} answered on Relationship Copilot — when you're ready, finish yours so we can reveal together. No peeking either way.\n\n${connectionUrl}`;
}

export const REMINDER_ICS = {
  title: "Answer our questions",
  description: (connectionUrl: string) =>
    `Your answers stay private until you've both shared. ${connectionUrl}`,
} as const;

export const WAITING_ON_THEM = {
  headline: "You're done. Waiting on them.",
  body: "Your answers stay hidden until they share too. No peeking — for either of you.",
  primaryCta: "Nudge them",
  secondaryCta: "Review your answers (still private)",
  helper:
    "You can change your mind before the reveal unlocks — until both have shared.",
} as const;

// Before your person has joined: answer your first questions now so the
// reveal is one step away for them. The gate is unchanged (a solo answer can
// never reveal; they see nothing until they share too).
export const ANSWER_FIRST = {
  headline: "Answer yours while you wait.",
  answeredHeadline: "Your answers are in.",
  answeredBody:
    "They stay private. When your person joins and shares theirs, you'll reveal together.",
  answeredCta: "Invite your person",
  reviewCta: "Review your answers (still private)",
  // One question first; the whole set is there for whoever wants it.
  oneQuestionCta: "Answer one question",
  wholeSetCta: "Or answer the longer first set",
  oneAnsweredHeadline: "Your answer is in.",
  oneAnsweredBody:
    "It stays private. When your person joins, this is the first question they get, and the moment they answer it you'll both see both.",
  oneReviewCta: "Review your answer (still private)",
} as const;

export const ANSWER_ONE_BODY =
  "Start with one question, in private. Your person gets the same one when they join, and as soon as they answer it you'll both see both.";

/**
 * What happens after you've answered and who will tell you. Null when no
 * email would go out (email is off here, or they switched it off), so the
 * page never promises one.
 */
export function whatHappensNext(input: {
  partnerJoined: boolean;
  emailJoined: boolean;
  emailRevealed: boolean;
}): string | null {
  if (input.partnerJoined) {
    return input.emailRevealed
      ? "No need to keep checking. We'll email you when you've both answered."
      : null;
  }
  if (input.emailJoined && input.emailRevealed) {
    return "No need to keep checking. We'll email you when they join, and again when you've both answered.";
  }
  if (input.emailJoined) return "No need to keep checking. We'll email you when they join.";
  if (input.emailRevealed) {
    return "No need to keep checking. We'll email you when you've both answered.";
  }
  return null;
}

// Shown to the invitee on the invite page when the inviter already answered.
export function inviterAnsweredLine(inviterName: string | null | undefined): string {
  const who = inviterName?.trim();
  return `${who || "Your person"} has already answered. Join and answer yours to see both side by side.`;
}

export const WAITING_ON_YOU = {
  headline: "They're ready when you are.",
  body: "They've answered in private. Finish yours to unlock the reveal side by side.",
  primaryCta: "Finish your answers",
  trustLine: "Neither of you can see the other's words early.",
} as const;

export const FIRST_REVEAL_UNLOCK = {
  headline: "You revealed together.",
  subhead: "Closer, on purpose.",
  body: "Here are your answers side by side. Talk about what surprised you — there's a place to discuss below.",
  primaryCta: "Read both answers",
  secondaryCta: "Start a discussion",
  tertiaryCta: "Continue to today's question",
} as const;

// Every reveal after the first: same facts, lower volume.
export const REVEALED = {
  headline: "Revealed together.",
  body: "Both answers are below, side by side. Pick up the thread in the discussion if something surprised you.",
  secondaryCta: "Talk about it",
  tertiaryCta: "Back to today",
} as const;

export const SOFT_PREMIUM = {
  headline: "Want a deeper reflection?",
  body: `Premium (${PREMIUM_MONTHLY_DISPLAY}) adds the AI Blueprint and weekly digests. Reveals, discussion, the core library, and Safety stay free. Optional AI strips names, emails, and phones first, and our provider agreement rules out training on your words.`,
  primaryCta: "See Premium",
  dismiss: "Not now",
} as const;

// Shown instead of SOFT_PREMIUM while the connection's one free Blueprint
// (0043) is still unused.
export const SOFT_FREE_BLUEPRINT = {
  headline: "Your first Blueprint is on us",
  body: "Once your first questions are revealed, either of you can generate one AI Blueprint for this connection, free: strengths, shared goals, and what to nurture, written from what you both said. Names, emails, and phones are stripped first.",
  primaryCta: "See your Blueprint",
  dismiss: "Not now",
} as const;

export const MICROCOPY = {
  aboveQuestion: "Answer honestly. They'll only see this when you've both shared.",
  belowQuestion: "Private until mutual reveal.",
  submit: "Share when ready",
  updateSubmit: "Update my answers",
  confirmOnSubmit:
    "Shared. Still private to them until they share too.",
} as const;

export const SAFETY_INTERRUPT = {
  calm: "If you need support, Safety is free and private. Viewing resources doesn't notify anyone.",
} as const;

export const ACQUISITION = {
  headline: "Closer, on purpose.",
  body: "Answer thoughtful questions in private. Reveal together — only when you've both shared. One mutual reveal is enough to feel the difference: honesty without peeking, enforced in the database itself, not only in the app.",
  trustLine:
    `Free for the core experience. Safety always free. Premium (${PREMIUM_MONTHLY_DISPLAY}) is optional for Blueprint and digests.`,
  tryCta: "Try one question",
  inviteCta: "Invite your person",
} as const;

// The longer first set once a pair has already revealed something together:
// an extra for a free evening, no longer the way in. `{n}` is the real count.
export function longerSetCopy(questionCount: number): { headline: string; body: string; cta: string } {
  const n = Number.isFinite(questionCount) && questionCount > 0 ? `${questionCount} questions` : "A set of questions";
  return {
    headline: "Got more time? There's a longer set.",
    body: `${n} to answer in one go, revealed together when you've both finished. It's optional: a new daily question comes either way.`,
    cta: "Open the longer set",
  };
}
