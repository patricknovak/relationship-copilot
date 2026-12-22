"use server";

import { randomBytes } from "crypto";
import { INVITE_CODE_LENGTH, inviteExpired } from "@/lib/invite";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { isValidTimeZone } from "@/lib/dailyState";
import { after } from "next/server";
import { notifyPartnerJoined } from "@/lib/notify";
import {
  CONNECTION_TYPES,
  FREE_CONNECTION_CAP,
} from "@/lib/relationships";
import type { ConnectionType } from "@/lib/database.types";
import { ensureOnboardingInstance } from "@/lib/onboarding";
import { firstStepPath } from "@/lib/firstStep";
import { normalizeInviteNote } from "@/lib/inviteNote";
import { readRequestAnalyticsConsent } from "@/lib/analyticsConsent.server";
import {
  parseQuestionsListParam,
  questionsStartPath,
} from "@/lib/questionsCta";
import {
  INVITE_SENT,
  PARTNER_JOINED,
  scheduleInviteSent,
  schedulePartnerJoined,
  shouldTrackFunnelStep,
  type FunnelStep,
} from "@/lib/ga4";

type SupabaseServer = Awaited<ReturnType<typeof createClient>>;

// Once-only funnel claim + GA4 schedule. Failures never break invite/join —
// same swallow-and-log pattern as the first-reveal claim in prompts.ts.
// MP send uses this request's analytics consent cookie (unknown → no send).
async function claimAndTrackFunnelStep(
  supabase: SupabaseServer,
  connectionId: string,
  step: FunnelStep,
  userId: string,
): Promise<void> {
  try {
    const { data: claimed, error } = await supabase.rpc("claim_funnel_step", {
      p_connection_id: connectionId,
      p_step: step,
    });
    if (error) {
      console.error("[ga4] claim_funnel_step failed", error.message);
      return;
    }
    if (shouldTrackFunnelStep(claimed === true)) {
      const analyticsConsent = await readRequestAnalyticsConsent();
      const identity = { userId, analyticsConsent };
      if (step === INVITE_SENT) scheduleInviteSent(identity);
      else if (step === PARTNER_JOINED) schedulePartnerJoined(identity);
    }
  } catch (err) {
    console.error("[ga4] claim_funnel_step failed", err);
  }
}

// 12 characters from a 32-symbol alphabet without 0/O/1/I: 60 bits, and no
// modulo bias since 256 = 8 * 32. Matches regenerate_invite (migration 0040).
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newInviteCode(): string {
  return Array.from(randomBytes(INVITE_CODE_LENGTH), (b) => INVITE_ALPHABET[b % 32]).join("");
}

// Create a connection, add the creator as a member, and hand back an invite
// link. Free users are capped; premium is unlimited.
export async function createConnection(formData: FormData) {
  // Predictable failures (plan cap, validation) go back to the form as a
  // banner instead of crashing into the generic error boundary.
  const type = String(formData.get("type") || "") as ConnectionType;
  const listSlug = parseQuestionsListParam(String(formData.get("list") || ""));
  const startPath = listSlug
    ? questionsStartPath(listSlug)
    : `/connections/new?type=${encodeURIComponent(type)}`;
  if (!CONNECTION_TYPES.some((t) => t.value === type)) {
    redirect("/connections/new?error=type");
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(startPath)}`);
  }

  const { data: isPremium } = await supabase.rpc("has_premium", {
    uid: user.id,
  });
  if (!isPremium) {
    // Only live connections count toward the cap — leaving one archives it,
    // and an archived space must not block starting a new one forever. RLS
    // scopes this read to the caller's own connections.
    const { count } = await supabase
      .from("connections")
      .select("id", { count: "exact", head: true })
      .neq("status", "archived");
    if ((count ?? 0) >= FREE_CONNECTION_CAP) {
      redirect(
        listSlug
          ? `${questionsStartPath(listSlug)}&error=cap`
          : "/connections/new?error=cap",
      );
    }
  }

  // Someone who came straight here from "Invite your person" has no name yet,
  // and the invite would open with a stranger's "You've been invited". The
  // form asks for it then; if this save fails the connection page asks again.
  const displayName = String(formData.get("display_name") || "").trim().slice(0, 80);
  if (displayName) {
    await supabase
      .from("profiles")
      .update({ display_name: displayName })
      .eq("id", user.id);
  }

  // Creator membership is attached by a DB trigger; clients cannot insert
  // into connection_members directly. Invite expiry is set server-side.
  // The creator's browser zone sets the daily-question day boundary for this
  // connection (migration 0025); anything unknown falls back to UTC.
  const tzRaw = String(formData.get("timezone") || "");
  const timezone = isValidTimeZone(tzRaw) ? tzRaw : "UTC";

  const { data: conn, error } = await supabase
    .from("connections")
    .insert({ type, created_by: user.id, invite_code: newInviteCode(), timezone })
    .select("id")
    .single();
  if (error || !conn) {
    redirect(
      listSlug
        ? `${questionsStartPath(listSlug)}&error=save`
        : "/connections/new?error=save",
    );
  }

  await logAudit(user.id, "connection.create", conn.id);
  revalidatePath("/connections");
  // Land on the invite step so sharing is one scroll away. Carry list= so
  // the invite card can reference the public question list title.
  const inviteQs = listSlug ? `?list=${encodeURIComponent(listSlug)}` : "";
  redirect(`/connections/${conn.id}${inviteQs}#invite`);
}

