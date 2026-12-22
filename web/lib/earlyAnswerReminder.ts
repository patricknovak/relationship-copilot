// The 36-hour "still your turn" reminder for one case its SQL does not cover:
// the inviter answered a single daily question before their person joined.
// turn_reminder_candidates (0036) skips daily questions, the missed-"your
// turn" sweep (0048) skips answers written before the other person joined, and
// the getting-started emails (0050) stop once anyone has answered. Without
// this, a joiner who drifts off would never hear that an answer is waiting.
//
// Ids, times, a time zone and a first name only; never answer text.
import type { createAdminClient } from "@/lib/supabase/admin";

type Admin = ReturnType<typeof createAdminClient>;

export interface EarlyAnswerPick {
  instance_id: string;
  connection_id: string;
  recipient_id: string;
  answered_by_id: string;
  answered_by_name: string | null;
  timezone: string | null;
}

/**
 * One pick per joiner and connection: the newest open question the other
 * person answered before they joined, which they have not answered and have
 * not been reminded about. `instances` must be newest first.
 */
export function chooseEarlyAnswers(input: {
  joins: { connection_id: string; user_id: string; joined_at: string | null }[];
  instances: { id: string; connection_id: string }[];
  responses: { instance_id: string; user_id: string; submitted_at: string }[];
  /** `${instance_id}:${user_id}` already told about this question. */
  told: ReadonlySet<string>;
}): { instance_id: string; connection_id: string; recipient_id: string; answered_by_id: string }[] {
  const picks = [];
  for (const join of input.joins) {
    if (!join.joined_at) continue;
    const joinedAt = new Date(join.joined_at).getTime();
    for (const instance of input.instances) {
      if (instance.connection_id !== join.connection_id) continue;
      const answers = input.responses.filter((r) => r.instance_id === instance.id);
      if (answers.some((r) => r.user_id === join.user_id)) continue;
      const early = answers.find((r) => new Date(r.submitted_at).getTime() < joinedAt);
      if (!early) continue;
      // The newest one is the only one worth an email; told once is enough.
      if (!input.told.has(`${instance.id}:${join.user_id}`)) {
        picks.push({
          instance_id: instance.id,
          connection_id: join.connection_id,
          recipient_id: join.user_id,
          answered_by_id: early.user_id,
        });
      }
      break;
    }
  }
  return picks;
}

export async function earlyAnswerCandidates(
  admin: Admin,
  now: Date,
  minHours: number,
  maxHours: number,
  limit: number,
): Promise<EarlyAnswerPick[]> {
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
  try {
    const { data: joins, error: joinsError } = await admin
      .from("connection_members")
      .select("connection_id, user_id, joined_at")
      .gte("joined_at", hoursAgo(maxHours))
      .lte("joined_at", hoursAgo(minHours))
      .order("joined_at", { ascending: true })
      .limit(limit);
    if (joinsError) throw joinsError;
    if (!joins?.length) return [];

    const { data: connections, error: connError } = await admin
      .from("connections")
      .select("id, timezone")
      .in("id", [...new Set(joins.map((j) => j.connection_id))])
      .in("status", ["onboarding", "active"]);
    if (connError) throw connError;
    if (!connections?.length) return [];

    const { data: instances, error: instError } = await admin
      .from("prompt_instances")
      .select("id, connection_id")
      .in("connection_id", connections.map((c) => c.id))
      .eq("kind", "daily")
      .eq("status", "open")
      .order("scheduled_for", { ascending: false });
    if (instError) throw instError;
    if (!instances?.length) return [];

    const ids = instances.map((i) => i.id);
    const [{ data: responses, error: respError }, { data: log, error: logError }] =
      await Promise.all([
        admin
          .from("prompt_responses")
          .select("instance_id, user_id, submitted_at")
          .in("instance_id", ids),
        admin
          .from("notification_log")
          .select("instance_id, user_id")
          .in("instance_id", ids)
          .in("kind", ["your_turn", "turn_reminder"]),
      ]);
    if (respError || logError) throw respError ?? logError;

    const picks = chooseEarlyAnswers({
      joins,
      instances,
      responses: responses ?? [],
      told: new Set((log ?? []).map((l) => `${l.instance_id}:${l.user_id}`)),
    });
    if (!picks.length) return [];

    const { data: names } = await admin
      .from("profiles")
      .select("id, display_name")
      .in("id", [...new Set(picks.map((p) => p.answered_by_id))]);
    return picks.map((p) => ({
      ...p,
      answered_by_name: names?.find((n) => n.id === p.answered_by_id)?.display_name ?? null,
      timezone: connections.find((c) => c.id === p.connection_id)?.timezone ?? null,
    }));
  } catch (err) {
    // Never hold up the reminders that come from SQL.
    const code = (err as { code?: string } | null)?.code;
    console.error("[turn-reminder] early-answer lookup failed", code ?? "");
    return [];
  }
}
