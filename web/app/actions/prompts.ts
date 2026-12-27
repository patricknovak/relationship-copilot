"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { detectSafetySignals } from "@/lib/safety";
import {
  scheduleFirstMutualRevealCompleted,
  shouldTrackFirstMutualReveal,
  ANSWERED_BEFORE_JOIN,
  scheduleGa4Event,
  shouldTrackFunnelStep,
} from "@/lib/ga4";
import { readRequestAnalyticsConsent } from "@/lib/analyticsConsent.server";
import { claimAndTrackFirstQuestionAnswered } from "@/lib/funnelTrack";
import type { PromptQuestion, Json } from "@/lib/database.types";
import { ensureOnboardingInstance } from "@/lib/onboarding";
import { after } from "next/server";
import { isReactionEmoji } from "@/lib/reactions";
import { openElectiveRun } from "@/lib/electives";
import {
  loadSets,
  lookBackDate,
  lookBackYear,
  newYearQuestionId,
  newYearSet,
  offerLookBack,
  pickNewYearQuestion,
} from "@/lib/lookBack";
import { notifyDiscussionReply, notifyOtherMembersAfterSubmit } from "@/lib/notify";

// Always-free, plan-independent: log a safety event when free-text content
// raises a high-severity signal, so support can be surfaced regardless of tier.
// Returns true when resources should be shown inline to the writer.
// Free, always-on screen for anything a person writes (answers and
// discussion replies alike). High severity is logged for review and the
// writer sees crisis resources; elevated gets a quiet pointer to Safety. The
// text is never blocked, and the other person is never told.
async function screenText(
  userId: string,
  text: string,
  source: "answer" | "discussion",
): Promise<"high" | "elevated" | "none"> {
  const signal = detectSafetySignals(text);
  if (signal.severity !== "high") return signal.severity;
  try {
    await createAdminClient()
      .from("safety_events")
      .insert({
        user_id: userId,
        category: signal.categories[0] ?? "abuse",
        surfaced_resources: { categories: signal.categories, source } as Json,
      });
  } catch {
    /* never block the user's action on safety logging */
  }
  return "high";
}

// Ensure the connection's onboarding instance exists (idempotent via the
// sentinel-date unique constraint), then go to the onboarding flow.
//
// Answer-first: the inviter may start before their person joins. That is safe
// because the reveal trigger (maybe_reveal_instance, migration 0014) only
// reveals once more than one member has joined and every joined member has
// answered, and RLS (instances_insert) still requires the caller to be a
// member. Electives and dailies keep their both-joined requirement.
export async function startOnboarding(connectionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // A connection someone left (archived) or blocked never starts a new set.
  const { data: conn } = await supabase
    .from("connections")
    .select("status")
    .eq("id", connectionId)
    .maybeSingle();
  if (!conn || conn.status === "archived" || conn.status === "blocked") {
    redirect(`/connections/${connectionId}`);
  }

  const instanceId = await ensureOnboardingInstance(supabase, connectionId);
  if (!instanceId) {
    redirect(`/connections/${connectionId}?notice=nopack`);
  }

  redirect(`/connections/${connectionId}/onboarding`);
}

