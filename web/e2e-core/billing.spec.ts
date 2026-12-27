import { expect, test, type APIRequestContext } from "@playwright/test";
import {
  admin,
  declineAnalytics,
  deliverStripeEvent,
  makeUser,
  setStripeSubscriptionStatus,
  signedInPage,
  stripeCalls,
} from "./helpers";

// Runs in the "billing" Playwright project: the same build on a second port
// with the AI provider switched on, because checkout stays closed while AI
// is off. Stripe is e2e-core/fake-providers.mjs on loopback; webhook events
// are signed here with the suite's fake endpoint secret, the way Stripe
// signs them.

const subscriptionRow = async (userId: string) =>
  (
    await admin
      .from("subscriptions")
      .select("plan, status, stripe_customer_id, stripe_subscription_id, current_period_end")
      .eq("user_id", userId)
      .maybeSingle()
  ).data;

test("upgrade, webhook unlock, manage billing, cancel, and upgrading again", async ({
  browser,
  request,
}) => {
  const pat = await makeUser("pat-billing", "Pat");
  const customer = `cus_e2e_${Date.now()}`;
  const subscription = `sub_e2e_${Date.now()}`;
  const p = await signedInPage(browser, pat.email, "/pricing");
  await declineAnalytics(p);

  // Upgrade opens a Checkout session for this person and sends them to it.
  await p.getByRole("button", { name: "Upgrade to Premium" }).click();
  await p.waitForURL(/\/pay\/cs_test_/);
  await expect(p.getByRole("heading", { name: "Fake Stripe Checkout" })).toBeVisible();
  const sessionId = p.url().split("/pay/")[1]!;
  const [checkout] = await stripeCalls((c) => c.id === sessionId);
  expect(checkout).toBeTruthy();
  expect(checkout!.path).toBe("/v1/checkout/sessions");
  expect(checkout!.params.mode).toBe("subscription");
  expect(checkout!.params["line_items[0][price]"]).toBe(
    process.env.CI ? "price_e2e_monthly" : expect.stringMatching(/^price_/),
  );
  expect(checkout!.params["line_items[0][quantity]"]).toBe("1");
  expect(checkout!.params.customer_email).toBe(pat.email);
  expect(checkout!.params.customer).toBeUndefined();
  expect(checkout!.params["metadata[user_id]"]).toBe(pat.id);
  expect(checkout!.params["subscription_data[metadata][user_id]"]).toBe(pat.id);
  expect(checkout!.params.success_url).toMatch(/\/account\?upgraded=1$/);
  expect(checkout!.params.cancel_url).toMatch(/\/pricing$/);

  // Nothing is unlocked by starting checkout.
  expect(await subscriptionRow(pat.id)).toBeNull();

  // A forged delivery is refused and changes nothing.
  const session = {
    id: sessionId,
    object: "checkout.session",
    mode: "subscription",
    payment_status: "paid",
    customer,
    subscription,
    metadata: { user_id: pat.id },
  };
  const forged = await deliverStripeEvent(request, "checkout.session.completed", session, {
    signature: `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}`,
  });
  expect(forged.response.status()).toBe(400);
  expect(await subscriptionRow(pat.id)).toBeNull();

  // Stripe's signed "checkout completed" unlocks Premium.
  const completed = await deliverStripeEvent(request, "checkout.session.completed", session);
  expect(completed.response.status()).toBe(200);
  expect(await completed.response.json()).toEqual({ received: true });
  expect(await subscriptionRow(pat.id)).toMatchObject({
    plan: "premium",
    status: "active",
    stripe_customer_id: customer,
    stripe_subscription_id: subscription,
    // Read from Stripe at checkout, not first filled in by the renewal.
    current_period_end: expect.any(String),
  });
  // A redelivery of the same event is acknowledged, not applied again.
  const again = await deliverStripeEvent(request, "checkout.session.completed", session, {
    id: completed.id,
  });
  expect(await again.response.json()).toEqual({ received: true, duplicate: true });

  await p.goto("/account?upgraded=1");
  await expect(p.getByText(/Welcome to Premium/)).toBeVisible();
  await p.goto("/pricing");
  await expect(p.getByText("You're on Premium")).toBeVisible();
  await expect(p.getByRole("button", { name: "Upgrade to Premium" })).toHaveCount(0);

  // The renewal event carries the period end; the account page shows it.
  const periodEnd = Math.floor(Date.now() / 1000) + 30 * 86_400;
  const live = {
    id: subscription,
    object: "subscription",
    status: "active",
    customer,
    metadata: { user_id: pat.id },
    items: { data: [{ current_period_end: periodEnd }] },
  };
  expect(
    (await deliverStripeEvent(request, "customer.subscription.updated", live)).response.status(),
  ).toBe(200);
  await p.goto("/account");
  await expect(p.getByText(/Your current billing period ends/)).toBeVisible();

  // Manage billing opens the Customer Portal for this customer.
  await p.getByRole("button", { name: "Manage billing" }).click();
  await p.waitForURL(/\/portal\/bps_test_/);
  await expect(p.getByRole("heading", { name: "Fake Stripe Billing Portal" })).toBeVisible();
  const portalId = p.url().split("/portal/")[1]!;
  const [portal] = await stripeCalls((c) => c.id === portalId);
  expect(portal!.path).toBe("/v1/billing_portal/sessions");
  expect(portal!.params.customer).toBe(customer);
  expect(portal!.params.return_url).toMatch(/\/account$/);

  // The subscription ends (cancelled in the portal, period over): back to Free.
  expect(
    (
      await deliverStripeEvent(request, "customer.subscription.deleted", {
        ...live,
        status: "canceled",
      })
    ).response.status(),
  ).toBe(200);
  expect(await subscriptionRow(pat.id)).toMatchObject({ plan: "free", status: "canceled" });
  await p.goto("/account");
  await expect(p.getByText("The core experience is free.")).toBeVisible();
  // Billing history is still reachable after downgrading.
  await expect(p.getByRole("button", { name: "Manage billing" })).toBeVisible();

  // Upgrading again reuses the same Stripe customer instead of a duplicate.
  await p.goto("/pricing");
  await p.getByRole("button", { name: "Upgrade to Premium" }).click();
  await p.waitForURL(/\/pay\/cs_test_/);
  const secondId = p.url().split("/pay/")[1]!;
  const [second] = await stripeCalls((c) => c.id === secondId);
  expect(second!.params.customer).toBe(customer);
  expect(second!.params.customer_email).toBeUndefined();
});

