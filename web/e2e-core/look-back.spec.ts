import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  admin,
  answerAll,
  emailsTo,
  makeUser,
  pinDailyToFreeText,
  signedInPage,
  waitForEmail,
} from "./helpers";

// The New Year look back. This server's calendar is pinned to December 30 and
// the billing server's to February 10 (playwright.core.config.ts), so both
// halves run on any day of the year.
const FEBRUARY = `http://localhost:${process.env.E2E_BILLING_PORT || 3101}`;

type Person = { id: string; email: string };

async function pair(type: string, a: Person, b: Person, status = "active") {
  const { data, error } = await admin
    .from("connections")
    .insert({ type, created_by: a.id, status, timezone: "America/Vancouver" })
    .select("id")
    .single();
  if (error) throw error;
  for (const u of [a, b]) {
    const { error: e } = await admin
      .from("connection_members")
      .upsert(
        { connection_id: data.id, user_id: u.id, joined_at: "2026-10-01T12:00:00Z" },
        { onConflict: "connection_id,user_id" },
      );
    if (e) throw e;
  }
  return data.id as string;
}

/** One question, with these people's words. It opens when both have answered. */
async function asked(
  connection_id: string,
  text: string,
  answers: [Person, string][],
  openedOn?: string,
) {
  const id = randomUUID();
  const { data: template } = await admin
    .from("prompt_templates")
    .select("id")
    .eq("kind", "quiz")
    .limit(1)
    .single();
  const { error } = await admin.from("prompt_instances").insert({
    id,
    connection_id,
    kind: "quiz",
    template_id: template!.id,
    questions: [{ id: "q1", text, format: "free_text" }],
  });
  if (error) throw error;
  for (const [who, words] of answers) {
    const { error: e } = await admin
      .from("prompt_responses")
      .insert({ instance_id: id, user_id: who.id, answers: { q1: words } });
    if (e) throw e;
  }
  if (openedOn) {
    const { data: rows } = await admin
      .from("prompt_instances")
      .update({ revealed_at: `${openedOn}T20:00:00Z` })
      .eq("id", id)
      .eq("status", "revealed")
      .select("id");
    expect(rows).toHaveLength(1);
  }
  return id;
}

/** Three questions two people have opened together. */
async function threeOpened(id: string, a: Person, b: Person, tag = "") {
  await asked(id, `Best meal?${tag}`, [[a, `Soup by the sea${tag}`], [b, `Your birthday pie${tag}`]], "2026-11-03");
  await asked(id, `Small win?${tag}`, [[a, `Fixed the gate${tag}`], [b, `Slept in${tag}`]], "2026-12-05");
  await asked(id, `Kept secret?${tag}`, [[a, `I like the blue mug${tag}`], [b, `I know${tag}`]], "2026-12-20");
}

const card = (p: Page) => p.getByRole("link", { name: /have told each other/ });
const lookBack = (id: string) => `/connections/${id}/look-back`;

/** Everything the server sends this person for a page: the document and the in-app version. */
async function sent(page: Page, path: string): Promise<string> {
  const [html, inApp] = await Promise.all([
    page.request.get(path),
    page.request.get(path, { headers: { RSC: "1" } }),
  ]);
  expect(html.ok()).toBe(true);
  return (await html.text()) + (await inApp.text());
}