// Start an elective quiz or challenge for a connection from a template,
// snapshotting its questions into a new instance. Multiple are allowed.
export async function startElective(connectionId: string, templateId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/connections/${connectionId}/explore`);

  // Both people must be in before an activity starts — otherwise the first
  // answer would be the only one the reveal ever waits for.
  const { count: joined } = await supabase
    .from("connection_members")
    .select("user_id", { count: "exact", head: true })
    .eq("connection_id", connectionId)
    .not("joined_at", "is", null);
  if ((joined ?? 0) < 2) {
    redirect(`/connections/${connectionId}/explore?notice=waiting`);
  }

  // A connection someone left (archived) or blocked never starts anything
  // new. Leaving keeps both membership rows, so the count above still passes.
  const { data: conn } = await supabase
    .from("connections")
    .select("status")
    .eq("id", connectionId)
    .maybeSingle();
  if (!conn || conn.status === "archived" || conn.status === "blocked") {
    redirect(`/connections/${connectionId}`);
  }

  // Already in progress (typically: the other person started it)? Rejoin
  // that run. Creating a second copy would leave each person answering their
  // own, and neither could ever reveal.
  const { data: runs } = await supabase
    .from("prompt_instances")
    .select("id, template_id, status, created_at")
    .eq("connection_id", connectionId)
    .eq("template_id", templateId)
    .eq("status", "open");
  const inProgress = openElectiveRun(runs, templateId);
  if (inProgress) {
    redirect(`/connections/${connectionId}/prompts/${inProgress.id}`);
  }

  const { data: tmpl } = await supabase
    .from("prompt_templates")
    .select("id, kind, questions")
    .eq("id", templateId)
    .eq("active", true)
    .maybeSingle();
  if (!tmpl || (tmpl.kind !== "quiz" && tmpl.kind !== "challenge")) {
    redirect(`/connections/${connectionId}/explore?notice=unavailable`);
  }

  const { data: created, error } = await supabase
    .from("prompt_instances")
    .insert({
      connection_id: connectionId,
      template_id: tmpl!.id,
      kind: tmpl!.kind,
      questions: tmpl!.questions,
      status: "open",
    })
    .select("id")
    .single();
  if (error || !created) {
    redirect(`/connections/${connectionId}/explore?notice=unavailable`);
  }

  redirect(`/connections/${connectionId}/prompts/${created!.id}`);
}

// Open the New Year question at the end of the look back: this year's set if
// either person has started it, otherwise a new one. From there it is like any
// other set, private until both have answered.
export async function startNewYearQuestion(connectionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/connections/${connectionId}/look-back`);

  const [{ data: conn }, { count: joined }] = await Promise.all([
    supabase
      .from("connections")
      .select("id, type, status, timezone")
      .eq("id", connectionId)
      .maybeSingle(),
    supabase
      .from("connection_members")
      .select("user_id", { count: "exact", head: true })
      .eq("connection_id", connectionId)
      .not("joined_at", "is", null),
  ]);
  // The same conditions as the page: a live pair, the right days, enough
  // already revealed.
  const year = conn ? lookBackYear(lookBackDate(conn.timezone)) : null;
  if (!conn || year === null || (joined ?? 0) < 2 || !(await offerLookBack(supabase, conn))) {
    redirect(`/connections/${connectionId}`);
  }

  const before = await loadSets(supabase, connectionId);
  let run = newYearSet(before, year);
  if (!run) {
    const { data: created } = await supabase
      .from("prompt_instances")
      .insert({
        connection_id: connectionId,
        template_id: null,
        kind: "challenge",
        questions: [
          {
            id: newYearQuestionId(year),
            text: pickNewYearQuestion(conn.type, before),
            format: "free_text",
          },
        ],
        status: "open",
      })
      .select("id, kind, status, template_id, questions, revealed_at, created_at")
      .single();
    // Both may have tapped at once: read again and take the first.
    run = newYearSet([...(await loadSets(supabase, connectionId)), ...(created ? [created] : [])], year);
  }
  redirect(
    run ? `/connections/${connectionId}/prompts/${run.id}` : `/connections/${connectionId}/look-back`,
  );
}

const MAX_ANSWER_LENGTH = 8000;

const CLOSED_CONNECTION_ERROR =
  "This connection has been archived, so nothing new can be shared here. Nothing was sent.";

/** Archived (someone left or deleted their account) or blocked. */
async function isClosedConnection(
  supabase: Awaited<ReturnType<typeof createClient>>,
  connectionId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("connections")
    .select("status")
    .eq("id", connectionId)
    .maybeSingle();
  return data?.status === "archived" || data?.status === "blocked";
}

