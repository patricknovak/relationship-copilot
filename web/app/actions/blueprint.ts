"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildRedactor } from "@/lib/redact";
import { assessSafety } from "@/lib/safetyClassifier";
import { logAudit } from "@/lib/audit";
import { isClosedConnection } from "@/lib/connectionStatus";
import { aiEnabled, grokChat, grokModel } from "@/lib/grok";
import { claimFreeBlueprint, releaseFreeBlueprint } from "@/lib/freeBlueprint";
import {
  blueprintSystemPrompt,
  blueprintUserPrompt,
  finalizeBlueprint,
  intakeFromProfile,
  MAX_RECENT_FOR_BLUEPRINT,
  type BlueprintIntake,
  type BlueprintQa,
} from "@/lib/blueprint";
import {
  claimInsightSlot,
  finalizeInsightClaim,
  isPendingInsightPayload,
  overDailyInsightCap,
  releaseInsightClaim,
} from "@/lib/insightRateLimit";
import type { PromptQuestion, Json } from "@/lib/database.types";

const BLUEPRINT_GAP_MS = 10 * 60 * 1000; // one generation per connection per 10 minutes
// Each generation is up to four model calls over as much as the pair has
// written, so regenerating is also bounded per day, not only per 10 minutes.
const BLUEPRINT_DAILY_MAX = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