test("a paid session that only carries a buyer-set reference unlocks nothing", async ({
  request,
}) => {
  const pat = await makeUser("pat-reference", "Pat");
  // What a Payment Link sale looks like: client_reference_id is set from the
  // URL by the buyer; our own checkout always writes metadata.user_id.
  const delivered = await deliverStripeEvent(request, "checkout.session.completed", {
    id: `cs_test_reference_${Date.now()}`,
    object: "checkout.session",
    mode: "subscription",
    payment_status: "paid",
    customer: "cus_e2e_other",
    subscription: "sub_e2e_other",
    client_reference_id: pat.id,
    metadata: {},
  });
  expect(delivered.response.status()).toBe(200);
  expect(await subscriptionRow(pat.id)).toBeNull();
  const { data: premium } = await admin.rpc("has_premium", { uid: pat.id });
  expect(premium).toBeFalsy();
});

test("a signed-out visitor is sent to sign in and comes back to pricing", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/pricing");
  await declineAnalytics(page);
  await page.getByRole("button", { name: "Upgrade to Premium" }).click();
  await page.waitForURL(/\/login\?next=(%2F|\/)pricing/);
});

// ---- Renewal day ----

const DAY = 86_400;

/** Pat pays for Premium and shares a connection with Alex. */
async function payingPair(request: APIRequestContext) {
  const pat = await makeUser("pat-renewal", "Pat");
  const alex = await makeUser("alex-renewal", "Alex");
  const { data: conn, error } = await admin
    .from("connections")
    .insert({ type: "romantic", created_by: pat.id, status: "active" })
    .select("id")
    .single();
  expect(error).toBeNull();
  for (const u of [pat, alex]) {
    const { error: e } = await admin
      .from("connection_members")
      .upsert(
        { connection_id: conn!.id, user_id: u.id, joined_at: new Date().toISOString() },
        { onConflict: "connection_id,user_id" },
      );
    expect(e).toBeNull();
  }
  const tag = pat.id.slice(0, 8);
  const customer = `cus_${tag}`;
  const id = `sub_${tag}`;
  await deliverStripeEvent(request, "checkout.session.completed", {
    id: `cs_${tag}`,
    object: "checkout.session",
    mode: "subscription",
    payment_status: "paid",
    customer,
    subscription: id,
    metadata: { user_id: pat.id },
  });
  /** One snapshot of the subscription, delivered the way Stripe does. */
  const send = async (
    status: string,
    opts: { type?: string; cancelAtPeriodEnd?: boolean; periodEnd?: number } = {},
  ) => {
    const { response } = await deliverStripeEvent(
      request,
      opts.type ?? "customer.subscription.updated",
      {
        id,
        object: "subscription",
        status,
        customer,
        cancel_at_period_end: !!opts.cancelAtPeriodEnd,
        metadata: { user_id: pat.id },
        items: {
          data: [{ current_period_end: opts.periodEnd ?? Math.floor(Date.now() / 1000) + 30 * DAY }],
        },
      },
    );
    expect(response.status()).toBe(200);
  };
  /** Premium for the pair, which is what Alex gets too. */
  const covered = async () =>
    !!(await admin.rpc("connection_has_premium", { p_conn: conn!.id })).data;
  expect(await covered()).toBe(true);
  return { pat, alex, id, send, covered, connectionId: conn!.id as string };
}

