// Pure helpers for the daily loop's "where are we today" state, shared by the
// connection hub (today's question card) and the connections list ("your
// turn" badges). Inputs are booleans the caller already read through RLS, so
// nothing here can see an answer early.

export type DailyState =
  | "none" // no instance for today (connection not active, or pool empty)
  | "answer" // nobody has answered yet
  | "waiting" // you answered; waiting on them
  | "your_turn" // they answered; waiting on you
  | "revealed"; // both answered

export function dailyState(input: {
  hasInstance: boolean;
  status?: string | null;
  iAnswered: boolean;
  theyAnswered: boolean;
}): DailyState {
  if (!input.hasInstance) return "none";
  if (input.status === "revealed") return "revealed";
  if (input.iAnswered && !input.theyAnswered) return "waiting";
  if (!input.iAnswered && input.theyAnswered) return "your_turn";
  // Both answered but not yet revealed only happens in the instant before the
  // trigger flips the row; treat it as revealed-in-progress rather than lying.
  if (input.iAnswered && input.theyAnswered) return "revealed";
  return "answer";
}

// Short badge copy for the connections list. `null` means no badge.
export function dailyBadge(state: DailyState): {
  label: string;
  tone: "action" | "quiet" | "done";
} | null {
  switch (state) {
    case "your_turn":
      return { label: "Your turn", tone: "action" };
    case "answer":
      return { label: "Today's question", tone: "action" };
    case "waiting":
      return { label: "Waiting on them", tone: "quiet" };
    case "revealed":
      return { label: "Revealed today", tone: "done" };
    default:
      return null;
  }
}

// Badge for a connection still on its first set of questions (status
// pending or onboarding). With answer-first the inviter may have answered
// before their person joined. `null` falls back to the status label.
export function firstSetBadge(
  state: DailyState,
  partnerJoined: boolean,
): { label: string; tone: "action" | "quiet" | "done" } | null {
  switch (state) {
    case "your_turn":
      return { label: "Your turn", tone: "action" };
    case "waiting":
      return partnerJoined
        ? { label: "Waiting on them", tone: "quiet" }
        : { label: "Answered · invite pending", tone: "quiet" };
    case "answer":
    case "none":
      return partnerJoined ? { label: "First questions", tone: "action" } : null;
    default:
      return null;
  }
}

// Card copy for the hub. `them` is the other person's first name or null.
export function dailyCardCopy(
  state: DailyState,
  them: string | null,
): { headline: string; body: string; cta: string } {
  const who = them?.trim() || "they";
  const Who = them?.trim() || "They";
  switch (state) {
    case "your_turn":
      return {
        headline: "Your turn.",
        body: `${Who} answered today's question. Finish yours to reveal both.`,
        cta: "Answer now",
      };
    case "waiting":
      return {
        headline: "You're done for today.",
        body: `Your answer stays private until ${who} share${who === "they" ? "" : "s"} too.`,
        cta: "Review your answer",
      };
    case "revealed":
      return {
        headline: "You both answered.",
        body: "See today's answers side by side and talk about it. The next question opens tomorrow.",
        cta: "See the reveal",
      };
    case "answer":
      return {
        headline: "Today's question",
        body: "A fresh prompt each day. Answer in private; it reveals when you both have.",
        cta: "Answer today's question",
      };
    default:
      return {
        headline: "Today's question",
        body: "A fresh prompt each day to keep learning about each other.",
        cta: "Open today's question",
      };
  }
}

// Daily instances are keyed on the connection's local calendar date
// (migration 0025: `connections.timezone`, UTC until a member's browser sets
// it). These helpers produce the same YYYY-MM-DD the database would.
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function todayIn(tz: string | null | undefined, now: Date = new Date()): string {
  const zone = isValidTimeZone(tz) ? tz : "UTC";
  try {
    // en-CA formats as YYYY-MM-DD.
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
  } catch {
    return todayUtc(now);
  }
}

// ---- Catching up on earlier days ----
//
// A new daily question opens every local day, so a pair who answer on
// different days never meet on the same one: the first person's answer sits
// on yesterday's instance while the hub shows the second person a fresh
// question. These helpers pick out the earlier days that are waiting on the
// viewer, from booleans the caller already read through RLS (their own
// response rows and the boolean-only others_have_answered signal).

/** How far back the hub looks for earlier questions waiting on the viewer. */
export const CATCH_UP_WINDOW_DAYS = 30;
/** How many of them the hub lists at once (newest first). */
export const CATCH_UP_LIMIT = 5;