// Leave a connection — archives it (reversible-friendly, and required for the
// teen-revocable parent–teen track). RLS allows members to update.
// Adopt the browser's zone for a connection still on the UTC default. Any
// member may do this (RLS update policy; the column isn't guarded), and it
// only ever moves a connection off UTC, never between real zones.
export async function setConnectionTimezone(
  connectionId: string,
  timezone: string,
): Promise<{ updated: boolean }> {
  if (!connectionId || !isValidTimeZone(timezone) || timezone === "UTC") {
    return { updated: false };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { updated: false };

  const { data: updated } = await supabase
    .from("connections")
    .update({ timezone })
    .eq("id", connectionId)
    .eq("timezone", "UTC")
    .select("id");
  return { updated: !!updated && updated.length > 0 };
}

export async function leaveConnection(connectionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // Status-only: the 0014 column guard rejects client writes to invite_code,
  // and accept_invite already refuses archived connections, so any still-open
  // link dies with the archive without touching the code here.
  const { error } = await supabase
    .from("connections")
    .update({ status: "archived" })
    .eq("id", connectionId);
  if (error) throw new Error(error.message);

  await logAudit(user.id, "connection.archive", connectionId);
  revalidatePath("/connections");
  redirect("/connections");
}

// Accept an invite via the SECURITY DEFINER RPC, then land on the connection.
// Returns a friendly error instead of throwing so the invite page can render
// it inline (this action is auto-fired on arrival, not just button-clicked).
export async function acceptInvite(
  code: string,
): Promise<{ error: string } | never> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/invite/${code}`);

  const { data, error } = await supabase.rpc("accept_invite", {
    p_code: code,
  });
  if (error) {
    const msg = error.message.includes("cannot accept your own invite")
      ? "This is your own invite link — send it to the person you want to connect with."
      : error.message.includes("invalid or expired invite")
        ? "This invite has already been used or has expired. Ask for a fresh link."
        : error.message.includes("connection is full")
          ? "This connection already has two people."
          : error.message.includes("already a member")
            ? "You're already in this connection."
            : "Something went wrong on our end — tap Try again in a moment.";
    return { error: msg };
  }

  await logAudit(user.id, "connection.join", data);

  // Funnel: partner_joined once both people are in. Claim failure must not
  // break the join (covers AutoAcceptInvite). See docs/ga4-first-mutual-reveal.md.
  await claimAndTrackFunnelStep(supabase, data, PARTNER_JOINED, user.id);

  // Create the onboarding set as soon as the second person joins so the
  // both-joined state can show the real question count. Failure must not
  // break the join — Start answering remains the fallback.
  try {
    await ensureOnboardingInstance(supabase, data);
  } catch (err) {
    console.error("ensureOnboardingInstance after join failed", data, err);
  }

  // Tell the inviter their person is in. Runs after the response; honours
  // their "your turn" preference; once per connection via notification_log.
  after(() => notifyPartnerJoined({ joinerUserId: user.id, connectionId: data }));

  revalidatePath("/connections");
  // Straight to the shortest way to a first reveal: one question, already
  // answered by the inviter when there is one. Failure must not break the
  // join either; the connection page leads with today's question.
  let landing = `/connections/${data}`;
  try {
    landing = await firstStepPath(supabase, data);
  } catch (err) {
    console.error("firstStepPath after join failed", data, err);
  }
  redirect(landing);
}

// Mint a fresh single-use invite link (invites expire after 14 days). Runs
// through a SECURITY DEFINER RPC because clients cannot write invite columns.
export async function regenerateInvite(connectionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/connections/${connectionId}`);

  const { error } = await supabase.rpc("regenerate_invite", {
    p_conn: connectionId,
  });
  if (error) {
    redirect(`/connections/${connectionId}?notice=linkfailed`);
  }

  await logAudit(user.id, "connection.invite_regenerate", connectionId);
  revalidatePath(`/connections/${connectionId}`);
  redirect(`/connections/${connectionId}?notice=newlink`);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Email an invite. For a new address this uses Supabase's admin invite, which