// Generate the AI Relationship Blueprint. Premium connections generate and
// regenerate; every other connection gets one free Blueprint, ever (0043),
// claimed only after the membership and reveal checks below and given back
// if no Blueprint comes out of it. Entitlement is checked here as well as in
// the UI. Safety detection runs regardless and is never paywalled: a
// high-severity signal withholds the AI analysis and surfaces support
// instead, logging a safety_event for review.
export async function generateBlueprint(connectionId: string) {
  // Predictable failures redirect back with a message the page renders as a
  // banner — throwing would replace the page with the generic error boundary.
  const back = (code: string): never =>
    redirect(`/connections/${connectionId}/blueprint?error=${code}`);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/connections/${connectionId}/blueprint`);

  const { data: conn } = await supabase
    .from("connections")
    .select("id, type, status")
    .eq("id", connectionId)
    .maybeSingle();
  if (!conn) redirect("/connections");

  // Someone left (or was removed): nothing they wrote is sent to the AI
  // provider any more. The weekly digest has the same rule. A Blueprint that
  // already exists stays readable.
  if (isClosedConnection(conn.status)) back("closed");

  // The AI provider must be switched on here (production requires the
  // no-training attestation, lib/grok.ts). Checked first so nobody spends
  // their free Blueprint, or a Premium click, on a call that cannot run.
  if (!aiEnabled()) back("aioff");

  // --- entitlement: Premium covers the connection (either member's plan
  // unlocks the shared Blueprint); otherwise the free one, claimed below. ---
  const { data: isPremium } = await supabase.rpc("connection_has_premium", {
    p_conn: connectionId,
  });

  // Need a revealed onboarding instance so both answers are readable.
  const { data: instance } = await supabase
    .from("prompt_instances")
    .select("id, questions, status")
    .eq("connection_id", connectionId)
    .eq("kind", "onboarding")
    .maybeSingle();
  if (!instance || instance.status !== "revealed") back("notready");

  const { data: responses } = await supabase
    .from("prompt_responses")
    .select("user_id, answers")
    .eq("instance_id", instance!.id);
  if (!responses || responses.length < 2) back("notready");

  // Daily ceiling per connection, read under the member's own session
  // (members can read their connection's insights). Checked before anything
  // is claimed or sent.
  const { data: todays } = await supabase
    .from("relationship_insights")
    .select("payload, generated_at")
    .eq("connection_id", connectionId)
    .eq("kind", "blueprint")
    .gte("generated_at", new Date(Date.now() - DAY_MS).toISOString());
  if (overDailyInsightCap(todays ?? [], BLUEPRINT_DAILY_MAX)) back("daily");

  // Membership is proven (RLS read of the connection and both responses)
  // and the first set is revealed, so the service role may now claim the
  // connection's one free Blueprint. The primary key makes it once-only.
  const admin = createAdminClient();
  let usedFree = false;
  if (!isPremium) {
    const claim = await claimFreeBlueprint(admin, connectionId, user.id);
    if (claim === "claimed") {
      usedFree = true;
      await logAudit(user.id, "blueprint.free_claim", connectionId);
    } else if (claim === "used") {
      // A claim with no Blueprint behind it is left over from a request that
      // died mid-generation (the platform killed it before it could give the
      // claim back). The pair never got their free Blueprint, so let this
      // attempt through on the existing claim. usedFree stays false: this
      // attempt neither owns the claim nor may release it (another request
      // may be generating on it right now; the slot claim below settles that).
      const { data: existing } = await supabase
        .from("relationship_insights")
        .select("payload")
        .eq("connection_id", connectionId)
        .eq("kind", "blueprint");
      if (hasRealBlueprint(existing ?? [])) back("premium");
      await logAudit(user.id, "blueprint.free_claim_recovered", connectionId);
    } else {
      back("premium");
    }
  }
  // Every exit below that does not produce a Blueprint gives the free one back.
  const giveBackFree = async () => {
    if (usedFree) await releaseFreeBlueprint(admin, connectionId);
  };

  // Atomic rate limit after readiness: insert a claim row first, then verify
  // we are the only generation inside the gap (insert-then-verify).
  const slot = await claimInsightSlot(
    admin,
    connectionId,
    "blueprint",
    BLUEPRINT_GAP_MS,
  );
  if (!slot.ok) {
    await giveBackFree();
    back("ratelimit");
  }
  // slot.ok is true here; redirect()/back is typed loosely under tsc.
  const claimId = slot.ok ? slot.claim.id : "";
  if (!claimId) back("ratelimit");

  // Sorted so which participant is P1 is stable across regenerations.
  const ids = responses!.map((r) => r.user_id).sort();
  const { data: profiles } = await supabase
    .from("partner_profiles")
    .select("id, display_name")
    .in("id", ids);
  const nameFor = (uid: string) =>
    profiles?.find((p) => p.id === uid)?.display_name ?? "";

  const [m1, m2] = ids;
  const redactor = buildRedactor([nameFor(m1), nameFor(m2)]);
  const questions = instance!.questions as PromptQuestion[];
  const a1 = (responses!.find((r) => r.user_id === m1)?.answers ?? {}) as Record<string, string>;
  const a2 = (responses!.find((r) => r.user_id === m2)?.answers ?? {}) as Record<string, string>;

  // Recent revealed dailies (both answers visible under RLS by definition of
  // "revealed"), so the Blueprint reflects the present, not just the start.
  const { data: recentInstances } = await supabase
    .from("prompt_instances")
    .select("id, questions, revealed_at")
    .eq("connection_id", connectionId)
    .eq("kind", "daily")
    .eq("status", "revealed")
    .order("revealed_at", { ascending: false })
    .limit(MAX_RECENT_FOR_BLUEPRINT);
  const recentIds = (recentInstances ?? []).map((i) => i.id);
  const { data: recentResponses } = recentIds.length
    ? await supabase
        .from("prompt_responses")
        .select("instance_id, user_id, answers")
        .in("instance_id", recentIds)
    : { data: [] as { instance_id: string; user_id: string; answers: unknown }[] };
  const recentRaw: string[] = [];
  const recentQa: BlueprintQa[] = [];
  for (const inst of [...(recentInstances ?? [])].reverse()) {
    const r1 = (recentResponses ?? []).find((r) => r.instance_id === inst.id && r.user_id === m1);
    const r2 = (recentResponses ?? []).find((r) => r.instance_id === inst.id && r.user_id === m2);
    if (!r1 || !r2) continue;
    const b1 = (r1.answers ?? {}) as Record<string, string>;
    const b2 = (r2.answers ?? {}) as Record<string, string>;
    for (const q of inst.questions as PromptQuestion[]) {
      recentRaw.push(`${b1[q.id] ?? ""} ${b2[q.id] ?? ""}`);
      recentQa.push({
        question: q.text,
        p1: redactor.redact(b1[q.id] ?? ""),
        p2: redactor.redact(b2[q.id] ?? ""),
        date: inst.revealed_at ? inst.revealed_at.slice(0, 10) : null,
      });
    }
  }

  // Opt-in profile reflections (roadmap 13, migration 0037). Intake is
  // private to its owner under RLS, so it is read with the service role, and
  // only for members of THIS connection who chose to include it, after the
  // membership (RLS read of the connection and responses), premium and reveal
  // checks above. It is never displayed; it is redacted below like answers.
  const { data: consents } = await supabase
    .from("blueprint_intake_consent")
    .select("user_id")
    .eq("connection_id", connectionId);
  const sharing = ids.filter((uid) => (consents ?? []).some((c) => c.user_id === uid));
  const intakeRaw: Record<string, BlueprintIntake | null> = {};
  if (sharing.length > 0) {
    const { data: intakeRows } = await admin
      .from("profiles")
      .select("id, intake")
      .in("id", sharing);
    for (const row of intakeRows ?? []) intakeRaw[row.id] = intakeFromProfile(row.intake);
    await logAudit(user.id, "blueprint.intake_included", connectionId, {
      members: Object.values(intakeRaw).filter(Boolean).length,
    });
  }
  // Safety assessment: regex fast path runs on the RAW text; the model-backed
  // classifier (which catches paraphrase) sees only redacted text and can
  // raise severity but never lower it. Model failure degrades to regex-only.
  const rawAll = [
    ...questions.map((q) => `${a1[q.id] ?? ""} ${a2[q.id] ?? ""}`),
    ...recentRaw,
  ].join("\n");

  // Each person's reflections are screened on their own. A high-severity
  // signal drops that person's reflections from the prompt and is logged for
  // review under its author, but never withholds the shared Blueprint: that
  // would let the other member learn that something written in private was
  // flagged. (Shared answers keep the existing withhold-and-support path.)
  // All screens run together, so the wait is one classifier call, not three.
  const intakeIds = Object.keys(intakeRaw).filter((uid) => intakeRaw[uid]);
  const [signal, ...intakeSignals] = await Promise.all([
    assessSafety(rawAll, redactor.redact),
    ...intakeIds.map((uid) =>
      assessSafety(`${intakeRaw[uid]?.goals ?? ""}\n${intakeRaw[uid]?.values ?? ""}`, redactor.redact),
    ),
  ]);
  for (const [i, uid] of intakeIds.entries()) {
    const own = intakeSignals[i];
    if (own.severity === "high") {
      intakeRaw[uid] = null;
      await admin.from("safety_events").insert({
        user_id: uid,
        category: own.categories[0] ?? "abuse",
        surfaced_resources: {
          categories: own.categories,
          source: "blueprint_intake",
          surfaced: false,
        } as Json,
      });
    }
  }
  const redactIntake = (x: BlueprintIntake | null | undefined): BlueprintIntake | null =>
    x
      ? {
          goals: x.goals ? redactor.redact(x.goals) : undefined,
          values: x.values ? redactor.redact(x.values) : undefined,
          attachmentStyle: x.attachmentStyle,
        }
      : null;

  // High severity → withhold AI analysis, surface support, log for review.
  if (signal.severity === "high") {
    await admin.from("safety_events").insert({
      user_id: user.id,
      category: signal.categories[0] ?? "abuse",
      surfaced_resources: { categories: signal.categories, source: "shared_answers" } as Json,
    });
    await finalizeInsightClaim(admin, claimId, {
      summary: "Support resources",
      // Both people can read this row, so it says only that support is shown.
      // The detail for review is in the safety event above.
      payload: { safety: true } as Json,
      safety_flags: { severity: "high" } as Json,
    });
    await logAudit(user.id, "blueprint.withheld_safety", connectionId);
    // Support was shown instead of a Blueprint, so the free one is not spent.
    await giveBackFree();
    revalidatePath(`/connections/${connectionId}/blueprint`);
    redirect(`/connections/${connectionId}/blueprint`);
  }

  const qa = questions.map((q) => ({
    question: q.text,
    p1: redactor.redact(a1[q.id] ?? ""),
    p2: redactor.redact(a2[q.id] ?? ""),
  }));

  let bp;
  try {
    const content = await grokChat(
      [
        blueprintSystemPrompt(),
        blueprintUserPrompt(conn!.type, qa, recentQa, {
          p1: redactIntake(intakeRaw[m1]),
          p2: redactIntake(intakeRaw[m2]),
        }),
      ],
      { json: true },
    );
    // Names go back in only here, after the output checks, and only into
    // our own database.
    const result = finalizeBlueprint(content, [nameFor(m1), nameFor(m2)]);
    if (!result.ok) {
      // The reason is a fixed label, never model or user text.
      await logAudit(user.id, "blueprint.output_rejected", connectionId, { reason: result.reason });
      throw new Error("blueprint output rejected");
    }
    bp = result.blueprint;
  } catch {
    await releaseInsightClaim(admin, claimId);
    await giveBackFree();
    back("ai");
    return; // unreachable — for control-flow analysis
  }

  await finalizeInsightClaim(admin, claimId, {
    summary: bp.reflection.slice(0, 200),
    payload: bp as unknown as Json,
    model: grokModel(),
    safety_flags: { severity: signal.severity } as Json,
  });
  await logAudit(user.id, "blueprint.generate", connectionId, { free: usedFree });

  revalidatePath(`/connections/${connectionId}/blueprint`);
  revalidatePath(`/connections/${connectionId}`);
  // Land on a clean URL (drops any stale ?error= from a previous attempt).
  redirect(`/connections/${connectionId}/blueprint`);
}

/** A finished Blueprint (not an in-flight claim, not a support card). */
function hasRealBlueprint(rows: { payload: unknown }[]): boolean {
  return rows.some((r) => {
    if (isPendingInsightPayload(r.payload)) return false;
    const p = r.payload as { safety?: unknown } | null;
    return !!p && typeof p === "object" && !p.safety;
  });
}

// Include (or stop including) your own private profile reflections in this
// connection's Blueprint. RLS (0037) lets you write only your own row, and
// only for a connection you're in. Revoking affects future Blueprints only.
export async function setBlueprintIntakeConsent(connectionId: string, formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/login?next=/connections/${connectionId}/blueprint`);

  const share = formData.get("share") === "on";
  const { error } = share
    ? await supabase
        .from("blueprint_intake_consent")
        .upsert(
          { connection_id: connectionId, user_id: user.id },
          { onConflict: "connection_id,user_id", ignoreDuplicates: true },
        )
    : await supabase
        .from("blueprint_intake_consent")
        .delete()
        .eq("connection_id", connectionId)
        .eq("user_id", user.id);
  if (error) redirect(`/connections/${connectionId}/blueprint?error=consent`);

  await logAudit(user.id, share ? "blueprint.intake_consent" : "blueprint.intake_revoke", connectionId);
  revalidatePath(`/connections/${connectionId}/blueprint`);
  redirect(`/connections/${connectionId}/blueprint?notice=${share ? "intake-on" : "intake-off"}`);
}
