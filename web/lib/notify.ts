// Server-side notification orchestration. Uses the service-role client, so
// every entry point here must be reached only after the caller's authority is
// established (a member submitting their own answer, or the cron secret).
// What leaves our boundary: the recipient's address (from auth), a first
// name, a template question, and links. Never answer text.

import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { isClosedConnection } from "@/lib/connectionStatus";
import { emailConfigured, sendEmail } from "@/lib/email";
import { reportRequestError } from "@/lib/errorReporting";
import { emailConfigProblem, missingForEmail } from "@/lib/notifyConfig";
import { parsePushSubscription, sendPush, vapidFromEnv, type VapidConfig } from "@/lib/webPush";
import {
  buildNotificationEmail,
  buildPushCopy,
  parseNotificationPrefs,
  PREF_FOR_KIND,
  unsubscribeUrl,
  type NotificationKind,
} from "@/lib/notifications";

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL || "https://relationshipcopilot.com";
}

// Tags on the link in a notification email, per the studio's attribution
// convention (v1.1): medium "lifecycle", campaign rc_lc_<sequence>, content
// the step. They say which kind of email brought someone back and nothing
// about the person or the connection. Push links are not tagged.
export function lifecycleTags(kind: string): string {
  return `utm_source=relcopilot&utm_medium=lifecycle&utm_campaign=rc_lc_notify&utm_content=${encodeURIComponent(kind)}`;
}

// Unsubscribe links are signed with NOTIFY_SECRET only. Do not fall back to
// the service-role key: rotating that key would invalidate every outstanding
// unsubscribe URL, and the blast radius is larger than a dedicated secret.
export function notifySecret(): string | null {
  return process.env.NOTIFY_SECRET || null;
}

type Admin = ReturnType<typeof createAdminClient>;

// Email (Resend + NOTIFY_SECRET) and web push (VAPID) are independent
// channels; the whole system is on when either is.
export function emailReady(): boolean {
  return emailConfigured() && !!notifySecret();
}

/** Which delivery channels can actually send here (Account shows this). */
export function notificationChannels(): { email: boolean; push: boolean } {
  return { email: emailReady(), push: !!vapidFromEnv() };
}

export function notificationsConfigured(): boolean {
  return emailReady() || !!vapidFromEnv();
}

// A notification that could not go out because no channel is set up for this
// person (in practice: email is off). Never silent: one structured error
// line for Workers Logs, and in production an audit_log row (ids and
// variable names only, no user) plus an error report, so the gap shows up in
// the database and in Sentry instead of nowhere. Cron callers pass
// `record: false` and report once per tick themselves.
export async function noteConfigSkip(input: {
  kind: NotificationKind;
  target: string;
}): Promise<void> {
  const missing = missingForEmail();
  console.error(
    JSON.stringify({ event: "notify_skipped_config", kind: input.kind, missing }),
  );
  const problem = emailConfigProblem();
  if (!problem) return;
  reportRequestError(problem, { method: "POST", routePath: "notify", routeType: "notification" });
  await logAudit(null, "notify.skipped_config", input.target, { kind: input.kind, missing });
}

// Postgres unique_violation: the once-only claim already exists.
const UNIQUE_VIOLATION = "23505";

// Deliver one push to every device the user opted in on. Dead subscriptions
// (404/410) are deleted. Returns how many devices accepted it.
async function pushToUser(
  admin: Admin,
  userId: string,
  vapid: VapidConfig,
  message: { title: string; body: string; url: string; tag: string },
): Promise<number> {
  const { data: rows } = await admin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId);
  let delivered = 0;
  for (const row of rows ?? []) {
    // Re-validate before the server POSTs anywhere (SSRF allowlist).
    const sub = parsePushSubscription({
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth },
    });
    if (!sub) {
      await admin.from("push_subscriptions").delete().eq("endpoint", row.endpoint);
      continue;
    }
    try {
      const timed: typeof fetch = (url, init) =>
        fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
      const result = await sendPush(sub, message, vapid, timed);
      if (result === "sent") {
        delivered += 1;
        await admin
          .from("push_subscriptions")
          .update({ last_used_at: new Date().toISOString() })
          .eq("endpoint", row.endpoint);
      } else if (result === "gone") {
        await admin.from("push_subscriptions").delete().eq("endpoint", row.endpoint);
      }
    } catch (err) {
      console.error("[notify] push failed", err instanceof Error ? err.message : err);
    }
  }
  return delivered;
}

