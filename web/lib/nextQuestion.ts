// What a pair can do after a reveal. The reveal page used to end at the
// discussion, so the way to a second question was "Back" and then finding
// today's card. This works out what is next, for either person, through their
// own session: their own answers under RLS and the yes/no "they answered"
// check, so nothing here can see an answer early. Only ever used on a page
// that has already revealed.
import type { createClient } from "@/lib/supabase/server";
import type { PromptQuestion } from "@/lib/database.types";
import { dailyState, todayIn, type DailyState } from "@/lib/dailyState";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export type NextQuestion = {
  /** "revealed" means today's is done, so the next one opens tomorrow. */
  state: DailyState;
  /** Today's question, when there is one to open. */
  id: string | null;
  text: string;
};

export async function loadNextQuestion(
  supabase: Supabase,
  input: {
    connectionId: string;
    userId: string;
    timezone: string | null | undefined;
    /** The question whose reveal is on screen. */
    current: { id: string; kind: string; scheduled_for: string | null };
  },
): Promise<NextQuestion> {
  const { connectionId, userId, current } = input;
  const today = todayIn(input.timezone);
  // Today's question is the one just revealed: nothing to look up.
  if (current.kind === "daily" && current.scheduled_for === today) {
    return { state: "revealed", id: current.id, text: "" };
  }

  let { data: daily } = await supabase
    .from("prompt_instances")
    .select("id, status, questions")
    .eq("connection_id", connectionId)
    .eq("kind", "daily")
    .eq("scheduled_for", today)
    .maybeSingle();
  if (!daily) {
    // Same idempotent call the connection page makes on a visit. Read back by
    // id: repeating the read above would return its remembered "nothing",
    // because identical requests are answered once per page render.
    const { data: createdId } = await supabase.rpc("ensure_daily_prompt", {
      p_conn: connectionId,
      p_date: today,
    });
    if (createdId) {
      ({ data: daily } = await supabase
        .from("prompt_instances")
        .select("id, status, questions")
        .eq("id", createdId)
        .maybeSingle());
    }
  }
  if (!daily) return { state: "none", id: null, text: "" };

  const questions = Array.isArray(daily.questions) ? (daily.questions as PromptQuestion[]) : [];
  const text = questions[0]?.text ?? "";
  if (daily.status === "revealed") return { state: "revealed", id: daily.id, text };

  const [{ data: mine }, { data: others }] = await Promise.all([
    supabase
      .from("prompt_responses")
      .select("id")
      .eq("instance_id", daily.id)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase.rpc("others_have_answered", { p_instance: daily.id }),
  ]);
  return {
    state: dailyState({
      hasInstance: true,
      status: daily.status,
      iAnswered: !!mine,
      theyAnswered: !!others,
    }),
    id: daily.id,
    text,
  };
}

/** Words for the card. `them` is the other person's name or null. */
export function nextQuestionCopy(
  state: DailyState,
  them: string | null,
): { headline: string; body: string; cta: string | null } {
  const name = them?.trim() || null;
  switch (state) {
    case "answer":
      return {
        headline: "Your next question is ready.",
        body: `Answer in private, like last time. It opens when ${name ? `you and ${name} have both answered` : "you've both answered"}.`,
        cta: "Answer the next one",
      };
    case "your_turn":
      return {
        headline: `${name ?? "Your person"} already answered the next one.`,
        body: "Answer yours and you'll both see both.",
        cta: "Answer the next one",
      };
    case "waiting":
      return {
        headline: "You've answered the next one too.",
        body: `It opens as soon as ${name ?? "your person"} answers.`,
        cta: null,
      };
    case "revealed":
      return {
        headline: "Your next question opens tomorrow.",
        body: `One new question a day, for you and ${name ?? "your person"}.`,
        cta: null,
      };
    default:
      return {
        headline: "Keep going when you're ready.",
        body: "A new question opens every day.",
        cta: null,
      };
  }
}