test("from the list to a page of what both have opened, and nothing else", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await pair("romantic", sam, alex);
  await threeOpened(id, sam, alex);

  const s = await signedInPage(browser, sam.email, "/connections");
  await s.setViewportSize({ width: 390, height: 844 });
  await card(s).click();
  await s.waitForURL(new RegExp(`${lookBack(id)}$`));
  await expect(s.getByRole("heading", { level: 1 })).toHaveText("What you've told each other");
  await expect(s.getByRole("heading", { level: 2 })).toHaveText([
    "November 2026",
    "December 2026",
    "One for the new year",
  ]);
  await expect(s.getByRole("heading", { level: 3 })).toHaveText(["Best meal?", "Small win?", "Kept secret?"]);
  for (const words of ["Soup by the sea", "Your birthday pie", "Fixed the gate", "Slept in", "I know"]) {
    await expect(s.getByText(words, { exact: true })).toBeVisible();
  }
  expect(
    await s.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  const before = await s.locator("main").innerText();
  const title = await s.title();

  // Alex answers something Sam has not, and Sam something Alex has not.
  await asked(id, "Sealed question one?", [[alex, "Alex's sealed words"]]);
  await asked(id, "Sealed question two?", [[sam, "Sam's sealed words"]]);

  // Sam's page does not change by a word, and nothing sent to either person
  // gives the waiting answers away.
  await s.reload();
  await expect(s.getByRole("heading", { level: 3 })).toHaveCount(3);
  expect(await s.locator("main").innerText()).toBe(before);
  expect(await s.title()).toBe(title);
  const a = await signedInPage(browser, alex.email, lookBack(id));
  for (const p of [s, a]) {
    const all = await sent(p, lookBack(id));
    expect(all).toContain("Soup by the sea");
    expect(all).not.toMatch(/sealed/i);
    for (const path of ["/connections", `/connections/${id}`]) {
      const others = await sent(p, path);
      expect(others).not.toContain("sealed words");
    }
  }

  // Someone else entirely gets neither the page nor the words.
  const rosa = await makeUser("rosa", "Rosa");
  const r = await signedInPage(browser, rosa.email, "/connections");
  const res = await r.request.get(lookBack(id));
  expect(await res.text()).not.toMatch(/Soup by the sea|Best meal|Alex/);
});

test("the New Year question is private until both have answered it", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await pair("friend", sam, alex);
  await threeOpened(id, sam, alex);
  // Today's question is drawn at random and can be the very one offered below,
  // which the page then rightly skips (CI on main, 2026-12-27).
  await pinDailyToFreeText(id);

  const s = await signedInPage(browser, sam.email, `/connections/${id}`);
  await card(s).click();
  await s.waitForURL(new RegExp(`${lookBack(id)}$`));
  // Not the one about next year: that is in their first set, still unanswered.
  const question = "What's a dream you've shelved that you'd like to dust off?";
  await expect(s.locator("#new-year")).toContainText(question);
  const a = await signedInPage(browser, alex.email, lookBack(id));
  await s.getByRole("button", { name: "Answer this one" }).click();
  await s.waitForURL(/\/prompts\//);
  const prompt = new URL(s.url()).pathname;
  await expect(s.locator("body")).toContainText(question);
  await s.goto(prompt);
  await answerAll(s, "Sam's walks");
  await expect(s.getByRole("heading", { name: "You're done. Waiting on them." })).toBeVisible();

  // Alex still has the page from before Sam began: the button joins Sam's.
  await a.getByRole("button", { name: "Answer this one" }).click();
  await a.waitForURL((u) => u.pathname === prompt);
  expect(await sent(a, prompt)).not.toContain("Sam's walks");
  expect(await sent(a, lookBack(id))).not.toContain("Sam's walks");
  await a.goto(`/connections/${id}`);
  await expect(a.locator("#catch-up")).toContainText("A question for the new year");
  await a.goto(lookBack(id));
  await expect(a.locator("#new-year")).toContainText("Sam has answered.");
  await expect(a.getByRole("heading", { level: 3 })).toHaveCount(3);
  await a.locator("#new-year").getByRole("link", { name: "Answer this one" }).click();
  await a.waitForURL((u) => u.pathname === prompt);
  await a.goto(prompt);
  await answerAll(a, "Alex's letters");
  await expect(a.locator("#answers")).toContainText("Sam's walks");
  await expect(a.locator("body")).toContainText("New Year question");

  // Now it belongs to the look back too, for both.
  for (const p of [s, a]) {
    await p.goto(lookBack(id));
    await expect(p.getByRole("heading", { level: 3 })).toHaveCount(4);
    await expect(p.getByText("Alex's letters", { exact: true })).toBeVisible();
    await expect(p.locator("#new-year")).toContainText("You've both answered this one.");
  }
  await a.goto(`/connections/${id}/history`);
  await expect(a.locator("li").first()).toContainText("New Year question");
  await a.goto(`/connections/${id}/explore`);
  await expect(a.getByRole("link", { name: /New Year question/ })).toBeVisible();

  // The same emails as any other question, once each, without a word of it.
  const turn = await waitForEmail(alex.email, /^Sam answered/);
  await waitForEmail(sam.email, /./);
  expect(turn.text).not.toContain("walks");
  expect(await emailsTo(alex.email)).toHaveLength(1);
  expect(await emailsTo(sam.email)).toHaveLength(1);
});