async function hasPushDevice(admin: Admin, userId: string): Promise<boolean> {
  const { count } = await admin
    .from("push_subscriptions")
    .select("endpoint", { count: "exact", head: true })
    .eq("user_id", userId);
  return (count ?? 0) > 0;
}

async function recipientEmail(admin: Admin, userId: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user?.email) return null;
  return data.user.email;
}

/** "Your turn" about daily questions, in a row, before we go quiet. */
export const MAX_UNANSWERED_TURNS = 3;

// When one person answers every day and the other has drifted off, the quiet
// one would get "your turn" every day for as long as it lasts. After three in
// a row about this connection's daily questions with no answer of any kind
// from them here, the rest go unsent until they answer something again. The
// app itself still shows what is waiting. Kinds, ids and times only; answer
// text is never read. Null when it could not be worked out.
async function goneQuiet(
  admin: Admin,
  input: { userId: string; instanceId: string; connectionId: string },
): Promise<boolean | null> {
  const [instance, lastAnswer] = await Promise.all([
    admin.from("prompt_instances").select("kind").eq("id", input.instanceId).maybeSingle(),
    admin
      .from("prompt_responses")
      .select("submitted_at, prompt_instances!inner(connection_id)")
      .eq("user_id", input.userId)
      .eq("prompt_instances.connection_id", input.connectionId)
      .order("submitted_at", { ascending: false })
      .limit(1),
  ]);
  if (instance.error || lastAnswer.error) return null;
  // The first set, quizzes and challenges are rare and keep their one email.
  if (instance.data?.kind !== "daily") return false;

  const answers = (lastAnswer.data ?? []) as unknown as { submitted_at: string }[];
  let log = admin
    .from("notification_log")
    .select("instance_id, prompt_instances!inner(connection_id, kind)")
    .eq("user_id", input.userId)
    .eq("kind", "your_turn")
    .eq("prompt_instances.connection_id", input.connectionId)
    .eq("prompt_instances.kind", "daily");
  if (answers[0]) log = log.gt("sent_at", answers[0].submitted_at);
  const { data, error } = await log.limit(MAX_UNANSWERED_TURNS);
  if (error) return null;
  return (data ?? []).length >= MAX_UNANSWERED_TURNS;
}

// Send one notification to one user about one instance, exactly once, on
// every channel that is set up (email and/or web push). The once-only claim
// covers the event, not the channel. Returns what happened so cron can
// report counts; never throws.
export type NotifyOutcome =
  | "sent"
  | "skipped_pref"
  | "skipped_dup"
  | "skipped_quiet"
  | "skipped_config"
  | "failed";