/** YYYY-MM-DD shifted by whole days (calendar arithmetic, no time zone). */
export function shiftDate(dateStr: string, deltaDays: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

/**
 * Earlier daily questions the other person has answered and the viewer has
 * not: still open, dated before the connection's local today. Newest first.
 */
export function catchUpDailies<
  T extends { id: string; scheduled_for: string | null; status?: string | null },
>(input: {
  instances: T[];
  today: string;
  answeredByMe: ReadonlySet<string>;
  answeredByThem: ReadonlySet<string>;
  limit?: number;
}): T[] {
  return waitingDailies(input).slice(0, input.limit ?? CATCH_UP_LIMIT);
}

/** Every one of them, for an honest count. Newest first. */
export function waitingDailies<
  T extends { id: string; scheduled_for: string | null; status?: string | null },
>(input: {
  instances: T[];
  today: string;
  answeredByMe: ReadonlySet<string>;
  answeredByThem: ReadonlySet<string>;
}): T[] {
  return input.instances
    .filter(
      (i) =>
        !!i.scheduled_for &&
        i.scheduled_for < input.today &&
        (i.status ?? "open") === "open" &&
        !input.answeredByMe.has(i.id) &&
        input.answeredByThem.has(i.id),
    )
    .sort((a, b) => (a.scheduled_for! < b.scheduled_for! ? 1 : -1));
}

/** "November 19" for a YYYY-MM-DD calendar date, independent of server zone. */
export function formatDay(dateStr: string): string {
  const d = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/**
 * The calendar day of a moment in the pair's own zone, "Dec 31, 2026". A
 * reveal on New Year's Eve must not be filed under New Year's Day because
 * the server runs on UTC.
 */
export function formatMoment(iso: string, tz: string | null | undefined): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: isValidTimeZone(tz) ? tz : "UTC",
  });
}

/**
 * Heading for a daily instance. Only the connection's current local day is
 * "Today's question"; an earlier one opened from the catch-up card, the
 * history, or an old link is named by its date.
 */
export function dailyHeading(
  scheduledFor: string | null | undefined,
  today: string,
): string {
  if (!scheduledFor || scheduledFor === today) return "Today's question";
  return `Question from ${formatDay(scheduledFor)}`;
}

/**
 * Copy for the hub's catch-up card: earlier daily questions, quizzes and
 * challenges the other person has answered. `them` is a first name or null.
 * `total` counts all of them, `shown` how many the card lists. Someone back
 * after a quiet week should read an invitation, not a debt.
 */
export function catchUpCopy(
  total: number,
  them: string | null,
  shown: number = total,
): { headline: string; body: string } {
  const Who = them?.trim() || "They";
  const who = them?.trim() || "they";
  const sealed = `What ${who} wrote stays private until you answer too.`;
  if (total === 1) {
    return {
      headline: `${Who} answered this one. Yours opens both.`,
      body: `${sealed} It reveals as soon as you do.`,
    };
  }
  return {
    headline: `${Who} answered ${total} you haven't yet.`,
    body: `${sealed} Pick any that appeal; there's no need to do them all.${
      shown < total ? ` Here are the latest ${shown}.` : ""
    }`,
  };
}

/**
 * One line for the person who kept answering: earlier answers of theirs that
 * have not revealed. Without it those answers seem to have vanished. Null
 * when there are none.
 */
export function stillPrivateLine(count: number, them: string | null): string | null {
  if (count < 1) return null;
  const who = them?.trim() || "your person";
  return count === 1
    ? `One of your earlier answers is still private. It opens if ${who} answers that question too, so there's nothing for you to do.`
    : `${count} of your earlier answers are still private. Each opens if ${who} answers that question too, so there's nothing for you to do.`;
}

type Badge = NonNullable<ReturnType<typeof dailyBadge>>;

/**
 * The one badge a connection gets on the list. Whatever the other person has
 * already answered comes first, including earlier days and activities; then
 * today's question. The longer first set leads only until the pair has
 * revealed something: after that it is an extra, and must not label a pair
 * who answer daily as still on their "First questions".
 */
export function connectionBadge(input: {
  /** Both people have joined and the connection is live. */
  joined: boolean;
  /** "none" when today's question has not been created yet. */
  daily: DailyState;
  firstSet: DailyState;
  /** The first set belongs to this status (pending or onboarding). */
  onFirstSet: boolean;
  /** Earlier questions or activities they answered and you have not. */
  waitingOnMe: number;
  hasRevealed: boolean;
}): Badge | null {
  const { joined, daily, firstSet, onFirstSet, waitingOnMe, hasRevealed } = input;
  const first = onFirstSet ? firstSetBadge(firstSet, joined) : null;
  if (!joined) return first;
  if (daily === "your_turn" || waitingOnMe > 0 || (onFirstSet && firstSet === "your_turn")) {
    return dailyBadge("your_turn");
  }
  if (first && !hasRevealed) {
    const today = dailyBadge(daily);
    return today?.tone === "action" && first.tone !== "action" ? today : first;
  }
  // Opening the connection creates today's question, so "none" means it is
  // there to answer, not that there is nothing new.
  return dailyBadge(daily === "none" ? "answer" : daily);
}
