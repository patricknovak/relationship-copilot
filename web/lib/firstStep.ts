// Where someone lands right after accepting an invite: the shortest way to a
// first shared answer. That used to be the whole first set (20 questions,
// every one required) even though a single daily question was already open on
// the connection page.
import type { createClient } from "@/lib/supabase/server";
import { fetchOthersHaveAnswered } from "@/lib/othersHaveAnswered";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Pick the first step from booleans the joiner may already know under RLS
 * ("the other person has answered this one", never what they wrote):
 *
 * 1. a single question the inviter already answered: one answer reveals it;
 * 2. the first set, if the inviter answered that: the invite page has just
 *    said so, and finishing it reveals it;
 * 3. otherwise today's single question.
 */
export function chooseFirstStep(input: {
  connectionId: string;
  /** Open single questions, newest first. */
  openDailyIds: string[];
  firstSetId: string | null;
  answeredByThem: ReadonlySet<string>;
  todayId: string | null;
}): string {
  const base = `/connections/${input.connectionId}`;
  const waiting = input.openDailyIds.find((id) => input.answeredByThem.has(id));
  if (waiting) return `${base}/prompts/${waiting}`;
  if (input.firstSetId && input.answeredByThem.has(input.firstSetId)) {
    return `${base}/onboarding`;
  }
  if (input.todayId) return `${base}/prompts/${input.todayId}`;
  return `${base}/onboarding`;
}

/** Reads for chooseFirstStep, all through the joiner's own session. */
export async function firstStepPath(
  supabase: Supabase,
  connectionId: string,
): Promise<string> {
  const { data: open } = await supabase
    .from("prompt_instances")
    .select("id, kind, scheduled_for")
    .eq("connection_id", connectionId)
    .in("kind", ["daily", "onboarding"])
    .eq("status", "open")
    .order("scheduled_for", { ascending: false })
    .limit(20);
  const rows = open ?? [];
  const openDailyIds = rows.filter((r) => r.kind === "daily").map((r) => r.id);
  const firstSetId = rows.find((r) => r.kind === "onboarding")?.id ?? null;
  const answeredByThem = await fetchOthersHaveAnswered(
    supabase,
    rows.map((r) => r.id),
  );
  // Only create today's question when nothing is waiting on the joiner.
  let todayId: string | null = null;
  if (answeredByThem.size === 0) {
    const { data } = await supabase.rpc("ensure_daily_prompt", {
      p_conn: connectionId,
    });
    todayId = data ?? null;
  }
  return chooseFirstStep({
    connectionId,
    openDailyIds,
    firstSetId,
    answeredByThem,
    todayId,
  });
}