export async function notifyUser(input: {
  admin?: Admin;
  userId: string;
  instanceId: string;
  connectionId: string;
  kind: NotificationKind;
  themName: string | null;
  questionText?: string | null;
  // false for cron callers: they retry every hour and report a missing
  // channel once per tick, so a skip must not write a row per candidate.
  recordConfigSkip?: boolean;
}): Promise<NotifyOutcome> {
  const admin = input.admin ?? createAdminClient();
  const secret = notifySecret();
  const emailOn = emailReady();
  const vapid = vapidFromEnv();
  const configSkip = async (): Promise<NotifyOutcome> => {
    if (input.recordConfigSkip !== false) {
      await noteConfigSkip({ kind: input.kind, target: input.instanceId });
    }
    return "skipped_config";
  };
  if (!emailOn && !vapid) return configSkip();

  try {
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("preferences")
      .eq("id", input.userId)
      .maybeSingle();
    // A failed read must not be mistaken for "no preferences set": that
    // would email someone who switched this notification off.
    if (profileError) {
      console.error("[notify] preferences read failed", profileError.code ?? "");
      return "failed";
    }
    const prefs = parseNotificationPrefs(profile?.preferences);
    if (!prefs[PREF_FOR_KIND[input.kind]]) return "skipped_pref";

    // Push-only setup and this person has no device: nothing to send, and
    // no claim, so a later device or email setup still gets the next event.
    const pushOn = !!vapid && (await hasPushDevice(admin, input.userId));
    if (!emailOn && !pushOn) return configSkip();

    const quiet = input.kind === "your_turn" ? await goneQuiet(admin, input) : false;
    if (quiet === null) {
      console.error("[notify] quiet check failed", input.kind);
      return "failed"; // unclaimed, so the hourly sweep tries again
    }

    // Claim first; a conflict means this exact notification already went out.
    const { data: claimed, error: claimError } = await admin
      .from("notification_log")
      .insert({
        instance_id: input.instanceId,
        user_id: input.userId,
        kind: input.kind,
      })
      .select("instance_id");
    if (claimError) {
      if (claimError.code === UNIQUE_VIOLATION) return "skipped_dup";
      // Anything else (a kind the table's check constraint doesn't know yet,
      // a deleted instance, the database being unreachable) is a failure,
      // not a duplicate. Reporting it as one would hide a notification that
      // never went out.
      console.error("[notify] claim failed", input.kind, claimError.code ?? "");
      return "failed";
    }
    if (!claimed || claimed.length === 0) return "skipped_dup";
    // Marked as handled but not sent. The marker keeps everything that reads
    // the log exactly as it was (the hourly sweep doesn't pick this up or
    // send it late, reminders keep their timing); only the message is gone.
    if (quiet) return "skipped_quiet";

    // From here on, if no channel confirms delivery the claim is released so
    // a later trigger can retry. A send that times out after the provider
    // accepted it is the one at-least-once case; a rare duplicate beats a
    // silently lost notification.
    const release = () =>
      admin
        .from("notification_log")
        .delete()
        .eq("instance_id", input.instanceId)
        .eq("user_id", input.userId)
        .eq("kind", input.kind);

    const site = siteUrl();
    // About the pair rather than one set: open the connection, which leads
    // with today's single question.
    const path =
      input.kind === "partner_joined" ||
      input.kind === "first_question" ||
      input.kind === "first_question_reminder" ||
      input.kind === "invite_waiting"
        ? `/connections/${input.connectionId}`
        : `/connections/${input.connectionId}/prompts/${input.instanceId}`;
    // About the invite: open the share buttons.
    const hash = input.kind === "invite_waiting" ? "#invite" : "";

    let emailed = false;
    let pushed = 0;
    try {
      if (emailOn && secret) {
        const to = await recipientEmail(admin, input.userId);
        if (to) {
          const unsub = unsubscribeUrl(site, input.userId, secret);
          const email = buildNotificationEmail({
            kind: input.kind,
            themName: input.themName,
            questionText: input.questionText ?? null,
            instanceUrl: `${site}${path}?${lifecycleTags(input.kind)}${hash}`,
            unsubscribeUrl: unsub,
          });
          const result = await sendEmail({
            to,
            ...email,
            unsubscribeUrl: unsub,
            idempotencyKey: `notify/${input.kind}/${input.instanceId}/${input.userId}`,
          });
          emailed = result.sent;
        } else {
          console.error("[notify] no address for recipient", input.kind);
        }
      }
      if (pushOn && vapid) {
        const copy = buildPushCopy(input.kind, input.themName, input.instanceId);
        pushed = await pushToUser(admin, input.userId, vapid, { ...copy, url: `${path}${hash}` });
      }
    } catch (err) {
      if (!emailed && pushed === 0) await release();
      throw err;
    }
    if (!emailed && pushed === 0) {
      await release();
      console.error("[notify] no channel delivered", input.kind);
      return "failed";
    }
    // PII-minimal audit: kind, instance and channels only.
    if (emailed) {
      await logAudit(input.userId, "notify.email", input.instanceId, { kind: input.kind });
    }
    if (pushed > 0) {
      await logAudit(input.userId, "notify.push", input.instanceId, {
        kind: input.kind,
        devices: pushed,
      });
    }
    return "sent";
  } catch (err) {
    console.error("[notify] notifyUser failed", err);
    return "failed";
  }
}

// Someone who left a connection hears nothing more about it. The hourly jobs
// already pick live connections only (SQL); this is the same rule for the
// notifications sent straight after an action. A failed read counts as not
// live: the hourly sweep retries a missed "your turn" or reveal, while an
// email to someone who left cannot be taken back.
async function connectionIsLive(admin: Admin, connectionId: string): Promise<boolean> {
  const { data, error } = await admin
    .from("connections")
    .select("status")
    .eq("id", connectionId)
    .maybeSingle();
  if (error) {
    console.error("[notify] connection read failed", error.code ?? "");
    return false;
  }
  return !!data && !isClosedConnection(data.status);
}

