import { expect, test, type Page } from "@playwright/test";
import { admin, answerAll, connectedPair, emailsTo, makeUser, signedInPage, waitForEmail } from "./helpers";

// Days 1 to 14 of a real pair, by moving their questions into the past: they
// answer one question a day and have not sat down to the long first set.

/** The connection's calendar date, `offset` days from today. */
async function dayFor(connectionId: string, offset: number): Promise<string> {
  const { data } = await admin.from("connections").select("timezone").eq("id", connectionId).single();
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: (data?.timezone as string) || "UTC",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() + offset * 24 * 60 * 60 * 1000));
}

/** That day's question, answered by these people. */
async function answeredDay(connectionId: string, offset: number, userIds: string[], words: string) {
  const { data: id, error } = await admin.rpc("ensure_daily_prompt", {
    p_conn: connectionId,
    p_date: await dayFor(connectionId, offset),
  });
  if (error || !id) throw error ?? new Error("no daily");
  await admin
    .from("prompt_instances")
    .update({ questions: [{ id: "q1", text: `Question for day ${offset}?`, format: "free_text" }] })
    .eq("id", id);
  for (const user_id of userIds) {
    const { error: e } = await admin
      .from("prompt_responses")
      .insert({ instance_id: id, user_id, answers: { q1: words } });
    if (e) throw e;
  }
  return id as string;
}

async function noSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
}

/** Two people joined in one space, nothing answered yet. */
async function freshPair(type: string, a: { id: string }, b: { id: string }) {
  const { data, error } = await admin
    .from("connections")
    .insert({ type, created_by: a.id, status: "onboarding", timezone: "America/Vancouver" })
    .select("id")
    .single();
  if (error) throw error;
  for (const u of [a, b]) {
    const { error: e } = await admin
      .from("connection_members")
      .upsert(
        { connection_id: data.id, user_id: u.id, joined_at: new Date(Date.now() - 9 * 864e5).toISOString() },
        { onConflict: "connection_id,user_id" },
      );
    if (e) throw e;
  }
  return data.id as string;
}

test("a pair who answer one question a day are not stuck on their first questions", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await freshPair("romantic", sam, alex);
  // Two reveals, then two missed days: no streak left, and still not beginners.
  await answeredDay(id, -4, [sam.id, alex.id], "Pancakes");
  await answeredDay(id, -3, [sam.id, alex.id], "Pancakes");

  const s = await signedInPage(browser, sam.email, "/connections");
  await s.setViewportSize({ width: 390, height: 844 });
  await expect(s.getByRole("link", { name: /Alex/ })).toContainText("Today's question");
  await expect(s.getByRole("link", { name: /Alex/ })).not.toContainText("First questions");

  await s.goto(`/connections/${id}`);
  await expect(s.getByRole("heading", { name: "You're both here." })).toHaveCount(0);
  await expect(s.getByRole("link", { name: "Open the longer set" })).toBeVisible();
  await expect(s.getByRole("heading", { name: "Things we're trying" })).toBeVisible();
  await expect(s.getByRole("link", { name: "Explore all activities" })).toBeVisible();
  await noSidewaysScroll(s);

  // Looking back works, and opens a real reveal.
  await s.getByRole("link", { name: /Everything you've revealed/ }).click();
  await s.waitForURL(/\/history$/);
  await expect(s.locator("body")).toContainText("2 reveals so far");
  await s.getByRole("link", { name: /Question for day -3/ }).click();
  await expect(s.locator("body")).toContainText("Pancakes");

  // An activity can be started, and says whose turn it is on each side.
  await s.goto(`/connections/${id}`);
  await s.getByRole("button", { name: "Start together" }).click();
  await s.waitForURL(/\/prompts\//);
  const run = s.url().split("/").pop()!;
  const { data: inst } = await admin.from("prompt_instances").select("questions").eq("id", run).single();
  const questions = inst!.questions as { id: string }[];
  const { error } = await admin.from("prompt_responses").insert({
    instance_id: run,
    user_id: sam.id,
    answers: Object.fromEntries(questions.map((q) => [q.id, "Sealed words"])),
  });
  expect(error).toBeNull();
  await s.goto(`/connections/${id}/explore`);
  await expect(s.getByText("Waiting on Alex").first()).toBeVisible();
  const a = await signedInPage(browser, alex.email, `/connections/${id}/explore`);
  await expect(a.getByRole("button", { name: "Answer yours" })).toBeVisible();
  await expect(a.locator("body")).not.toContainText("Sealed words");
});

test("one keen, one slow: each is told where things stand, without a debt", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await freshPair("friend", sam, alex);
  await answeredDay(id, -8, [sam.id, alex.id], "Both");
  for (let d = -7; d <= -1; d++) await answeredDay(id, d, [sam.id], "Sam's sealed words");
  // Today Alex went first, so today alone would read "Waiting on them".
  await answeredDay(id, 0, [alex.id], "Alex today");

  const a = await signedInPage(browser, alex.email, "/connections");
  await expect(a.getByRole("link", { name: /Sam/ })).toContainText("Your turn");
  await a.goto(`/connections/${id}`);
  await expect(a.getByRole("heading", { name: "Sam answered 7 you haven't yet." })).toBeVisible();
  await expect(a.locator("#catch-up")).toContainText("no need to do them all");
  await expect(a.locator("#catch-up").getByRole("link")).toHaveCount(5);
  await expect(a.locator("body")).not.toContainText("sealed words");

  const s = await signedInPage(browser, sam.email, `/connections/${id}`);
  await expect(s.locator("#today")).toContainText("7 of your earlier answers are still private.");
  await expect(s.locator("body")).not.toContainText("Alex today");
});

test("a partner and a parent: the list says whose turn it is with each", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const rosa = await makeUser("rosa", "Rosa");
  const partner = await freshPair("romantic", sam, alex);
  const parent = await freshPair("family", sam, rosa);
  await answeredDay(partner, -2, [sam.id, alex.id], "x");
  await answeredDay(partner, 0, [sam.id], "x");
  await answeredDay(parent, -2, [sam.id, rosa.id], "x");
  await answeredDay(parent, -1, [rosa.id], "x");
  await answeredDay(parent, 0, [sam.id], "x");

  const s = await signedInPage(browser, sam.email, "/connections");
  await expect(s.getByRole("link", { name: /Alex/ })).toContainText("Waiting on them");
  await expect(s.getByRole("link", { name: /Rosa/ })).toContainText("Your turn");
  await expect(s.locator("body")).toContainText("1 waiting on you.");
});

