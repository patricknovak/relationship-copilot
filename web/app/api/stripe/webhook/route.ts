import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ENTITLED_STATUSES,
  checkoutEntitlementUserId,
  metadataUserId,
  periodEndIso,
  shouldApplySubscriptionEvent,
} from "@/lib/subscriptionSync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Stripe → subscriptions sync. The service-role client bypasses RLS (the user
// can't write their own entitlement). Signature is verified before any write.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "not configured" }, { status: 500 });
  }
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "no signature" }, { status: 400 });

  const body = await req.text();
  const stripe = getStripe();

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, sig, secret);
  } catch {
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  const admin = createAdminClient();

  // Idempotency: Stripe retries deliveries. Claim the event id first; if it
  // was already processed, acknowledge without re-applying. If processing
  // then fails, the claim is released before we 500 — otherwise Stripe's
  // retry would hit the claim, ack as duplicate, and the entitlement change
  // would be silently dropped forever.
  const { error: claimErr } = await admin
    .from("stripe_events")
    .insert({ id: event.id, type: event.type });
  if (claimErr?.code === "23505") {
    return NextResponse.json({ received: true, duplicate: true });
  }

  try {
    await handleEvent(event, admin, stripe);
  } catch (err) {
    await admin.from("stripe_events").delete().eq("id", event.id);
    console.error("stripe webhook processing failed", event.type, err);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}

async function handleEvent(
  event: Stripe.Event,
  admin: ReturnType<typeof createAdminClient>,
  stripe: Stripe,
) {
  const str = (v: unknown) => (typeof v === "string" ? v : null);

  // Account deletion cancels the subscription and then removes the person,
  // so Stripe's follow-up events can name a user who no longer exists.
  // Writing for them would fail on the foreign key, release the claim and
  // make Stripe retry for days; there is nothing left to update, so ack.
  const accountGone = async (userId: string): Promise<boolean> => {
    const { data, error } = await admin
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle();
    if (error) throw error;
    return !data;
  };

  // The Checkout Session does not carry the billing period, and Stripe sends
  // no customer.subscription.updated for a new subscription until it renews,
  // so the date is read from the subscription itself. It is display only: a
  // failed read must never hold back the Premium someone just paid for.
  const periodEndOf = async (subscriptionId: string): Promise<string | null> => {
    try {
      const sub = await stripe.subscriptions.retrieve(subscriptionId, undefined, {
        timeout: 5_000,
        maxNetworkRetries: 1,
      });
      return periodEndIso(sub);
    } catch (err) {
      console.error("stripe period end lookup failed", err);
      return null;
    }
  };

  // An "updated" event is a snapshot of the moment it was made, and Stripe
  // may deliver it late: a "payment failed" can arrive after the retry that
  // went through. Before taking Premium away, ask what is true now. If Stripe
  // can't be asked, the snapshot stands, as it always did.
  const currentOr = async (snapshot: Stripe.Subscription): Promise<Stripe.Subscription> => {
    try {
      return await stripe.subscriptions.retrieve(snapshot.id, undefined, {
        timeout: 5_000,
        maxNetworkRetries: 1,
      });
    } catch (err) {
      console.error("stripe subscription lookup failed", err);
      return snapshot;
    }
  };

  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object as Stripe.Checkout.Session;
      // Only a paid subscription session our own checkout action created
      // (lib/subscriptionSync.ts); never the buyer-settable
      // client_reference_id. Delayed payment methods get their entitlement
      // from customer.subscription.updated once the subscription is active.
      const userId = checkoutEntitlementUserId(s);
      if (userId && !(await accountGone(userId))) {
        const subscriptionId = str(s.subscription);
        const periodEnd = subscriptionId ? await periodEndOf(subscriptionId) : null;
        const { error } = await admin.from("subscriptions").upsert({
          user_id: userId,
          plan: "premium",
          status: "active",
          stripe_customer_id: str(s.customer),
          stripe_subscription_id: subscriptionId,
          // Left out when unknown, so it never erases a date already stored.
          ...(periodEnd ? { current_period_end: periodEnd } : {}),
        });
        if (error) throw error;
      }
      break;
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const snapshot = event.data.object as Stripe.Subscription;
      const userId = metadataUserId(snapshot.metadata);
      if (userId && !(await accountGone(userId))) {
        // Out-of-order / multi-subscription guard: a late event for an older
        // subscription must not downgrade a newer, still-entitled one.
        const { data: existing, error: readErr } = await admin
          .from("subscriptions")
          .select("stripe_subscription_id, plan, status")
          .eq("user_id", userId)
          .maybeSingle();
        if (readErr) throw readErr;
        if (!shouldApplySubscriptionEvent(existing, snapshot.id)) break;
        const sub =
          event.type === "customer.subscription.updated" &&
          !ENTITLED_STATUSES.has(snapshot.status)
            ? await currentOr(snapshot)
            : snapshot;
        const active = ENTITLED_STATUSES.has(sub.status);
        const { error } = await admin.from("subscriptions").upsert({
          user_id: userId,
          plan: active ? "premium" : "free",
          status: sub.status,
          stripe_subscription_id: sub.id,
          stripe_customer_id: str(snapshot.customer),
          current_period_end: periodEndIso(sub),
        });
        if (error) throw error;
      }
      break;
    }
    default:
      break;
  }
}
