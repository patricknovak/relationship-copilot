import { expect, test } from "@playwright/test";

const WORDS = "The mornings, before anyone else is up. Zebra-violet-42.";

// One real question before sign-up (components/TryQuestion.tsx).
test.describe("Try one question", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => localStorage.setItem("rc-analytics-consent", "denied"));
  });

  test("a stranger answers on the home page, and the words never leave the tab", async ({
    page,
    context,
  }) => {
    const sent: string[] = [];
    context.on("request", (r) => sent.push(`${r.url()} ${r.postData() ?? ""}`));

    await page.goto("/");
    await page.getByRole("link", { name: "Try one question" }).click();
    const card = page.getByRole("region", { name: "Try one question" });
    await card.getByText("Friend", { exact: true }).click();
    await card.getByRole("textbox").fill(WORDS);
    await card.getByRole("button", { name: "I've answered" }).click();

    await expect(card.getByText(WORDS)).toBeVisible();
    await expect(card.getByText(/Their answer would be here/)).toBeVisible();

    // Sign-up opens on the kind of pair they picked.
    await card.getByRole("link", { name: "Invite your friend" }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
    expect(new URL(page.url()).searchParams.get("next")).toBe(
      "/connections/new?type=friend&list=friends",
    );
    await expect(page.getByText("You need to be 13 or older.")).toBeVisible();

    // Back again: still there in this tab, gone in another one.
    await page.goto("/");
    await expect(card.getByRole("textbox")).toHaveValue(WORDS);
    const other = await context.newPage();
    await other.goto("/");
    await expect(
      other.getByRole("region", { name: "Try one question" }).getByRole("textbox"),
    ).toHaveValue("");
    expect(await other.evaluate(() => JSON.stringify({ ...localStorage }) + document.cookie)).not.toContain(
      "Zebra",
    );

    expect(sent.filter((s) => s.includes("Zebra"))).toEqual([]);
  });

  test("words typed before the page's scripts arrive are kept", async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/*", async (route) => {
      if (route.request().resourceType() === "script") await held;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    const card = page.getByRole("region", { name: "Try one question" });
    await card.getByRole("textbox").fill(WORDS);
    release();
    await page.waitForLoadState("load");
    await expect(async () => {
      await card.getByRole("button", { name: "I've answered" }).click({ timeout: 1000 });
      await expect(card.getByText("That's your half.")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await expect(card.getByText(WORDS)).toBeVisible();
  });

  test("an empty answer asks for a few words", async ({ page }) => {
    await page.goto("/questions/new-year");
    const card = page.getByRole("region", { name: "Try one question" });
    await card.getByRole("button", { name: "I've answered" }).click();
    await expect(card.getByRole("alert")).toContainText("Write a few words first");
    await expect(card.getByRole("textbox")).toBeFocused();
  });

  test("a worrying answer gets support, not a push to invite", async ({ page }) => {
    await page.goto("/");
    const card = page.getByRole("region", { name: "Try one question" });
    await card.getByRole("textbox").fill("I'm scared of my partner");
    await card.getByRole("button", { name: "I've answered" }).click();
    await expect(card.getByText(/988 Suicide/)).toBeVisible();
    await expect(card.getByRole("link", { name: /^Invite/ })).toHaveCount(0);
  });

  test("the New Year list is indexable and leads to the same card", async ({ page, request }) => {
    await page.goto("/questions/new-year");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "New Year questions for the people you love",
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      "https://relationshipcopilot.com/questions/new-year",
    );
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    await expect(page.locator('meta[name="description"]')).toHaveCount(1);
    await expect(page.getByRole("region", { name: "Try one question" })).toBeVisible();
    expect(await (await request.get("/sitemap.xml")).text()).toContain("/questions/new-year<");
  });
});
