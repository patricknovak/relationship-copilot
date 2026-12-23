import { describe, expect, it } from "vitest";
import {
  buildPushCopy,
  ALL_OFF,
  buildNotificationEmail,
  DEFAULT_PREFS,
  parseNotificationPrefs,
  PREF_FOR_KIND,
  unsubscribeToken,
  unsubscribeUrl,
  verifyUnsubscribeToken,
  withNotificationPrefs,
} from "./notifications";

describe("parseNotificationPrefs", () => {
  it("defaults when the blob is empty or malformed", () => {
    expect(parseNotificationPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parseNotificationPrefs({})).toEqual(DEFAULT_PREFS);
    expect(parseNotificationPrefs("junk")).toEqual(DEFAULT_PREFS);
    expect(parseNotificationPrefs({ notifications: "no" })).toEqual(DEFAULT_PREFS);
  });

  it("reads explicit booleans and ignores other types", () => {
    expect(
      parseNotificationPrefs({
        notifications: { your_turn: false, daily_ready: true, revealed: "yes" },
      }),
    ).toEqual({ your_turn: false, revealed: true, daily_ready: true, discussion_reply: true });
  });
});

describe("withNotificationPrefs", () => {
  it("merges without clobbering unrelated keys", () => {
    const out = withNotificationPrefs(
      { theme: "dark", notifications: { daily_ready: true } },
      { your_turn: false },
    );
    expect(out.theme).toBe("dark");
    expect(out.notifications).toEqual({
      your_turn: false,
      revealed: true,
      daily_ready: true,
      discussion_reply: true,
    });
  });

  it("can switch everything off", () => {
    expect(withNotificationPrefs(null, ALL_OFF).notifications).toEqual(ALL_OFF);
  });
});

