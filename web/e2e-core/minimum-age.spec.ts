import { expect, test } from "@playwright/test";
import { admin, makeUser, signedInPage } from "./helpers";

// The Terms and Privacy pages say 13. The browser's own date check and the
// server both hold to it, and an account from before the check still works.

const year = new Date().getUTCFullYear();
const CHILD = `${year - 10}-01-01`;

test("a birthday under 13 is turned away, by the form and by the server", async ({ browser }) => {
  const sam = await makeUser("sam-age", "");
  const birthday = async () =>
    (await admin.from("profiles").select("display_name, birthday").eq("id", sam.id).single()).data;
  const s = await signedInPage(browser, sam.email, "/onboarding");
  await s.getByLabel("Your name").fill("Sam");
  await s.getByText("Add more about you (optional)").click();
  await expect(s.getByText("You need to be 13 or older to use Relationship Copilot.")).toBeVisible();
  const field = s.getByLabel(/^Birthday/);
  await field.fill(CHILD);
  await s.getByRole("button", { name: "Continue" }).click();
  await expect(s).toHaveURL(/\/onboarding/);
  expect(await field.evaluate((el: HTMLInputElement) => el.validity.rangeOverflow)).toBe(true);

  // Without the browser's check, the server says the same, kindly.
  await field.evaluate((el) => el.removeAttribute("max"));
  await s.getByRole("button", { name: "Continue" }).click();
  await s.waitForURL(/error=age/);
  await expect(s.getByText(/for people 13 and older, so we can't save that birthday/)).toBeVisible();
  expect((await birthday())?.birthday).toBeNull();

  await s.getByLabel("Your name").fill("Sam");
  await s.getByLabel(/^Birthday/).fill("1990-05-04");
  await s.getByRole("button", { name: "Continue" }).click();
  await s.waitForURL(/\/connections\/new/);
  expect(await birthday()).toEqual({ display_name: "Sam", birthday: "1990-05-04" });
});

test("an account that already has a younger birthday can still edit its profile", async ({ browser }) => {
  const alex = await makeUser("alex-age", "Alex");
  await admin.from("profiles").update({ birthday: CHILD }).eq("id", alex.id);
  const a = await signedInPage(browser, alex.email, "/onboarding?next=/account");
  await a.getByLabel("Your name").fill("Lex");
  await a.getByRole("button", { name: "Save and continue" }).click();
  await a.waitForURL((url) => url.pathname === "/account"); // not ?next=/account
  const { data } = await admin
    .from("profiles")
    .select("display_name, birthday")
    .eq("id", alex.id)
    .single();
  expect(data).toEqual({ display_name: "Lex", birthday: CHILD });
});
