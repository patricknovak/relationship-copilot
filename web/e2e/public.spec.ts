import { expect, test } from "@playwright/test";

test.describe("Public marketing surfaces", () => {
  test("landing shows brand, headline, and primary CTA", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: /Relationship\s+Copilot/i }).first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /Invite your person|Start free/i }).first(),
    ).toBeVisible();
    // JSON-LD for SoftwareApplication / Offer stays on the homepage.
    const jsonLd = page.locator('script[type="application/ld+json"]');
    await expect(jsonLd).toHaveCount(1);
    const raw = await jsonLd.first().textContent();
    expect(raw).toContain("Relationship Copilot");
    expect(raw).toMatch(/18(\.00)?/);
  });

  test("pricing lists Free and Premium without charging", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page.getByRole("heading", { name: /pricing/i })).toBeVisible();
    await expect(page.getByText("$0")).toBeVisible();
    await expect(page.getByText("$18/mo")).toBeVisible();
    // Signed-out: Free CTA goes to login; Premium CTA is login or checkout form.
    await expect(page.getByRole("link", { name: /Get started/i })).toBeVisible();
    // Never auto-redirect into Stripe from a GET of /pricing.
    expect(page.url()).toContain("/pricing");
  });

  test("Safety is public, free, and has quick exit", async ({ page }) => {
    await page.goto("/safety");
    await expect(page.getByRole("heading", { name: /Safety/i })).toBeVisible();
    await expect(page.getByText("Call or text 988")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Quickly leave this page|Quick exit/i }),
    ).toBeVisible();
  });

  test("about, library, and a /for page render", async ({ page }) => {
    await page.goto("/about");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.goto("/library");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await page.goto("/for/partners");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("robots and sitemap are reachable", async ({ request }) => {
    const robots = await request.get("/robots.txt");
    expect(robots.ok()).toBeTruthy();
    expect(await robots.text()).toMatch(/Sitemap/i);

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.ok()).toBeTruthy();
    expect(await sitemap.text()).toContain("relationshipcopilot.com");
  });

  test("every kind of public page says what it is in <head>, to browsers and to Google", async ({
    request,
  }) => {
    const agents = {
      browser: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36",
      google: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    };
    for (const path of ["/questions", "/questions/mentors", "/questions/siblings", "/questions/friends", "/questions/new-year", "/for/siblings"]) {
      for (const [who, agent] of Object.entries(agents)) {
        const html = await (await request.get(path, { headers: { "user-agent": agent } })).text();
        const head = html.slice(0, html.indexOf("</head>"));
        expect(head, `${path} ${who}`).toMatch(/<title>[^<]+<\/title>/);
        expect(head, `${path} ${who}`).toContain('name="description"');
        expect(head, `${path} ${who}`).toContain(
          `rel="canonical" href="https://relationshipcopilot.com${path}"`,
        );
        expect(html, `${path} ${who}`).not.toContain('content="noindex');
      }
    }
  });

  test("the mentor list has one part for each side, and its links go somewhere", async ({
    page,
  }) => {
    await page.goto("/questions/mentors");
    const nav = page.getByRole("navigation", { name: "On this page" });
    await nav.getByRole("link", { name: "To ask your mentee" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Questions to ask your mentee" })).toBeInViewport();
    await expect(page.getByRole("heading", { level: 2, name: "Questions to ask your mentor" })).toHaveCount(1);
    await expect(page.getByText("What's a way you tend to get in your own way?")).toBeVisible();

    const more = page.getByRole("navigation", { name: "More question lists" });
    await expect(more.getByRole("link", { name: /New Year questions/ })).toHaveAttribute("href", "/questions/new-year");
    await more.getByRole("link", { name: "Questions to ask a friend" }).click();
    await expect(page).toHaveURL(/\/questions\/friends$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Questions to ask a friend");
  });

  test("crisis numbers on Safety are tappable", async ({ page }) => {
    await page.goto("/safety");
    await expect(
      page.getByRole("link", { name: "Call or text 988" }),
    ).toHaveAttribute("href", "tel:988");
    await expect(
      page.getByRole("link", { name: "Text HOME to 741741" }),
    ).toHaveAttribute("href", "sms:741741?&body=HOME");
  });

  test("public pages keep the share image when they set their own title", async ({
    request,
  }) => {
    for (const path of ["/pricing", "/safety", "/about", "/for/partners"]) {
      const html = await (await request.get(path)).text();
      expect(html, path).toMatch(/property="og:image" content="[^"]*\/opengraph-image/);
      expect(html, path).toMatch(/name="twitter:image" content="[^"]*\/opengraph-image/);
      expect(html, path).toContain('property="og:site_name" content="Relationship Copilot"');
    }
  });
});
