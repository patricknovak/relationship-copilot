// The look back at New Year: what a pair have told each other over the past
// year, read together on one page, with one New Year question at the end.
//
// The reveal gate stays in the database. Everything here is given rows the
// member's own session could read, and keeps only questions that are already
// revealed AND have words from both people. What is still private is not
// listed, counted or mentioned.
import type { createClient } from "@/lib/supabase/server";
import type { ConnectionType, PromptQuestion } from "@/lib/database.types";
import { isClosedConnection } from "@/lib/connectionStatus";
import { isValidTimeZone, shiftDate, todayIn } from "@/lib/dailyState";
import { loopbackUrl } from "@/lib/e2eProviders";
import { NEW_YEAR_GROUPS } from "@/lib/newYearQuestions";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** With fewer sets revealed than this there is not much to look back on yet. */
export const LOOK_BACK_MIN = 3;
/** About as much as anyone reads in one sitting; the rest is in the history. */
export const LOOK_BACK_MAX = 60;

/**
 * The year being welcomed when `date` (YYYY-MM-DD, the pair's own calendar)
 * falls between December 26 and January 15; null the rest of the year.
 */
export function lookBackYear(date: string): number | null {
  const [year, day] = [Number(date.slice(0, 4)), date.slice(5)];
  if (day >= "12-26") return year + 1;
  return day <= "01-15" ? year : null;
}

/**
 * The pair's calendar date. The signed-in browser tests pin it, so they mean
 * the same thing in June; only a build that talks to a database on the same
 * machine listens to that.
 */
export function lookBackDate(tz: string | null | undefined): string {
  const pinned = process.env.E2E_LOOK_BACK_DATE;
  if (pinned && loopbackUrl(process.env.NEXT_PUBLIC_SUPABASE_URL)) return pinned;
  return todayIn(tz);
}

/** Questions answered in words. A number out of ten is not worth re-reading. */
function inWords(questions: unknown): PromptQuestion[] {
  return (Array.isArray(questions) ? (questions as PromptQuestion[]) : []).filter(
    (q) => !!q?.id && !!q.text && q.format !== "scale",
  );
}

export type LookBackInstance = {
  id: string;
  kind: string;
  status: string;
  template_id: string | null;
  questions: unknown;
  revealed_at: string | null;
  created_at: string;
};
export type LookBackResponse = { instance_id: string; user_id: string; answers: unknown };

/** What has revealed in the year up to `date`, newest first. */
export function revealedThisYear(
  instances: LookBackInstance[],
  date: string,
  tz: string | null | undefined,
): LookBackInstance[] {
  const from = shiftDate(date, -366);
  return instances
    .filter((i) => i.status === "revealed" && !!i.revealed_at)
    .filter((i) => todayIn(tz, new Date(i.revealed_at!)) >= from)
    .sort((a, b) => (a.revealed_at! < b.revealed_at! ? 1 : -1));
}

/** The newest sets that together hold about LOOK_BACK_MAX questions. */
export function setsToShow(newestFirst: LookBackInstance[]): LookBackInstance[] {
  const out: LookBackInstance[] = [];
  let questions = 0;
  for (const i of newestFirst) {
    if (questions >= LOOK_BACK_MAX) break;
    out.push(i);
    questions += inWords(i.questions).length;
  }
  return out;
}

export type LookBackItem = {
  key: string;
  instanceId: string;
  question: string;
  mine: string;
  theirs: string;
};
export type LookBackMonth = { label: string; items: LookBackItem[] };

const words = (r: LookBackResponse | undefined, questionId: string): string => {
  const v = (r?.answers as Record<string, unknown> | null | undefined)?.[questionId];
  return typeof v === "string" ? v.trim() : "";
};