test("a pair without a few reveals behind them sees nothing of it", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await pair("romantic", sam, alex, "onboarding");
  const s = await signedInPage(browser, sam.email, "/connections");
  const nothing = async () => {
    for (const path of ["/connections", `/connections/${id}`]) {
      await s.goto(path);
      await expect(s.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(card(s)).toHaveCount(0);
      expect(await sent(s, path)).not.toContain("look-back");
    }
    await s.goto(lookBack(id));
    await s.waitForURL(/\/history$/);
  };
  await nothing(); // both joined, before the first reveal
  await asked(id, "One?", [[sam, "x"], [alex, "y"]], "2026-12-01");
  await asked(id, "Two?", [[sam, "x"], [alex, "y"]], "2026-12-02");
  // Three more that only one person has answered do not count towards it.
  for (const q of ["Three?", "Four?", "Five?"]) await asked(id, q, [[alex, "sealed"]]);
  await nothing();
});

test("someone with two people keeps them apart", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const rosa = await makeUser("rosa", "Rosa");
  const one = await pair("romantic", sam, alex);
  const two = await pair("family", sam, rosa);
  await threeOpened(one, sam, alex, " (Alex)");
  await threeOpened(two, sam, rosa, " (Rosa)");

  const s = await signedInPage(browser, sam.email, "/connections");
  await expect(s.getByRole("link", { name: /Rosa/ })).toBeVisible();
  await expect(card(s)).toHaveCount(0);
  await s.goto(`/connections/${one}`);
  await expect(card(s)).toContainText("Alex");
  const page = await sent(s, lookBack(one));
  expect(page).toContain("Soup by the sea (Alex)");
  expect(page).not.toContain("Rosa");
});

test("it is not offered once someone has left or deleted their account", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await pair("romantic", sam, alex);
  await threeOpened(id, sam, alex);
  const s = await signedInPage(browser, sam.email, `/connections/${id}`);
  await expect(card(s)).toBeVisible();

  const gone = async () => {
    for (const path of ["/connections", `/connections/${id}`]) {
      await s.goto(path);
      await expect(s.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(card(s)).toHaveCount(0);
    }
    await s.goto(lookBack(id));
    await s.waitForURL((u) => u.pathname === `/connections/${id}`);
    await expect(s.getByRole("heading", { name: "This connection is archived" })).toBeVisible();
    expect(await sent(s, lookBack(id))).not.toMatch(/birthday pie|Best meal/);
  };
  await admin.from("connections").update({ status: "archived" }).eq("id", id);
  await gone();
  const { error } = await admin.auth.admin.deleteUser(alex.id);
  expect(error).toBeNull();
  await gone();
});

test("the rest of the year there is no card, and an old link opens the history", async ({ browser }) => {
  const sam = await makeUser("sam", "Sam");
  const alex = await makeUser("alex", "Alex");
  const id = await pair("romantic", sam, alex);
  await threeOpened(id, sam, alex);
  const s = await signedInPage(browser, sam.email, "/connections");
  await expect(card(s)).toBeVisible();
  for (const path of ["/connections", `/connections/${id}`]) {
    await s.goto(FEBRUARY + path);
    await expect(s.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(card(s)).toHaveCount(0);
  }
  await s.goto(FEBRUARY + lookBack(id));
  await s.waitForURL(/\/history$/);
  await expect(s.locator("body")).toContainText("3 reveals so far");
});
