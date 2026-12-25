import { expect, test, type Page } from "@playwright/test";
import {
  inviteCodeFor,
  makeUser,
  pinDailyToFreeText,
  signedInPage,
  startConnection,
} from "./helpers";

// An unsent answer stays on the device while its writer is signed in, and
// goes when they sign out, switch account or delete the account there.

const drafts = (p: Page) =>
  p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("rc-draft-")).length);

async function withDraft(page: Page, connectionId: string): Promise<string> {
  await pinDailyToFreeText(connectionId);
  await page.getByRole("button", { name: "Answer one question" }).click();
  await page.waitForURL(/\/prompts\//);
  await page.goto(page.url());
  await page.locator("textarea").fill("Not ready to share this");
  await expect.poll(() => drafts(page)).toBe(1);
  await page.reload();
  await expect(page.locator("textarea")).toHaveValue("Not ready to share this");
  await expect(page.getByText(/your unsent draft was restored/)).toBeVisible();
  return page.url();
}

test("a draft survives reloads and is gone after signing out", async ({ browser }) => {
  const sam = await makeUser("sam-draft", "Sam");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  await withDraft(s, await startConnection(s, /friend/i));
  await s.evaluate(() => localStorage.setItem("theme", "dark"));

  await s.getByRole("button", { name: "Open menu" }).click();
  await s.getByRole("button", { name: "Sign out" }).click();
  await s.waitForURL((url) => url.pathname === "/");
  expect(await drafts(s)).toBe(0);
  expect(await s.evaluate(() => localStorage.getItem("theme"))).toBe("dark");
});

test("switching account from an invite, or deleting the account, clears drafts too", async ({
  browser,
}) => {
  const sam = await makeUser("sam-switch", "Sam");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const connectionId = await startConnection(s, /friend/i);
  await withDraft(s, connectionId);
  await s.goto(`/invite/${await inviteCodeFor(connectionId)}`);
  await s.getByRole("button", { name: "Sign out so they can join" }).click();
  await s.waitForURL(/\/login/);
  expect(await drafts(s)).toBe(0);

  const alex = await makeUser("alex-delete", "Alex");
  const a = await signedInPage(browser, alex.email, "/connections/new");
  await withDraft(a, await startConnection(a, /friend/i));
  await a.goto("/account");
  await a.getByLabel(/to confirm/).fill("DELETE");
  await a.getByRole("button", { name: "Permanently delete my account" }).click();
  await a.waitForURL((url) => url.pathname === "/");
  await expect.poll(() => drafts(a)).toBe(0);
});
