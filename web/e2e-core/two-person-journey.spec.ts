import { expect, test } from "@playwright/test";
import {
  admin,
  answerAll,
  emailsTo,
  expectAnswerCount,
  inviteCodeFor,
  makeUser,
  pinDailyToFreeText,
  signedInPage,
  startConnection,
} from "./helpers";

// The awkward turns on the way to a first shared answer: a slow phone, an
// invite opened inside another app, the wrong account signed in, an old link,
// and someone leaving half-way.

const PHONE = { viewport: { width: 390, height: 844 } };
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";
const INSTAGRAM = `${IOS} Mobile/15E148 Instagram 350.0.0.0 (iPhone15,2; iOS 18_1; en_US)`;
const FACEBOOK_ANDROID =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0;]";

test("words typed before the page has finished loading count, and the draft survives a reload", async ({
  browser,
}) => {
  const sam = await makeUser("sam-slow", "Sam");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const connectionId = await startConnection(s, /friend/i);
  await pinDailyToFreeText(connectionId);
  await s.getByRole("button", { name: "Answer one question" }).click();
  await s.waitForURL(/\/prompts\//);
  const question = s.url();

  // The page arrives; its scripts are still on their way.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await s.route(/\.js(\?|$)/, async (route) => {
    await held;
    await route.continue();
  });
  await s.goto(question, { waitUntil: "commit" });
  await s.locator("textarea").fill("Typed on a slow train");
  release();

  const share = s.getByRole("button", { name: /share when ready/i });
  await expect(share).toBeEnabled();
  await expect(s.locator("textarea")).toHaveValue("Typed on a slow train");
  await s.unroute(/\.js(\?|$)/);
  await s.reload();
  await expect(s.locator("textarea")).toHaveValue("Typed on a slow train");
  await share.click();
  await expectAnswerCount(sam.id, 1);

  // The form is gone; focus is on the new screen's heading, not lost.
  await expect(s.getByRole("heading", { name: "Your answer is in." })).toBeFocused();
  await expect(s).toHaveTitle(/^Your question/);
});

test("changing a saved answer before the page has finished loading replaces it", async ({ browser }) => {
  const sam = await makeUser("sam-edits", "Sam");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const connectionId = await startConnection(s, /friend/i);
  await pinDailyToFreeText(connectionId);
  const { data: daily } = await admin
    .from("prompt_instances")
    .select("id")
    .eq("connection_id", connectionId)
    .eq("kind", "daily")
    .single();
  const { error } = await admin
    .from("prompt_instances")
    .update({
      questions: [
        { id: "q1", text: "How close did today feel?", format: "scale", min: 1, max: 5 },
        { id: "q2", text: "What helped?", format: "free_text" },
      ],
    })
    .eq("id", daily!.id);
  expect(error).toBeNull();
  const question = `/connections/${connectionId}/prompts/${daily!.id}`;
  await s.goto(question);
  await s.locator("label", { hasText: /^3$/ }).click();
  await s.locator("textarea").fill("You called me.");
  await s.getByRole("button", { name: /share when ready/i }).click();
  await expectAnswerCount(sam.id, 1);
  await expect(s.getByRole("button", { name: /update my answers/i })).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await s.route(/\.js(\?|$)/, async (route) => {
    await held;
    await route.continue();
  });
  await s.goto(question, { waitUntil: "commit" });
  await s.locator("label", { hasText: /^4$/ }).click();
  await s.locator("textarea").fill("You called me twice.");
  release();

  // Only the running form writes the draft, so this waits for the script.
  const draft = () =>
    s.evaluate(
      (key) => JSON.parse(localStorage.getItem(key) ?? "null"),
      `rc-draft-${daily!.id}-${sam.id}`,
    );
  await expect.poll(draft).toEqual({ q1: "4", q2: "You called me twice." });
  await expect(s.getByRole("radio", { name: "4", exact: true })).toBeChecked();
  await s.getByRole("button", { name: /update my answers/i }).click();
  await expect
    .poll(
      async () =>
        (await admin.from("prompt_responses").select("answers").eq("user_id", sam.id).single()).data
          ?.answers,
    )
    .toEqual({ q1: "4", q2: "You called me twice." });
});

