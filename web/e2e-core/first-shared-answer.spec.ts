import { expect, test } from "@playwright/test";
import {
  CRON_SECRET,
  admin,
  answerAll,
  daytimeZone,
  emailsTo,
  expectAnswerCount,
  inviteCodeFor,
  makeUser,
  pinDailyToFreeText,
  signedInPage,
  waitForEmail,
} from "./helpers";

// The shortest way from "Invite your person" to a first reveal: one question
// each, on a phone. The gate itself is covered in core-loop.spec.ts and
// supabase/tests; here we check that nothing sends either person round the
// long way (20 required questions) or leaves them at a dead end.

test("one answer each: the inviter answers while waiting, the joiner lands on that question", async ({
  browser,
}) => {
  const stamp = Date.now();
  const SAM_WORDS = `Sam early answer ${stamp}`;
  const ALEX_WORDS = `Alex first answer ${stamp}`;
  const sam = await makeUser("sam-first", ""); // straight from "Invite your person"
  const alex = await makeUser("alex-first", "Alex");

  // The create form asks for the missing name, so the invite carries it.
  const s = await signedInPage(browser, sam.email, "/connections/new");
  await s.getByText(/sibling/i).first().click();
  await s.getByLabel("Your name").fill("Sam");
  await s.getByRole("button", { name: /create & get invite link/i }).click();
  await s.waitForURL(/\/connections\/[0-9a-f-]{36}#invite$/);
  const connectionId = s.url().split("/").pop()!.split("#")[0]!;
  // The share buttons are on screen, not scrolled past.
  await expect(s.getByRole("heading", { name: "Waiting for your person" })).toBeInViewport();
  await expect(s.getByRole("button", { name: "Copy link" })).toBeInViewport();
  await expect(s.getByText("What should we call you?")).toHaveCount(0);

  // One question, not twenty.
  await pinDailyToFreeText(connectionId);
  await s.getByRole("button", { name: "Answer one question" }).click();
  await s.waitForURL(/\/prompts\//);
  const questionPath = new URL(s.url()).pathname;
  await s.goto(questionPath);
  await expect(s.locator("textarea")).toHaveCount(1);
  await answerAll(s, SAM_WORDS);
  await expect(s.getByRole("heading", { name: "Your answer is in." })).toBeVisible();
  await expect(s.getByText(/We'll email you when they join/)).toBeVisible();
  await expectAnswerCount(sam.id, 1);
  // Alone, it stays open: nothing reveals.
  const instanceId = questionPath.split("/").pop()!;
  const status = async () =>
    (await admin.from("prompt_instances").select("status").eq("id", instanceId).single()).data
      ?.status;
  expect(await status()).toBe("open");

  // Back on the connection, the message to send now says so.
  await s.getByRole("link", { name: "Invite your person" }).click();
  await s.waitForURL(new RegExp(`/connections/${connectionId}#invite$`));
  await expect(s.getByRole("heading", { name: "Your answer is in." })).toBeVisible();
  const sms = await s.getByRole("link", { name: "Messages" }).getAttribute("href");
  expect(decodeURIComponent(sms!)).toContain("I've already answered mine");
  expect(decodeURIComponent(sms!)).toContain("starts with one question");

  // Signed out, the invite says who it is from and how small the first step is.
  const code = await inviteCodeFor(connectionId);
  const visitor = await (await browser.newContext()).newPage();
  await visitor.goto(`/invite/${code}`);
  await expect(visitor.getByRole("heading", { name: "Sam invited you to connect" })).toBeVisible();
  await expect(visitor.getByText(/It starts with one question/)).toBeVisible();
  await expect(visitor.getByText(/^Sam has already answered/)).toBeVisible();
  await expect(visitor.locator("body")).not.toContainText(SAM_WORDS);

  // One question counts as a first answer, and as one given before the join.
  const { data: steps } = await admin
    .from("connection_funnel_steps")
    .select("step")
    .eq("connection_id", connectionId);
  expect(steps?.map((r) => r.step)).toEqual(
    expect.arrayContaining(["first_question_answered", "answered_before_join"]),
  );

  // Alex joins and lands on the very question Sam answered, without Sam's words.
  const a = await signedInPage(browser, alex.email, `/invite/${code}`);
  await a.waitForURL(new RegExp(`${questionPath}$`));
  await expect(a.getByRole("heading", { name: "They're ready when you are." })).toBeVisible();
  await expect(a.locator("textarea")).toHaveCount(1);
  await expect(a.locator("body")).not.toContainText(SAM_WORDS);
  expect(await status()).toBe("open");

  // One answer, and both are side by side.
  await a.goto(questionPath);
  await answerAll(a, ALEX_WORDS);
  await expect(a.getByRole("heading", { name: "You revealed together." })).toBeVisible();
  await expect(a.locator("body")).toContainText(SAM_WORDS);
  await expect(a.locator("body")).toContainText(ALEX_WORDS);
  await waitForEmail(sam.email, /^You and Alex both answered/);

  // Later, Alex taps the same link in their messages, signed out: a way back
  // in, not "ask for a new link".
  await visitor.goto(`/invite/${code}`);
  await expect(visitor.getByRole("link", { name: "Sign in to your connection" })).toHaveAttribute(
    "href",
    "/login?next=/connections",
  );
});

test("a joiner nobody has answered for starts on today's single question", async ({ browser }) => {
  const sam = await makeUser("sam-plain", "Sam");
  const alex = await makeUser("alex-plain", "Alex");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  await expect(s.getByLabel("Your name")).toHaveCount(0); // already has one
  await s.getByText(/friend/i).first().click();
  await s.getByRole("button", { name: /create & get invite link/i }).click();
  await s.waitForURL(/\/connections\/[0-9a-f-]{36}#invite$/);
  const connectionId = s.url().split("/").pop()!.split("#")[0]!;

  const a = await signedInPage(browser, alex.email, `/invite/${await inviteCodeFor(connectionId)}`);
  await a.waitForURL(new RegExp(`/connections/${connectionId}/prompts/`));
  await a.goto(a.url());
  await expect(a.getByText("Question 1 of 1")).toBeVisible();
  await answerAll(a, "Alex goes first");
  await expect(a.getByRole("heading", { name: /waiting on them/i })).toBeVisible();
  await expect(a.getByText(/We'll email you when you've both answered/)).toBeVisible();
  await waitForEmail(sam.email, /^Alex answered — your turn/);
});

test("an inviter whose person hasn't joined gets one email, two days on, and only for a recent invite", async ({
  browser,
  request,
}) => {
  const invite = async (email: string) => {
    const p = await signedInPage(browser, email, "/connections/new");
    await p.getByText(/friend/i).first().click();
    await p.getByRole("button", { name: /create & get invite link/i }).click();
    await p.waitForURL(/\/connections\/[0-9a-f-]{36}#invite$/);
    return { p, connectionId: p.url().split("/").pop()!.split("#")[0]! };
  };
  const madeHoursAgo = async (connectionId: string, hours: number) => {
    const at = Date.now() - hours * 3_600_000;
    const { error } = await admin
      .from("connections")
      .update({
        timezone: daytimeZone(),
        created_at: new Date(at).toISOString(),
        invite_expires_at: new Date(at + 14 * 86_400_000).toISOString(),
      })
      .eq("id", connectionId);
    expect(error).toBeNull();
  };
  const sam = await makeUser("sam-waiting", "Sam");
  const old = await makeUser("old-waiting", "Olive");
  const mine = await invite(sam.email);
  const theirs = await invite(old.email);
  await madeHoursAgo(mine.connectionId, 50);
  await madeHoursAgo(theirs.connectionId, 24 * 9); // the backlog on the first run

  const tick = async () => {
    const res = await request.post("/api/cron/turn-reminder", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    });
    expect(res.status()).toBe(200);
    return res.json();
  };
  const report = await tick();
  expect(report.invite.status).toBe("ok");
  const mail = await waitForEmail(sam.email, /^Your invite is still open/);
  expect(mail.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  await tick();
  expect(await emailsTo(sam.email, /./)).toHaveLength(1);
  expect(await emailsTo(old.email, /./)).toHaveLength(0);

  // The list says what they can do, and the email's button opens the share
  // buttons.
  await mine.p.goto("/connections");
  await expect(mine.p.getByText(/send them the link again/)).toBeVisible();
  await expect(mine.p.getByText("Nothing waiting on you right now.")).toHaveCount(0);
  const link = new URL(/Open your invite: (\S+)/.exec(mail.text)![1]!);
  expect(link.hash).toBe("#invite");
  await mine.p.goto(`${link.pathname}${link.search}${link.hash}`);
  await expect(mine.p.getByRole("button", { name: "Copy link" })).toBeInViewport();
});

test("a joiner who drifts off hears once that an early answer is waiting", async ({
  browser,
  request,
}) => {
  const stamp = Date.now();
  const sam = await makeUser("sam-early", "Sam");
  const alex = await makeUser("alex-early", "Alex");
  const s = await signedInPage(browser, sam.email, "/connections/new");
  await s.getByText(/friend/i).first().click();
  await s.getByRole("button", { name: /create & get invite link/i }).click();
  await s.waitForURL(/\/connections\/[0-9a-f-]{36}#invite$/);
  const connectionId = s.url().split("/").pop()!.split("#")[0]!;
  await pinDailyToFreeText(connectionId);
  await s.getByRole("button", { name: "Answer one question" }).click();
  await s.waitForURL(/\/prompts\//);
  const questionPath = new URL(s.url()).pathname;
  await s.goto(questionPath);
  await answerAll(s, `Sam waits ${stamp}`);
  await expectAnswerCount(sam.id, 1);
  const a = await signedInPage(browser, alex.email, `/invite/${await inviteCodeFor(connectionId)}`);
  await a.waitForURL(new RegExp(`${questionPath}$`));

  // Move it all two days back, somewhere it is daytime now.
  const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  const results = await Promise.all([
    admin.from("connections").update({ timezone: daytimeZone() }).eq("id", connectionId),
    admin.from("prompt_responses").update({ submitted_at: hoursAgo(49) }).eq("user_id", sam.id),
    admin
      .from("connection_members")
      .update({ joined_at: hoursAgo(48) })
      .eq("connection_id", connectionId)
      .eq("user_id", alex.id),
  ]);
  for (const r of results) expect(r.error).toBeNull();

  const tick = async () => {
    const res = await request.post("/api/cron/turn-reminder", {
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    });
    expect(res.status()).toBe(200);
  };
  await tick();
  const mail = await waitForEmail(alex.email, /^Sam's answers are ready when you are/);
  expect(mail.text).toContain(questionPath);
  expect(mail.text).not.toContain(`Sam waits ${stamp}`);
  await tick();
  expect(await emailsTo(alex.email, /^Sam's answers are ready/)).toHaveLength(1);
  expect(await emailsTo(sam.email, /answers are ready/)).toHaveLength(0);
});
