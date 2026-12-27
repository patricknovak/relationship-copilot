import { expect, test } from "@playwright/test";

const SITE = "https://relationshipcopilot.com";
const DATE = "/questions/new-year/date-we-have-never-had";
const DATE_WORDS = "What's a date we've never had that you'd want to try?";

// One New Year question on its own page (app/questions/new-year/[id]).
test.describe("One New Year question", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => localStorage.setItem("rc-analytics-consent", "denied"));
  });

  test("two people go through them one at a time, and Back returns to the list", async ({ page }) => {
    await page.goto("/questions/new-year");
    await page.getByRole("link", { name: "What's a goal of mine you'd like to help with?" }).click();
    await expect(page).toHaveURL(/\/questions\/new-year\/goal-of-mine$/);
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText("What's a goal of mine you'd like to help with?");
    await expect(page.getByText("8 of 8")).toBeVisible();
    // The question and the way on both fit on a phone without scrolling.
    await expect(page.getByRole("link", { name: "Another question" })).toBeInViewport();

    // After the last one for couples comes the first one for couples.
    await page.getByRole("link", { name: "Another question" }).click();
    await expect(page).toHaveURL(/\/memory-that-makes-you-smile$/);
    await expect(h1).toHaveText("What's a memory of us that makes you smile?");
    await page.getByRole("link", { name: "Another question" }).click();
    await expect(page).toHaveURL(/\/proud-to-be-with-me$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/questions\/new-year$/);
  });

  test("sending one sends that question and its own address", async ({ page }) => {
    await page.goto(DATE);
    await expect(async () => {
      await page.getByRole("button", { name: "Send this question" }).click({ timeout: 1000 });
      await expect(page.getByRole("link", { name: "WhatsApp" })).toBeVisible({ timeout: 1000 });
    }).toPass();
    const href = await page.getByRole("link", { name: "WhatsApp" }).getAttribute("href");
    expect(new URL(href!).searchParams.get("text")).toBe(`${DATE_WORDS} ${SITE}${DATE}`);
  });

  test("the link preview shows the question, and search engines get the list", async ({ page, request }) => {
    await page.goto(DATE);
    const meta = (key: string) => page.locator(`meta[property="${key}"], meta[name="${key}"]`);
    await expect(meta("og:title")).toHaveAttribute("content", DATE_WORDS);
    await expect(meta("twitter:title")).toHaveAttribute("content", DATE_WORDS);
    await expect(meta("og:url")).toHaveAttribute("content", `${SITE}${DATE}`);
    await expect(meta("og:image")).toHaveCount(1);
    await expect(meta("og:image")).toHaveAttribute("content", `${SITE}${DATE}/preview.png`);
    await expect(meta("twitter:image")).toHaveAttribute("content", `${SITE}${DATE}/preview.png`);
    await expect(meta("twitter:card")).toHaveAttribute("content", "summary_large_image");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/questions/new-year`);

    const card = await request.get(`${DATE}/preview.png`);
    expect(card.status()).toBe(200);
    expect(card.headers()["content-type"]).toContain("image/png");
    expect((await card.body()).length).toBeGreaterThan(5_000);
  });

  test("starting a private pair opens on the right kind of pair", async ({ page }) => {
    await page.goto("/questions/new-year/learned-from-me");
    await page.getByRole("link", { name: "Start a connection" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe("/connections/new?type=friend&list=friends");
  });

  test("an address that is not on the list is a plain not-found page", async ({ request }) => {
    const page = await request.get("/questions/new-year/zebra-violet-words");
    expect(page.status()).toBe(404);
    expect((await request.get("/questions/new-year/zebra-violet-words/preview.png")).status()).toBe(404);
  });
});