// Submit (or, while still open, re-submit) the current user's answers to an
// instance. The reveal trigger flips the instance once everyone has answered.
// Returns friendly errors instead of throwing — this form holds up to 20
// hand-written answers, and a crash page would destroy them.
export async function submitResponse(input: {
  instanceId: string;
  connectionId: string;
  answers: Record<string, string>;
}): Promise<{ error?: string; revealed?: boolean; safety?: boolean; gentle?: boolean }> {
  const { instanceId, connectionId } = input;
  if (!instanceId || !connectionId) {
    return { error: "This question is no longer available." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Back to this question afterwards: the draft is waiting on its page.
  if (!user) redirect(`/login?next=/connections/${connectionId}/prompts/${instanceId}`);

  const { data: instance } = await supabase
    .from("prompt_instances")
    .select("questions, kind, status, connection_id")
    .eq("id", instanceId)
    .single();
  if (!instance) return { error: "This question is no longer available." };
  // The caller's connectionId is only a routing hint; everything that acts
  // (status update, notifications) uses the instance's own connection.
  if (instance.connection_id !== connectionId) {
    return { error: "This question is no longer available." };
  }
  if (instance.status !== "open") {
    return {
      error:
        "This one has already revealed — answers are locked now. Refresh to see them side by side.",
    };
  }

  // Someone left while this page was open. Saving would ask for an answer
  // nobody is waiting for, email the person who left ("your turn"), and could
  // still reveal what they wrote before leaving.
  if (await isClosedConnection(supabase, instance.connection_id)) {
    return { error: CLOSED_CONNECTION_ERROR };
  }

  // Trust boundary: accept only known question ids, as trimmed strings.
  const questions = instance.questions as PromptQuestion[];
  const answers: Record<string, string> = {};
  for (const q of questions) {
    const v = input.answers?.[q.id];
    if (typeof v === "string") answers[q.id] = v.trim().slice(0, MAX_ANSWER_LENGTH);
  }
  const blank = questions.filter((q) => !answers[q.id]);
  if (blank.length > 0) {
    return {
      error:
        blank.length === questions.length
          ? "Write your answers first — submitting locks them in."
          : `Almost there — ${blank.length} question${blank.length === 1 ? " still needs" : "s still need"} an answer.`,
    };
  }

  const { error } = await supabase.from("prompt_responses").upsert(
    { instance_id: instanceId, user_id: user.id, answers },
    { onConflict: "instance_id,user_id" },
  );
  if (error) {
    // The likeliest cause: the partner finished while this edit was in
    // flight, so the row is frozen by the reveal (RLS update policy).
    return {
      error:
        "Couldn't save — if the reveal just happened, your earlier answer is already locked in. Refresh to check.",
    };
  }

  const level = await screenText(user.id, Object.values(answers).join(" "), "answer");
  const safety = level === "high";
  const gentle = level === "elevated";

  // If onboarding just fully revealed, mark the connection active.
  let revealed = false;
  const { data: refreshed } = await supabase
    .from("prompt_instances")
    .select("status")
    .eq("id", instanceId)
    .single();
  revealed = refreshed?.status === "revealed";
  if (instance.kind === "onboarding" && revealed) {
    await supabase
      .from("connections")
      .update({ status: "active", onboarding_done: true })
      .eq("id", connectionId);
  }

  // Funnel: first answer on this connection (0041), to the first set or to a
  // single daily question (0051), then the solo-before-join sibling (0033).
  // Until 0051 is applied the claims refuse a daily-only answer. Once-only
  // claims; anonymous GA4 events. Failures never block the submit path. MP
  // gated on this user's consent.
  const analyticsConsent = await readRequestAnalyticsConsent();
  if (instance.kind === "onboarding" || instance.kind === "daily") {
    await claimAndTrackFirstQuestionAnswered(
      supabase,
      instance.connection_id,
      user.id,
      analyticsConsent,
    );

    if (!revealed) {
      const { count: joined } = await supabase
        .from("connection_members")
        .select("user_id", { count: "exact", head: true })
        .eq("connection_id", instance.connection_id)
        .not("joined_at", "is", null);
      if ((joined ?? 0) < 2) {
        const { data: claimedStep, error: stepError } = await supabase.rpc(
          "claim_funnel_step",
          {
            p_connection_id: instance.connection_id,
            p_step: ANSWERED_BEFORE_JOIN,
          },
        );
        if (stepError)
          console.error("[ga4] claim_funnel_step failed", stepError.message);
        else if (shouldTrackFunnelStep(claimedStep === true))
          scheduleGa4Event(
            ANSWERED_BEFORE_JOIN,
            {},
            { userId: user.id, analyticsConsent },
          );
      }
    }
  }

  // Tell the other person it's their turn (or that the reveal is open), after
  // the response is sent so a slow mail provider never delays the submit.
  // Preference- and once-only-checked inside; no answer text leaves.
  after(() =>
    notifyOtherMembersAfterSubmit({
      actorUserId: user.id,
      instanceId,
      connectionId: instance.connection_id,
      revealed,
    }),
  );

  // North-star GA4: once-only claim in DB (survives concurrent final submits),
  // then schedule MP send via after() so serverless does not drop it.
  // Anonymous payload — no user/connection IDs. See docs/ga4-first-mutual-reveal.md.
  // Rollout: apply migration 0017 before this code ships — if the RPC is
  // missing, claimed stays null and the event silently does not fire.
  if (revealed) {
    const { data: claimed, error: claimError } = await supabase.rpc(
      "claim_first_mutual_reveal_ga4",
      { p_connection_id: connectionId },
    );
    if (claimError) {
      // No connection/user IDs — surfaces a missing 0017 migration in Workers Logs.
      console.error(
        "[ga4] claim_first_mutual_reveal_ga4 failed",
        claimError.message,
      );
    } else if (shouldTrackFirstMutualReveal(claimed === true)) {
      // Per-user: only the acting member's consent applies on this path.
      // Partner has no server-side consent record → never send for them here.
      scheduleFirstMutualRevealCompleted({
        userId: user.id,
        analyticsConsent,
      });
    }
  }

  revalidatePath(`/connections/${connectionId}/onboarding`);
  revalidatePath(`/connections/${connectionId}/prompts/${instanceId}`);
  revalidatePath(`/connections/${connectionId}`);
  return { revealed, safety, gentle };
}

// Pull (or create) today's daily question for a connection, then open it.
export async function ensureDaily(connectionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase.rpc("ensure_daily_prompt", {
    p_conn: connectionId,
  });
  if (error || !data) {
    redirect(`/connections/${connectionId}?notice=nodaily`);
  }

  redirect(`/connections/${connectionId}/prompts/${data}`);
}

// React to another member's revealed answer (or clear your reaction with
// emoji null). The user's own client does the write, so RLS enforces
// membership, post-reveal only, and not-your-own-answer.
export async function reactToAnswer(input: {
  instanceId: string;
  connectionId: string;
  targetUserId: string;
  questionId: string;
  emoji: string | null;
}): Promise<{ error?: string }> {
  const { instanceId, connectionId, targetUserId, questionId, emoji } = input;
  if (!instanceId || !targetUserId || !questionId) return {};
  if (emoji !== null && !isReactionEmoji(emoji)) return { error: "Unknown reaction." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (targetUserId === user.id) return {};

  const { error } =
    emoji === null
      ? await supabase
          .from("answer_reactions")
          .delete()
          .eq("instance_id", instanceId)
          .eq("user_id", user.id)
          .eq("target_user_id", targetUserId)
          .eq("question_id", questionId)
      : await supabase.from("answer_reactions").upsert(
          {
            instance_id: instanceId,
            user_id: user.id,
            target_user_id: targetUserId,
            question_id: questionId,
            emoji,
          },
          { onConflict: "instance_id,user_id,target_user_id,question_id" },
        );
  if (error) return { error: "Couldn't save that reaction." };

  revalidatePath(`/connections/${connectionId}/prompts/${instanceId}`);
  revalidatePath(`/connections/${connectionId}/onboarding`);
  return {};
}

export async function postDiscussion(input: {
  instanceId: string;
  connectionId: string;
  body: string;
}): Promise<{ error?: string; safety?: boolean; gentle?: boolean }> {
  const { instanceId, connectionId } = input;
  const body = (input.body ?? "").trim().slice(0, MAX_ANSWER_LENGTH);
  if (!instanceId || !body) return {};

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Resolve the instance's real connection under RLS; the caller-supplied
  // connectionId is only used for revalidation paths.
  const { data: instance } = await supabase
    .from("prompt_instances")
    .select("connection_id")
    .eq("id", instanceId)
    .maybeSingle();
  if (!instance || instance.connection_id !== connectionId) {
    return { error: "This discussion is no longer available." };
  }
  if (await isClosedConnection(supabase, connectionId)) {
    return { error: CLOSED_CONNECTION_ERROR };
  }

  const { error } = await supabase
    .from("prompt_discussions")
    .insert({ instance_id: instanceId, user_id: user.id, body });
  if (error) {
    return { error: "Couldn't send that — give it another try." };
  }

  // First reply on this reveal → one email to the other person (never the
  // message). The insert succeeded under RLS, so the author is a member of
  // the instance's connection, which is the one notified.
  after(() =>
    notifyDiscussionReply({
      authorUserId: user.id,
      instanceId,
      connectionId: instance.connection_id,
    }),
  );

  // Replies get the same free screen as answers (they were the one piece of
  // user text that skipped it). Only the writer sees the result.
  const level = await screenText(user.id, body, "discussion");

  revalidatePath(`/connections/${connectionId}/onboarding`);
  revalidatePath(`/connections/${connectionId}/prompts/${instanceId}`);
  return { safety: level === "high", gentle: level === "elevated" };
}
