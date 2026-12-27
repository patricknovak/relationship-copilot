import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  admin,
  answerAll,
  expectAnswerCount,
  inviteCodeFor,
  makeUser,
  pinDailyToFreeText,
  signedInPage,
  startConnection,
} from "./helpers";

// From a pair's first reveal to their second question. Sam answers one
// question before Alex joins; Alex answers it on arrival and it opens.

/** Move this pair's daily questions into the past. */
async function daysPass(connectionId: string, days: number) {
  const { data } = await admin
    .from("prompt_instances")
    .select("id, scheduled_for")
    .eq("connection_id", connectionId)
    .eq("kind", "daily");
  for (const row of data ?? []) {
    const d = new Date(`${row.scheduled_for}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - days);
    const { error } = await admin
      .from("prompt_instances")
      .update({ scheduled_for: d.toISOString().slice(0, 10) })
      .eq("id", row.id);
    expect(error).toBeNull();
  }
}

/** Answer the question this page has just navigated to. */
async function share(page: Page, words: string) {
  await page.goto(page.url());
  await answerAll(page, words);
}

const card = (p: Page) => p.locator("#next-question");

/**
 * Tap "Answer the next one" and wait for that very question. "The address
 * changed" is not enough: after a jump to #next-question it already differs
 * from the reveal's, so the test ran ahead of the tap, found no text box on
 * the reveal page, and waited for a button that could never turn on.
 */
async function openNext(page: Page) {
  const link = card(page).getByRole("link", { name: "Answer the next one" });
  const path = await link.getAttribute("href");
  expect(path).toMatch(/\/prompts\//);
  await link.click();
  await page.waitForURL((u) => u.pathname === path);
}

async function toFirstReveal(browser: Browser, daysBeforeJoining: number) {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  await s.setViewportSize({ width: 390, height: 844 });
  const connectionId = await startConnection(s, /partner/i);
  await pinDailyToFreeText(connectionId);
  await s.getByRole("button", { name: "Answer one question" }).click();
  await s.waitForURL(/\/prompts\//);
  // Nothing about a next question before the first reveal, on any screen.
  await expect(card(s)).toHaveCount(0);
  await share(s, "Sam's first words");
  await expectAnswerCount(sam.id, 1);
  await expect(s.getByRole("heading", { name: "Your answer is in." })).toBeVisible();
  await expect(card(s)).toHaveCount(0);
  if (daysBeforeJoining) await daysPass(connectionId, daysBeforeJoining);

  const a = await signedInPage(browser, alex.email, `/invite/${await inviteCodeFor(connectionId)}`);
  await a.setViewportSize({ width: 390, height: 844 });
  await a.waitForURL(/\/prompts\//);
  await expect(card(a)).toHaveCount(0);
  await share(a, "Alex's first words");
  await expect(a.getByRole("heading", { name: "You revealed together." })).toBeVisible();
  return { sam, alex, s, a, connectionId, reveal: a.url() };
}

test("the first reveal leads straight to the next question, for both people", async ({ browser }) => {
  const { s, a, connectionId, reveal } = await toFirstReveal(browser, 2);
  await pinDailyToFreeText(connectionId);

  // Alex, the moment it opens.
  await a.goto(reveal);
  await a.getByRole("link", { name: "What's next for the two of you" }).click();
  await expect(card(a)).toBeInViewport();
  await expect(card(a)).toContainText("Your next question is ready.");
  await expect(card(a)).toContainText("What made you smile today?");
  expect(
    await a.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  // Sam, on the same reveal, before anyone has answered the next one.
  await s.goto(reveal);
  await expect(card(s)).toContainText("Your next question is ready.");

  await openNext(a);
  await share(a, "Alex's second words");
  await expect(a.getByRole("heading", { name: "You're done. Waiting on them." })).toBeVisible();
  await a.goto(reveal);
  await expect(card(a)).toContainText("It opens as soon as Sam answers.");

  // Sam hears that Alex went first, and nothing of what was said.
  await s.goto(reveal);
  await expect(card(s)).toContainText("Alex already answered the next one.");
  await expect(s.locator("body")).not.toContainText("second words");
  await openNext(s);
  await share(s, "Sam's second words");
  await expect(s.getByText("Alex's second words")).toBeVisible();
  await expect(card(s)).toContainText("Your next question opens tomorrow.");
});

test("when both answered the same day, the reveal offers tomorrow's in one tap", async ({ browser }) => {
  const { alex, a, s, reveal, connectionId } = await toFirstReveal(browser, 0);
  await admin
    .from("profiles")
    .update({ preferences: { theme: "keep", notifications: { revealed: false } } })
    .eq("id", alex.id);
  await a.goto(reveal);
  await expect(card(a)).toContainText("Your next question opens tomorrow.");
  await card(a).getByRole("button", { name: "Email me when it's ready" }).click();
  await expect(card(a)).toContainText("We'll email you when it's ready.");
  expect(a.url()).toBe(reveal);
  await expect(card(a).getByRole("button")).toHaveCount(0);
  const { data } = await admin.from("profiles").select("preferences").eq("id", alex.id).single();
  expect(data!.preferences).toMatchObject({
    theme: "keep",
    notifications: { revealed: false, daily_ready: true, your_turn: true },
  });

  // Only for the person who asked.
  await s.goto(reveal);
  await expect(card(s).getByRole("button", { name: "Email me when it's ready" })).toBeVisible();

  // Opened again days later, the same page has a question waiting.
  await daysPass(connectionId, 4);
  await a.goto(reveal);
  await expect(card(a)).toContainText("Your next question is ready.");

  // Nothing new once someone has left.
  await admin.from("connections").update({ status: "archived" }).eq("id", connectionId);
  await a.goto(reveal);
  await expect(a.getByText("Sam's first words")).toBeVisible();
  await expect(card(a)).toHaveCount(0);
});