// creates the account and emails a sign-in link through our configured SMTP —
// the invitee clicks once, is signed in, and lands on the invite page where
// the join completes automatically. Existing accounts can't be invited this
// way (Supabase rejects re-inviting a registered email), so we tell the
// inviter to share the link directly instead.
// Save (or clear) the creator's personal note on a pending invite. RLS
// (migration 0035) limits this to the connection's creator while pending.
export async function setInviteNote(connectionId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/connections/${connectionId}`);

  const result = normalizeInviteNote(formData.get("note"));
  if ("error" in result) {
    redirect(
      `/connections/${connectionId}?notice=${result.error === "link" ? "note-link" : "note-long"}#invite`,
    );
  }

  const { error } = result.note
    ? await supabase.from("invite_notes").upsert(
        {
          connection_id: connectionId,
          author_id: user.id,
          note: result.note,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "connection_id" },
      )
    : await supabase.from("invite_notes").delete().eq("connection_id", connectionId);
  if (error) redirect(`/connections/${connectionId}?notice=note-failed#invite`);

  revalidatePath(`/connections/${connectionId}`);
  redirect(`/connections/${connectionId}?notice=${result.note ? "note-saved" : "note-cleared"}#invite`);
}

export async function sendEmailInvite(
  connectionId: string,
  email: string,
): Promise<{ status: "sent" | "existing" } | { error: string }> {
  const address = email.trim().toLowerCase();
  if (!EMAIL_RE.test(address)) {
    return { error: "That doesn't look like an email address." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (address === user.email?.toLowerCase()) {
    return { error: "That's your own email — enter the other person's." };
  }

  // RLS scopes this read to connections the caller belongs to, so a non-member
  // simply finds nothing. The invite must still be open (code unburned).
  const { data: conn } = await supabase
    .from("connections")
    .select("id, invite_code, invite_expires_at, status")
    .eq("id", connectionId)
    .maybeSingle();
  if (!conn?.invite_code || conn.status === "archived" || conn.status === "blocked") {
    return { error: "This connection is no longer accepting invites." };
  }
  // An expired code still sits on the row; emailing it would send a link
  // the join would refuse.
  if (inviteExpired(conn.invite_expires_at)) {
    return {
      error: "This invite link has expired. Tap \"Get a new link\" first, then send it.",
    };
  }

  // Rate limit invite email (creates accounts via admin API). Users can read
  // their own audit_log; count recent attempts and stop before spam volume.
  // "Already has an account" answers count too: uncounted, they were a free,
  // unlimited way to test whether any address is registered here.
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentInvites } = await supabase
    .from("audit_log")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .in("action", ["connection.invite_email", "connection.invite_email_existing"])
    .gte("created_at", since);
  if ((recentInvites ?? 0) >= 10) {
    return {
      error:
        "You've sent quite a few invite emails recently — try sharing the link instead, or wait an hour.",
    };
  }

  // Inviter display name only — never relationship type. Empty when unset so
  // the email template falls back to "Someone you know".
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle();
  const inviterName = profile?.display_name?.trim() ?? "";

  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "";
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { error } = await createAdminClient().auth.admin.inviteUserByEmail(
    address,
    {
      redirectTo: `${site}/invite/${conn.invite_code}`,
      data: { inviter_name: inviterName },
    },
  );

  if (error) {
    if (/already.*(registered|exists)/i.test(error.message)) {
      // Counted toward the hourly limit above; no address or domain logged.
      await logAudit(user.id, "connection.invite_email_existing", connectionId);
      return { status: "existing" };
    }
    return { error: "Couldn't send the invite email — try sharing the link instead." };
  }

  // PII-minimal audit: log the domain, not the address.
  await logAudit(user.id, "connection.invite_email", connectionId, {
    email_domain: address.split("@")[1] ?? "",
  });

  // Funnel: invite_sent on successful email invite (not on "existing account").
  // Claim failure must not break the invite response.
  await claimAndTrackFunnelStep(supabase, connectionId, INVITE_SENT, user.id);

  return { status: "sent" };
}

// Fire-and-forget from InvitePanel when Text / WhatsApp / Copy / Share is
// tapped. Marks invite_sent once; never throws into the UI.
export async function markInviteShared(connectionId: string): Promise<void> {
  if (!connectionId) return;
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return;

    // RLS scopes the read — non-members find nothing.
    const { data: conn } = await supabase
      .from("connections")
      .select("id")
      .eq("id", connectionId)
      .maybeSingle();
    if (!conn) return;

    await claimAndTrackFunnelStep(supabase, connectionId, INVITE_SENT, user.id);
  } catch (err) {
    console.error("[ga4] markInviteShared failed", err);
  }
}