/** Oldest first, by the month each one opened on the pair's calendar. */
export function buildLookBack(input: {
  sets: LookBackInstance[];
  responses: LookBackResponse[];
  me: string;
  them: string;
  tz: string | null | undefined;
}): LookBackMonth[] {
  const { responses, me, them, tz } = input;
  const months: LookBackMonth[] = [];
  const month = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: isValidTimeZone(tz) ? tz : "UTC",
  });
  const oldestFirst = input.sets
    .filter((i) => i.status === "revealed" && !!i.revealed_at)
    .sort((a, b) => (a.revealed_at! < b.revealed_at! ? -1 : 1));
  for (const i of oldestFirst) {
    const by = (uid: string) =>
      responses.find((r) => r.instance_id === i.id && r.user_id === uid);
    const [my, their] = [by(me), by(them)];
    const items = inWords(i.questions)
      .map((q) => ({
        key: `${i.id}-${q.id}`,
        instanceId: i.id,
        question: q.text,
        mine: words(my, q.id),
        theirs: words(their, q.id),
      }))
      .filter((x) => x.mine && x.theirs);
    if (items.length === 0) continue;
    const label = month.format(new Date(i.revealed_at!));
    const last = months[months.length - 1];
    if (last?.label === label) last.items.push(...items);
    else months.push({ label, items });
  }
  return months;
}

/**
 * Whether to offer the look back: the right days, a live connection, and
 * enough already revealed. A pair before their first reveal, or just after
 * it, gets false.
 */
export async function offerLookBack(
  supabase: Supabase,
  conn: { id: string; status: string; timezone: string | null },
): Promise<boolean> {
  if (isClosedConnection(conn.status)) return false;
  if (lookBackYear(lookBackDate(conn.timezone)) === null) return false;
  const { data } = await supabase
    .from("prompt_instances")
    .select("questions")
    .eq("connection_id", conn.id)
    .eq("status", "revealed")
    .order("revealed_at", { ascending: false })
    .limit(4 * LOOK_BACK_MIN);
  return (data ?? []).filter((i) => inWords(i.questions).length > 0).length >= LOOK_BACK_MIN;
}

// ---- The New Year question ----
//
// An ordinary private-until-both set with one question, started by either
// person the way a challenge is. It has no template, which is how the other
// pages know to call it a New Year question.

const AHEAD: Record<ConnectionType, string[]> = {
  romantic: aheadFor("partners"),
  // "This year" means two things on December 30 and January 2: those go last.
  friend: aheadFor("friends").reverse(),
  family: aheadFor("family"),
  sibling: [
    "What's a thing you'd want us to do together as adults that we never did as kids?",
    "What's a way we could celebrate each other more?",
  ],
  parent_child: [
    "What's something you'd want to do together, just us?",
    "What's something you want for your future that I could help with?",
  ],
  coworker: [
    "What's a project you'd love for us to pitch together?",
    "What's a thing you'd like to be trusted with next?",
  ],
  mentor: [
    "What's a risk worth taking in the next six months?",
    "What's a way you want to grow that isn't about your job title?",
  ],
};

function aheadFor(slug: "partners" | "friends" | "family"): string[] {
  return NEW_YEAR_GROUPS.find((g) => g.slug === slug)!.ahead.map((q) => q.text);
}

export function newYearQuestionsFor(type: ConnectionType): string[] {
  return AHEAD[type];
}

export function newYearQuestionId(year: number): string {
  return `new-year-${year}`;
}

/** The first one this pair has not been asked yet, the same for both people. */
export function pickNewYearQuestion(type: ConnectionType, asked: { questions: unknown }[]): string {
  const seen = new Set(asked.flatMap((i) => inWords(i.questions).map((q) => q.text)));
  return AHEAD[type].find((q) => !seen.has(q)) ?? AHEAD[type][0];
}

/** Every other challenge and quiz is made from a template. */
export function isNewYearSet(i: { kind: string; template_id: string | null }): boolean {
  return i.kind === "challenge" && i.template_id === null;
}

/**
 * This year's set, if either person has started it. The oldest, so that two
 * people who tap at the same moment still end up answering the same one.
 */
export function newYearSet<T extends LookBackInstance>(instances: T[], year: number): T | null {
  const id = newYearQuestionId(year);
  return (
    instances
      .filter((i) => isNewYearSet(i) && inWords(i.questions)[0]?.id === id)
      .sort((a, b) =>
        a.created_at === b.created_at ? (a.id < b.id ? -1 : 1) : a.created_at < b.created_at ? -1 : 1,
      )[0] ?? null
  );
}

/** Every set in one connection, as far as the member's own session shows. */
export async function loadSets(supabase: Supabase, connectionId: string): Promise<LookBackInstance[]> {
  const { data } = await supabase
    .from("prompt_instances")
    .select("id, kind, status, template_id, questions, revealed_at, created_at")
    .eq("connection_id", connectionId)
    .order("created_at", { ascending: false })
    .limit(800);
  return data ?? [];
}