test("an invite opened inside another app shows the way to a real browser", async ({ browser }) => {
  const sam = await makeUser("sam-inapp", "Sam");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const code = await inviteCodeFor(await startConnection(s, /friend/i));

  const insta = await (await browser.newContext({ ...PHONE, userAgent: INSTAGRAM })).newPage();
  await insta.goto(`/invite/${code}`);
  await expect(insta.getByRole("heading", { name: "Sam invited you to connect" })).toBeVisible();
  await expect(insta.getByText(/inside Instagram, where Google sign-in is blocked/)).toBeVisible();
  await expect(insta.getByRole("button", { name: "Copy link" })).toBeVisible();
  await insta.getByRole("link", { name: "Or stay here and use email" }).click();
  await insta.waitForURL(/\/login/);
  await expect(insta.getByRole("button", { name: /continue with google/i })).toHaveCount(0);
  await expect(insta.getByLabel("Email address")).toBeVisible();

  const fb = await (await browser.newContext({ ...PHONE, userAgent: FACEBOOK_ANDROID })).newPage();
  await fb.goto(`/invite/${code}`);
  const href = await fb.getByRole("link", { name: "Open in browser" }).getAttribute("href");
  expect(href).toContain(`/invite/${code}#Intent;scheme=http`);

  // Everyone else sees the plain button.
  const normal = await (await browser.newContext(PHONE)).newPage();
  await normal.goto(`/invite/${code}`);
  await expect(normal.getByRole("link", { name: /accept & join free/i })).toBeVisible();
  await expect(normal.getByText(/Google sign-in is blocked/)).toHaveCount(0);
});

test("a mail filter that looks at the sign-in link first doesn't use it up", async ({
  browser,
  request,
}) => {
  const sam = await makeUser("sam-filter", "Sam");
  const alex = await makeUser("alex-filter", "Alex");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const connectionId = await startConnection(s, /friend/i);
  const code = await inviteCodeFor(connectionId);

  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email: alex.email,
  });
  if (error) throw error;
  const link = `/auth/confirm?token_hash=${data.properties.hashed_token}&type=email&next=${encodeURIComponent(`/invite/${code}`)}`;
  expect((await request.head(link, { maxRedirects: 0 })).status()).toBe(200);

  // Then Alex opens it, in a browser that has never seen the site.
  const a = await (await browser.newContext(PHONE)).newPage();
  await a.goto(link);
  await a.waitForURL(new RegExp(`/connections/${connectionId}`));
});

test("an invite tapped while already signed in asks first, and the account can be switched", async ({
  browser,
}) => {
  const sam = await makeUser("sam-shared", "Sam");
  const alex = await makeUser("alex-shared", "Alex");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const connectionId = await startConnection(s, /friend/i);
  const code = await inviteCodeFor(connectionId);
  const joined = async () =>
    (
      await admin
        .from("connection_members")
        .select("user_id")
        .eq("connection_id", connectionId)
        .not("joined_at", "is", null)
    ).data?.map((r) => r.user_id);

  // Alex is signed in on this phone already: one tap, not zero, because the
  // link works once and whoever is signed in would use it up.
  const a = await signedInPage(browser, alex.email, "/connections");
  await a.goto(`/invite/${code}`);
  const join = a.getByRole("button", { name: "Join as Alex" });
  await expect(join).toBeVisible();
  await a.waitForLoadState("networkidle");
  expect(await joined()).toEqual([sam.id]);

  // Not Alex: signed out here, and back to the same invite after sign-in.
  await a.getByRole("button", { name: "Not you? Use a different account" }).click();
  await a.waitForURL(/\/login\?/);
  expect(new URL(a.url()).searchParams.get("next")).toBe(`/invite/${code}`);
  await expect(a.getByRole("heading", { name: "Sam invited you" })).toBeVisible();
  await a.goto(`/invite/${code}`);
  await expect(a.getByRole("link", { name: /accept & join free/i })).toBeVisible();

  // Sam opening their own link on a phone they share gets the same way out.
  await s.goto(`/invite/${code}`);
  await expect(s.getByRole("heading", { name: "This link is for your person" })).toBeVisible();
  await expect(s.getByRole("button", { name: "Sign out so they can join" })).toBeVisible();

  const again = await signedInPage(browser, alex.email, "/connections");
  await again.goto(`/invite/${code}`);
  await again.getByRole("button", { name: "Join as Alex" }).click();
  await again.waitForURL(new RegExp(`/connections/${connectionId}/prompts/`));
  expect(await joined()).toHaveLength(2);
});

