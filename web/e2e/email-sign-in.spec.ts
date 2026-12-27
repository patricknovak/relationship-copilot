import { expect, test, type Page } from "@playwright/test";

// The parts of email sign-in that only go wrong on the real site: the
// "are you a person" check not loading, and something else opening the emailed
// link before its owner does.
const CHECK = /^https:\/\/challenges\.cloudflare\.com\//;
const STUCK = /check that you're a person didn't load/;
const INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0";

const passes = `window.turnstile = {
  render: (el, o) => { setTimeout(() => o.callback("token"), 20); return "w"; },
  remove: () => {},
};`;

async function openEmail(page: Page) {
  await page.addInitScript(() => localStorage.setItem("rc-analytics-consent", "denied"));
  await page.goto("/login?next=/connections/new");
  await page.waitForLoadState("networkidle");
  const toggle = page.getByRole("button", { name: "Or use email instead" });
  if (await toggle.isVisible()) await toggle.click();
}

test.describe("Signing in by email", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const [how, body] of [
    ["is blocked", null],
    ["is swapped for an empty script", ""],
  ] as const) {
    test(`when the check ${how}, the page says so and trying again works`, async ({ page }) => {
      await page.route(CHECK, (r) =>
        body === null ? r.abort() : r.fulfill({ contentType: "text/javascript", body }),
      );
      await openEmail(page);
      await expect(page.getByText(STUCK)).toBeVisible();
      await expect(page.getByText(/or continue with Google/)).toBeVisible();
      const send = page.getByRole("button", { name: "Email me a secure link" });
      await expect(send).toBeDisabled();

      await page.unroute(CHECK);
      await page.route(CHECK, (r) => r.fulfill({ contentType: "text/javascript", body: passes }));
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(send).toBeEnabled();
      await expect(page.getByText(STUCK)).toHaveCount(0);
    });
  }

  test("nothing is said when the check works", async ({ page }) => {
    await page.route(CHECK, (r) => r.fulfill({ contentType: "text/javascript", body: passes }));
    await openEmail(page);
    await expect(page.getByRole("button", { name: "Email me a secure link" })).toBeEnabled();
    await expect(page.getByText(STUCK)).toHaveCount(0);
  });

  test("looking at a sign-in link does not run the sign-in", async ({ request }) => {
    for (const path of ["/auth/confirm", "/auth/callback"]) {
      const res = await request.head(`${path}?token_hash=x&type=email&next=%2Faccount`, {
        maxRedirects: 0,
      });
      expect(res.status(), path).toBe(200);
      expect(res.headers()["location"], path).toBeUndefined();
    }
  });

  test.describe("inside another app", () => {
    test.use({ userAgent: INSTAGRAM });
    test("it points to the normal browser, not to Google", async ({ page }) => {
      await page.route(CHECK, (r) => r.abort());
      await openEmail(page);
      await expect(page.getByText(STUCK)).toBeVisible();
      await expect(page.getByText(/or open this page in your normal browser/)).toBeVisible();
      await expect(page.getByText(/continue with Google/)).toHaveCount(0);
    });
  });
});
