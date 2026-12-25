import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { exportPrompts, type ExportInstance } from "@/lib/exportPrompts";
import { exportInsights, exportSafetyEvents } from "@/lib/exportInsights";

export const dynamic = "force-dynamic";

// PostgREST / Postgres: relation not found (a migration not applied yet).
const MISSING_TABLE = new Set(["PGRST205", "42P01"]);

// Data portability: download everything the account contains as JSON. All
// reads go through the user's own session client, so RLS bounds the export to
// exactly what the user can already see — notably, a partner's un-revealed
// answers can never appear here.
export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  // Soft rate limit: exports are heavy (many tables) and easy to hammer.
  const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { count: recentExports } = await supabase
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("action", "account.export")
    .gte("created_at", since);
  if ((recentExports ?? 0) >= 3) {
    return NextResponse.json(
      { error: "Export rate limit — try again in a few minutes." },
      { status: 429 },
    );
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const { data: memberships, error: membershipsError } = await supabase
    .from("connection_members")
    .select("*")
    .eq("user_id", user.id);
  const connIds = (memberships ?? []).map((m) => m.connection_id);

  const { data: connections, error: connectionsError } = connIds.length
    ? await supabase
        .from("connections")
        .select("id, type, sub_type, status, life_stage, start_date, created_at")
        .in("id", connIds)
    : { data: [], error: null };

  const { data: responses, error: responsesError } = await supabase
    .from("prompt_responses")
    .select("*")
    .eq("user_id", user.id);

  // The questions those answers belong to (answers are keyed by question
  // id only). Members can read their connections' instances under RLS; only
  // the ones this user answered are exported, as id + text.
  const answeredIds = Array.from(
    new Set((responses ?? []).map((r) => r.instance_id)),
  );
  // In batches: the ids travel in the request address, which has a length limit
  // someone with a year of daily answers would reach.
  const answeredInstances: ExportInstance[] = [];
  let answeredInstancesError: { code?: string } | null = null;
  for (let i = 0; i < answeredIds.length && !answeredInstancesError; i += 100) {
    const { data, error } = await supabase
      .from("prompt_instances")
      .select("id, connection_id, kind, status, scheduled_for, questions")
      .in("id", answeredIds.slice(i, i + 100));
    answeredInstances.push(...(data ?? []));
    answeredInstancesError = error;
  }
  const prompts = exportPrompts(answeredInstances, answeredIds);

  const { data: discussions, error: discussionsError } = await supabase
    .from("prompt_discussions")
    .select("*")
    .eq("user_id", user.id);

  const { data: insights, error: insightsError } = connIds.length
    ? await supabase
        .from("relationship_insights")
        .select("id, connection_id, kind, audience, summary, payload, model, generated_at")
        .in("connection_id", connIds)
    : { data: [], error: null };

  const { data: goals, error: goalsError } = connIds.length
    ? await supabase
        .from("connection_goals")
        .select("connection_id, body, done_at, created_by, created_at")
        .in("connection_id", connIds)
    : { data: [], error: null };

  const { data: reactions, error: reactionsError } = await supabase
    .from("answer_reactions")
    .select("instance_id, target_user_id, question_id, emoji, created_at")
    .eq("user_id", user.id);

  // Records about both people's words are readable by the server only (0053).
  // The export still lists them, as a date and nothing more
  // (exportSafetyEvents), so read with the service role, own rows only.
  const { data: safetyEvents, error: safetyEventsError } = await createAdminClient()
    .from("safety_events")
    .select("*")
    .eq("user_id", user.id);

  const { data: subscription, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select("plan, status, current_period_end, updated_at")
    .eq("user_id", user.id)
    .maybeSingle();

  // Where you chose to include your profile reflections in a Blueprint (0037).
  const { data: blueprintConsents, error: blueprintConsentsError } = await supabase
    .from("blueprint_intake_consent")
    .select("connection_id, granted_at")
    .eq("user_id", user.id);
  // Personal notes you wrote on your invites (0035; creator-only RLS).
  const { data: inviteNotes, error: inviteNotesError } = await supabase
    .from("invite_notes")
    .select("connection_id, note, updated_at")
    .eq("author_id", user.id);
  // Devices with notifications on (0034). Server-only table, so read with
  // the service role, scoped to this signed-in user. The endpoint works like
  // a credential, so only its push service host and dates are exported.
  const { data: pushRows, error: pushRowsError } = await createAdminClient()
    .from("push_subscriptions")
    .select("endpoint, created_at, last_used_at")
    .eq("user_id", user.id);
  const pushDevices = (pushRows ?? []).map((r) => ({
    push_service: new URL(r.endpoint).host,
    created_at: r.created_at,
    last_used_at: r.last_used_at,
  }));

  // A file that silently leaves something out would pass for the whole
  // account, so any failed read means no file. Trying again is safe. (A table
  // this database doesn't have yet holds nothing to export.)
  const readErrors = Object.entries({
    profile: profileError,
    memberships: membershipsError,
    connections: connectionsError,
    responses: responsesError,
    answeredInstances: answeredInstancesError,
    discussions: discussionsError,
    insights: insightsError,
    goals: goalsError,
    reactions: reactionsError,
    safetyEvents: safetyEventsError,
    subscription: subscriptionError,
    blueprintConsents: blueprintConsentsError,
    inviteNotes: inviteNotesError,
    pushRows: pushRowsError,
  }).flatMap(([part, error]) => (error && !MISSING_TABLE.has(error.code ?? "") ? [`${part}:${error.code}`] : []));
  if (readErrors.length > 0) {
    console.error("account export: incomplete read", readErrors.join(" "));
    return NextResponse.json(
      { error: "We couldn't put your whole file together just now. Try again in a minute." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  await logAudit(user.id, "account.export");

  const payload = {
    exported_at: new Date().toISOString(),
    account: { id: user.id, email: user.email },
    profile,
    connections,
    memberships,
    prompt_responses: responses,
    prompts,
    discussions,
    reactions,
    shared_goals: goals,
    insights: exportInsights(insights),
    safety_events: exportSafetyEvents(safetyEvents),
    subscription,
    blueprint_intake_consents: blueprintConsents,
    invite_notes: inviteNotes,
    push_devices: pushDevices,
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json",
      // One person's private answers: never kept by a browser or proxy cache.
      "Cache-Control": "private, no-store",
      "Content-Disposition":
        'attachment; filename="relationship-copilot-export.json"',
    },
  });
}