test("a renewal that goes through changes nothing but the date", async ({ browser, request }) => {
  const { pat, id, send, covered } = await payingPair(request);
  const periodEnd = Math.floor(Date.now() / 1000) + 61 * DAY;
  await send("active", { periodEnd });
  expect(await covered()).toBe(true);
  const row = await subscriptionRow(pat.id);
  expect(row).toMatchObject({ plan: "premium", status: "active", stripe_subscription_id: id });
  expect(new Date(row!.current_period_end as string).getTime()).toBe(periodEnd * 1000);
  const p = await signedInPage(browser, pat.email, "/account");
  await expect(p.getByText(/Your current billing period ends/)).toBeVisible();
});

test("a failed card pauses Premium, asks for a card, and never sells a second subscription", async ({
  browser,
  request,
}) => {
  const { pat, alex, id, send, covered, connectionId } = await payingPair(request);
  const p = await signedInPage(browser, pat.email, "/pricing");
  await declineAnalytics(p);
  await expect(p.getByText("You're on Premium")).toBeVisible();

  // Someone who opened the pricing page as a free account in another tab.
  const { data: before } = await admin
    .from("subscriptions")
    .update({ plan: "free", status: "canceled", stripe_subscription_id: null })
    .eq("user_id", pat.id)
    .select("user_id");
  expect(before).toHaveLength(1);
  await p.reload();
  await expect(p.getByRole("button", { name: "Upgrade to Premium" })).toBeVisible();
  await setStripeSubscriptionStatus(id, "past_due");
  await send("past_due");
  expect(await covered()).toBe(false);

  const checkouts = async () =>
    (await stripeCalls((c) => c.path === "/v1/checkout/sessions")).filter(
      (c) => c.params["metadata[user_id]"] === pat.id,
    );
  await p.getByRole("button", { name: "Upgrade to Premium" }).click();
  await p.waitForURL(/\/account\?error=payment/);
  expect(await checkouts()).toHaveLength(0);
  await expect(p.getByText("Premium · paused")).toBeVisible();
  await expect(p.getByText(/Your last payment didn't go through/)).toBeVisible();
  await expect(p.getByRole("button", { name: "Manage billing" })).toBeVisible();

  await p.goto("/pricing");
  await expect(p.getByRole("link", { name: "Update your card" })).toBeVisible();
  await expect(p.getByRole("button", { name: "Upgrade to Premium" })).toHaveCount(0);

  // Who pays, and that a card failed, stays between Pat and us.
  const a = await signedInPage(browser, alex.email, `/connections/${connectionId}`);
  await expect(a.locator("body")).not.toContainText(/payment|paused/i);

  // The next try goes through: everything is back, for both.
  await setStripeSubscriptionStatus(id, "active");
  await send("active");
  expect(await covered()).toBe(true);
  await p.goto("/account");
  await expect(p.getByText(/Your current billing period ends/)).toBeVisible();
});

test("an old payment failure delivered late does not take Premium away", async ({ request }) => {
  const { send, covered } = await payingPair(request);
  // The retry has gone through at Stripe (the fake says "active").
  await send("active");
  await send("past_due");
  expect(await covered()).toBe(true);
});

test("cancelling keeps Premium to the end of the period, then ends it for good", async ({ request }) => {
  const { pat, id, send, covered } = await payingPair(request);
  await send("active", { cancelAtPeriodEnd: true });
  expect(await covered()).toBe(true);
  await setStripeSubscriptionStatus(id, "canceled");
  await send("canceled", { type: "customer.subscription.deleted" });
  expect(await covered()).toBe(false);
  // An "active" from before the end, delivered late, does not bring it back.
  await send("active", { cancelAtPeriodEnd: true });
  expect(await covered()).toBe(false);
  expect(await subscriptionRow(pat.id)).toMatchObject({ plan: "free", status: "canceled" });
});