test("your own expired link offers a new one instead of telling you to ask yourself", async ({
  browser,
}) => {
  const sam = await makeUser("sam-expired", "Sam");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const connectionId = await startConnection(s, /friend/i);
  const code = await inviteCodeFor(connectionId);
  await admin
    .from("connections")
    .update({ invite_expires_at: new Date(Date.now() - 1000).toISOString() })
    .eq("id", connectionId);
  await s.goto(`/invite/${code}`);
  await expect(s.getByRole("heading", { name: "Your invite link has expired" })).toBeVisible();
  await s.getByRole("link", { name: "Get a new link" }).click();
  await s.waitForURL(new RegExp(`/connections/${connectionId}#invite$`));

  // Anyone else still hears who to ask.
  const visitor = await (await browser.newContext(PHONE)).newPage();
  await visitor.goto(`/invite/${code}`);
  await expect(visitor.getByText(/Ask the person who invited you/)).toBeVisible();
});

test("when one person leaves, the other isn't asked to answer, and nothing reveals or emails", async ({
  browser,
}) => {
  const SAM_WORDS = `Sam before leaving ${Date.now()}`;
  const sam = await makeUser("sam-leaves", "Sam");
  const alex = await makeUser("alex-stays", "Alex");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  const connectionId = await startConnection(s, /friend/i);
  await pinDailyToFreeText(connectionId);
  await s.getByRole("button", { name: "Answer one question" }).click();
  await s.waitForURL(/\/prompts\//);
  await s.goto(s.url());
  await answerAll(s, SAM_WORDS);
  await expectAnswerCount(sam.id, 1);

  const a = await signedInPage(browser, alex.email, `/invite/${await inviteCodeFor(connectionId)}`);
  await a.waitForURL(/\/prompts\//);
  await a.goto(a.url());
  await a.locator("textarea").fill("Half-way through");

  // Sam leaves while Alex is still writing.
  await s.goto(`/connections/${connectionId}`);
  await s.getByText("Leave this connection", { exact: true }).click();
  await s.getByRole("button", { name: "Yes, leave this connection" }).click();
  await s.waitForURL(/\/connections$/);

  await a.getByRole("button", { name: /share when ready/i }).click();
  await expect(a.getByText(/This connection has been archived/)).toBeVisible();
  await expectAnswerCount(alex.id, 0);
  await expect(a.locator("body")).not.toContainText(SAM_WORDS);

  await a.reload();
  await expect(a.getByRole("heading", { name: "This connection is archived" })).toBeVisible();
  await expect(a.locator("textarea")).toHaveCount(0);
  await expect(a.getByRole("button", { name: /nudge/i })).toHaveCount(0);
  await expect(a.locator("body")).not.toContainText(SAM_WORDS);

  const { data } = await admin
    .from("prompt_instances")
    .select("status")
    .eq("connection_id", connectionId)
    .eq("kind", "daily");
  expect(data?.map((r) => r.status)).toEqual(["open"]);
  expect(await emailsTo(sam.email, /both answered|your turn/)).toHaveLength(0);
});