describe("buildNotificationEmail", () => {
  const base = {
    instanceUrl: "https://relationshipcopilot.com/connections/c/prompts/i",
    unsubscribeUrl: "https://relationshipcopilot.com/api/notifications/unsubscribe?u=x&t=y",
  };

  it("names the other person by first name only", () => {
    const e = buildNotificationEmail({ ...base, kind: "your_turn", themName: "Sam Rivera" });
    expect(e.subject).toBe("Sam answered — your turn");
    expect(e.text).toContain("Sam has answered");
    expect(e.text).not.toContain("Rivera");
  });

  it("falls back to 'your person'", () => {
    const e = buildNotificationEmail({ ...base, kind: "revealed", themName: "  " });
    expect(e.subject).toBe("You and your person both answered");
    // Sentence-initial stays capitalised.
    const turn = buildNotificationEmail({ ...base, kind: "your_turn", themName: null });
    expect(turn.subject).toBe("Your person answered — your turn");
  });

  it("includes the question text only for daily_ready and escapes HTML", () => {
    const e = buildNotificationEmail({
      ...base,
      kind: "daily_ready",
      themName: "Sam",
      questionText: "What's <one> thing?",
    });
    expect(e.text).toContain("What's <one> thing?");
    expect(e.html).toContain("What&#39;s &lt;one&gt; thing?");
    const noQ = buildNotificationEmail({
      ...base,
      kind: "your_turn",
      themName: "Sam",
      questionText: "should be ignored",
    });
    expect(noQ.text).not.toContain("should be ignored");
  });

  it("announces a joined partner", () => {
    const e = buildNotificationEmail({ ...base, kind: "partner_joined", themName: "Sam" });
    expect(e.subject).toBe("Sam joined you on Relationship Copilot");
    expect(PREF_FOR_KIND.partner_joined).toBe("your_turn");
    // The inviter may already have answered, and may never have opened the
    // first set, so neither email nor push says something was unlocked.
    const push = buildPushCopy("partner_joined", "Sam", "i");
    expect(`${e.subject} ${e.text} ${push.body}`).not.toMatch(/unlocked|first questions/i);
  });

  it("tells an inviter their invite is still open, once and without guilt", () => {
    const e = buildNotificationEmail({ ...base, kind: "invite_waiting", themName: "Sam Rivera" });
    expect(PREF_FOR_KIND.invite_waiting).toBe("your_turn");
    expect(e.subject).toBe("Your invite is still open");
    expect(e.text).toContain("the only email we'll send about this invite");
    expect(e.text).toContain(`Open your invite: ${base.instanceUrl}`);
    expect(e.html.match(/border-radius:999px/g)).toHaveLength(1); // one button
    // Nothing is sealed yet, and nobody has a name here.
    expect(e.text).not.toMatch(/No peeking|Sam/);
    expect(`${e.subject} ${e.text}`).not.toMatch(/still waiting|remind|forgot|don't miss|—/i);
    expect(buildPushCopy("invite_waiting", null, "i").tag).toBe(
      buildPushCopy("partner_joined", "Sam", "i").tag,
    );
  });

  it("starts a new pair without saying who hasn't answered", () => {
    for (const kind of ["first_question", "first_question_reminder"] as const) {
      const e = buildNotificationEmail({ ...base, kind, themName: "Sam Rivera", questionText: "ignored" });
      expect(PREF_FOR_KIND[kind]).toBe("your_turn");
      expect(e.subject.length).toBeLessThanOrEqual(50);
      expect(`${e.subject} ${e.text}`).toContain("Sam");
      expect(e.text).not.toContain("Rivera");
      expect(e.text).not.toContain("ignored");
      // The other person's silence is private, like their answers.
      expect(`${e.subject} ${e.text}`).not.toMatch(/hasn't|haven't|neither|no one|nobody has|still waiting/i);
    }
    const last = buildNotificationEmail({ ...base, kind: "first_question_reminder", themName: "Sam" });
    expect(last.text).toContain("the only reminder");
  });

  it("always links the action and the unsubscribe", () => {
    for (const kind of ["your_turn", "revealed", "daily_ready", "partner_joined", "discussion_reply", "first_question", "first_question_reminder", "invite_waiting"] as const) {
      const e = buildNotificationEmail({ ...base, kind, themName: null });
      expect(e.text).toContain(base.instanceUrl);
      expect(e.text).toContain(base.unsubscribeUrl);
      expect(e.html).toContain(base.instanceUrl);
      expect(e.html).toContain(base.unsubscribeUrl.replace(/&/g, "&amp;"));
      expect(e.html).toContain("stop these emails");
      // And a way to pick individual notifications instead of all-or-nothing.
      expect(e.text).toContain("https://relationshipcopilot.com/account");
      expect(e.html).toContain('href="https://relationshipcopilot.com/account"');
      // A physical mailing address, as commercial email rules require.
      expect(e.text).toContain("Relationship Copilot, 963 8th Ave W, Vancouver, BC V5Z 1E4, Canada");
      expect(e.html).toContain("963 8th Ave W, Vancouver, BC V5Z 1E4, Canada");
    }
  });

  it("promises no peeking only while an answer is still sealed", () => {
    const line = "No peeking either way";
    for (const kind of ["your_turn", "turn_reminder", "partner_joined", "daily_ready", "first_question", "first_question_reminder"] as const) {
      const e = buildNotificationEmail({ ...base, kind, themName: "Sam" });
      expect(e.text).toContain(line);
      expect(e.html).toContain(line);
    }
    // Both answers are already open: the line would contradict the email.
    for (const kind of ["revealed", "discussion_reply"] as const) {
      const e = buildNotificationEmail({ ...base, kind, themName: "Sam" });
      expect(e.text).not.toContain(line);
      expect(e.html).not.toContain(line);
    }
  });

  it("leads the inbox preview with the first sentence, escaped", () => {
    const e = buildNotificationEmail({ ...base, kind: "your_turn", themName: "<b>Sam" });
    expect(e.html).toContain("display:none");
    expect(e.html).toContain("&lt;b&gt;Sam has answered a question on Relationship Copilot.</div>");
    expect(e.html).not.toContain("<b>Sam");
  });

  it("never puts raw markup from a name into the HTML", () => {
    for (const kind of ["your_turn", "revealed", "daily_ready", "partner_joined", "discussion_reply", "turn_reminder", "first_question", "first_question_reminder", "invite_waiting"] as const) {
      const e = buildNotificationEmail({ ...base, kind, themName: '"><script>x</script>' });
      expect(e.html).not.toContain("<script>");
    }
  });
});

describe("unsubscribe token", () => {
  const secret = "s3cret";
  it("round-trips and rejects tampering", () => {
    const t = unsubscribeToken("user-1", secret);
    expect(verifyUnsubscribeToken("user-1", t, secret)).toBe(true);
    expect(verifyUnsubscribeToken("user-2", t, secret)).toBe(false);
    expect(verifyUnsubscribeToken("user-1", t.slice(1) + "0", secret)).toBe(false);
    expect(verifyUnsubscribeToken("user-1", t, "other")).toBe(false);
    expect(verifyUnsubscribeToken("user-1", "", secret)).toBe(false);
  });

  it("builds a same-origin URL with both params", () => {
    const u = new URL(unsubscribeUrl("https://relationshipcopilot.com", "user-1", secret));
    expect(u.pathname).toBe("/api/notifications/unsubscribe");
    expect(u.searchParams.get("u")).toBe("user-1");
    expect(u.searchParams.get("t")).toBe(unsubscribeToken("user-1", secret));
  });
});

describe("buildPushCopy", () => {
  const kinds = ["your_turn", "revealed", "daily_ready", "partner_joined", "discussion_reply"] as const;

  it("uses a first name only and stays generic for lock screens", () => {
    for (const kind of [...kinds, "turn_reminder", "first_question", "first_question_reminder", "invite_waiting"] as const) {
      const copy = buildPushCopy(kind, "Sam Rivera", "inst-1");
      expect(copy.title.length).toBeLessThanOrEqual(80);
      expect(copy.body.length).toBeLessThanOrEqual(200);
      expect(`${copy.title} ${copy.body}`).not.toContain("Rivera");
      expect(copy.tag).toContain("inst-1");
    }
    expect(buildPushCopy("your_turn", "Sam Rivera", "x").title).toBe("Sam answered");
    expect(buildPushCopy("your_turn", null, "x").title).toBe("Your person answered");
  });

  it("gives each event its own collapse tag", () => {
    const tags = new Set(kinds.map((k) => buildPushCopy(k, "Sam", "i").tag));
    expect(tags.size).toBe(kinds.length);
  });

  it("lets the getting-started reminder replace the first one", () => {
    expect(buildPushCopy("first_question_reminder", "Sam", "i").tag).toBe(
      buildPushCopy("first_question", "Sam", "i").tag,
    );
  });

  it("lets the turn reminder replace the first your-turn nudge", () => {
    const reminder = buildPushCopy("turn_reminder", "Sam Rivera", "i");
    expect(reminder.tag).toBe(buildPushCopy("your_turn", "Sam", "i").tag);
    expect(reminder.title).toBe("Sam's answers are ready");
  });
});

describe("two connections, one inbox", () => {
  it("names the person, so a partner's and a parent's daily emails differ", () => {
    const mail = (themName: string | null) =>
      buildNotificationEmail({
        kind: "daily_ready",
        themName,
        questionText: "What made you smile?",
        instanceUrl: "https://example.com/connections/1/prompts/2",
        unsubscribeUrl: "https://example.com/u",
      }).subject;
    expect(mail("Alex Kim")).toBe("Today's question for you and Alex");
    expect(mail("Rosa")).toBe("Today's question for you and Rosa");
    expect(mail(null)).toBe("Today's question for you and your person");
  });

  it("reminds about their answers without saying anyone is kept waiting", () => {
    const e = buildNotificationEmail({
      kind: "turn_reminder",
      themName: "Sam",
      instanceUrl: "https://example.com/connections/1/prompts/2",
      unsubscribeUrl: "https://example.com/u",
    });
    expect(e.subject).toBe("Sam's answers are ready when you are");
    expect(`${e.subject} ${e.text}`).not.toMatch(/waiting on you/i);
  });
});