// After a member submits: tell the other member it's their turn, or that the
// reveal is open. `actorUserId` is the submitter (already authenticated and a
// member, or the RLS upsert would have failed).
export async function notifyOtherMembersAfterSubmit(input: {
  actorUserId: string;
  instanceId: string;
  connectionId: string;
  revealed: boolean;
}): Promise<void> {
  if (!notificationsConfigured()) {
    await noteConfigSkip({
      kind: input.revealed ? "revealed" : "your_turn",
      target: input.instanceId,
    });
    return;
  }
  const admin = createAdminClient();
  try {
    if (!(await connectionIsLive(admin, input.connectionId))) return;
    const { data: members } = await admin
      .from("connection_members")
      .select("user_id")
      .eq("connection_id", input.connectionId)
      .not("joined_at", "is", null);
    const others = (members ?? [])
      .map((m) => m.user_id)
      .filter((uid) => uid !== input.actorUserId);
    if (others.length === 0) return;

    const { data: actor } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", input.actorUserId)
      .maybeSingle();
    const actorName = actor?.display_name?.trim() || null;

    for (const uid of others) {
      await notifyUser({
        admin,
        userId: uid,
        instanceId: input.instanceId,
        connectionId: input.connectionId,
        kind: input.revealed ? "revealed" : "your_turn",
        themName: actorName,
      });
    }
  } catch (err) {
    console.error("[notify] after-submit failed", err);
  }
}

// After an invite is accepted: tell the other member(s) their person is in.
// `joinerUserId` just joined (the RPC succeeded, so membership is real).
// Logged against the onboarding instance; silently skipped if it isn't there.
export async function notifyPartnerJoined(input: {
  joinerUserId: string;
  connectionId: string;
}): Promise<void> {
  if (!notificationsConfigured()) {
    await noteConfigSkip({ kind: "partner_joined", target: input.connectionId });
    return;
  }
  const admin = createAdminClient();
  try {
    const { data: onboarding } = await admin
      .from("prompt_instances")
      .select("id")
      .eq("connection_id", input.connectionId)
      .eq("kind", "onboarding")
      .maybeSingle();
    if (!onboarding) return;

    const { data: members } = await admin
      .from("connection_members")
      .select("user_id")
      .eq("connection_id", input.connectionId)
      .not("joined_at", "is", null);
    const others = (members ?? [])
      .map((m) => m.user_id)
      .filter((uid) => uid !== input.joinerUserId);
    if (others.length === 0) return;

    const { data: joiner } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", input.joinerUserId)
      .maybeSingle();
    const joinerName = joiner?.display_name?.trim() || null;

    for (const uid of others) {
      await notifyUser({
        admin,
        userId: uid,
        instanceId: onboarding.id,
        connectionId: input.connectionId,
        kind: "partner_joined",
        themName: joinerName,
      });
    }
  } catch (err) {
    console.error("[notify] partner-joined failed", err);
  }
}

// After a discussion post: tell the other member(s), once per instance per
// recipient (the once-only key), never including the message.
export async function notifyDiscussionReply(input: {
  authorUserId: string;
  instanceId: string;
  connectionId: string;
}): Promise<void> {
  if (!notificationsConfigured()) {
    await noteConfigSkip({ kind: "discussion_reply", target: input.instanceId });
    return;
  }
  const admin = createAdminClient();
  try {
    if (!(await connectionIsLive(admin, input.connectionId))) return;
    const { data: members } = await admin
      .from("connection_members")
      .select("user_id")
      .eq("connection_id", input.connectionId)
      .not("joined_at", "is", null);
    const others = (members ?? [])
      .map((m) => m.user_id)
      .filter((uid) => uid !== input.authorUserId);
    if (others.length === 0) return;

    const { data: author } = await admin
      .from("profiles")
      .select("display_name")
      .eq("id", input.authorUserId)
      .maybeSingle();
    const authorName = author?.display_name?.trim() || null;

    for (const uid of others) {
      await notifyUser({
        admin,
        userId: uid,
        instanceId: input.instanceId,
        connectionId: input.connectionId,
        kind: "discussion_reply",
        themName: authorName,
      });
    }
  } catch (err) {
    console.error("[notify] discussion-reply failed", err);
  }
}