test("after a reveal, tomorrow's question can be asked for in one tap", async ({ browser }) => {
  const { sam, alex, connectionId } = await connectedPair(browser);
  // Alex has other switches off already; they must stay off.
  await admin
    .from("profiles")
    .update({ preferences: { theme: "keep", notifications: { revealed: false } } })
    .eq("id", alex.id);
  await answeredDay(connectionId, 0, [sam.id, alex.id], "x");

  const a = await signedInPage(browser, alex.email, `/connections/${connectionId}`);
  await expect(a.locator("#today")).toContainText("The next question opens tomorrow.");
  await a.getByRole("button", { name: "Email me when a new question is ready" }).click();
  await expect(a.locator("body")).toContainText("We'll email you when a new question is ready");
  await expect(a.getByRole("button", { name: "Email me when a new question is ready" })).toHaveCount(0);
  const { data } = await admin.from("profiles").select("preferences").eq("id", alex.id).single();
  expect(data!.preferences).toMatchObject({
    theme: "keep",
    notifications: { revealed: false, daily_ready: true, your_turn: true },
  });
});

test("after someone leaves, what was revealed can still be found", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await freshPair("friend", sam, alex);
  await answeredDay(id, -1, [sam.id, alex.id], "Kept words");
  await admin.from("connections").update({ status: "archived" }).eq("id", id);
  const s = await signedInPage(browser, sam.email, `/connections/${id}`);
  await expect(s.getByText("day streak")).toHaveCount(0);
  await s.getByRole("link", { name: /Everything you've revealed/ }).click();
  await s.getByRole("link", { name: /Question for day -1/ }).click();
  await expect(s.locator("body")).toContainText("Kept words");
});

test("after three unanswered your-turn emails the fourth stays home, per connection", async ({ browser }) => {
  const alex = await makeUser("alex", "Alex");
  const sam = await makeUser("sam", "Sam");
  const rosa = await makeUser("rosa", "Rosa");

  /** `them` answered the last days, Alex was told `told` times, and now `them` answers today. */
  async function answersAgain(them: { id: string; email: string }, type: string, told: number) {
    const id = await freshPair(type, them, alex);
    for (let d = -told; d <= -1; d++) {
      const instance_id = await answeredDay(id, d, [them.id], "x");
      const { error } = await admin
        .from("notification_log")
        .insert({ instance_id, user_id: alex.id, kind: "your_turn" });
      expect(error).toBeNull();
    }
    const today = await answeredDay(id, 0, [], "");
    const p = await signedInPage(browser, them.email, `/connections/${id}/prompts/${today}`);
    await answerAll(p, "Today's sealed words");
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("notification_log")
          .select("kind")
          .eq("instance_id", today)
          .eq("user_id", alex.id);
        return (data ?? []).map((r) => r.kind);
      }, { timeout: 30_000 })
      .toEqual(["your_turn"]);
    return id;
  }

  const quiet = await answersAgain(sam, "romantic", 3);
  await answersAgain(rosa, "family", 2);
  await waitForEmail(alex.email, /^Rosa answered/);
  expect(await emailsTo(alex.email, /^Sam answered/)).toHaveLength(0);

  // The app still shows what is waiting.
  const a = await signedInPage(browser, alex.email, "/connections");
  await expect(a.getByRole("link", { name: /Sam/ })).toContainText("Your turn");
  await a.goto(`/connections/${quiet}`);
  await expect(a.locator("#today")).toContainText("Your turn");
});
