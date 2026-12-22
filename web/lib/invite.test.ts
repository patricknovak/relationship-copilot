import { describe, expect, it } from "vitest";
import {
  buildInviteMessage,
  isInviteCodeFormat,
  smsHref,
  whatsappHref,
  inviteExpired,
  withJoinIntent,
} from "./invite";

const URL_ = "https://relationshipcopilot.com/invite/ABC123";

describe("isInviteCodeFormat", () => {
  it("accepts 8- to 12-char alphanumeric codes, either case", () => {
    expect(isInviteCodeFormat("ABC12345")).toBe(true);
    expect(isInviteCodeFormat("abc12345")).toBe(true);
    expect(isInviteCodeFormat("Ab12Cd34")).toBe(true);
    expect(isInviteCodeFormat("ABCDEFGH2345")).toBe(true);
    expect(isInviteCodeFormat("abcdefgh2345")).toBe(true);
  });

  it("rejects wrong length, punctuation, or empty", () => {
    expect(isInviteCodeFormat("")).toBe(false);
    expect(isInviteCodeFormat("ABC1234")).toBe(false);
    expect(isInviteCodeFormat("ABCDEFGH23456")).toBe(false);
    expect(isInviteCodeFormat("ABC-1234")).toBe(false);
    expect(isInviteCodeFormat("ABC_1234")).toBe(false);
    expect(isInviteCodeFormat("invite!!")).toBe(false);
  });
});

describe("buildInviteMessage", () => {
  it("leads with the inviter's name when known", () => {
    const msg = buildInviteMessage("Sam", URL_);
    expect(msg).toMatch(/^Sam invited you/);
    expect(msg).toContain(
      "We each answer the same questions in private, then reveal together",
    );
    expect(msg).toContain(
      "designed so neither of us sees the other's answers until we've both shared",
    );
    expect(msg).toContain("It's free");
    expect(msg).toContain(URL_);
  });

  it("quotes the inviter's personal note right after the opener", () => {
    const msg = buildInviteMessage("Sam", URL_, { note: "I miss our talks." });
    expect(msg).toMatch(/^Sam invited you to connect on Relationship Copilot\. “I miss our talks\.” We each/);
    expect(buildInviteMessage("Sam", URL_, { note: "  " })).not.toContain("“");
    expect(buildInviteMessage("Sam", URL_, { note: null })).not.toContain("“");
  });

  it("says the inviter already answered only when told so", () => {
    const plain = buildInviteMessage("Sam", URL_);
    expect(plain).not.toContain("already answered");
    const answered = buildInviteMessage("Sam", URL_, { inviterAnswered: true });
    expect(answered).toContain("I've already answered mine");
    expect(answered.endsWith(URL_)).toBe(true);
  });

  it("says it starts with one question only when joining leads to one", () => {
    expect(buildInviteMessage("Sam", URL_)).not.toContain("one question");
    const msg = buildInviteMessage("Sam", URL_, { oneQuestion: true });
    expect(msg).toContain("It's free and starts with one question.");
    expect(msg.endsWith(URL_)).toBe(true);
  });

  it("falls back to a first-person opener without a name", () => {
    for (const name of [null, undefined, "  "]) {
      const msg = buildInviteMessage(name, URL_);
      expect(msg).toMatch(/^Join me/);
      expect(msg).toContain("We each answer the same questions in private");
      expect(msg).toContain(URL_);
    }
  });

  it("does not embed relationship type or invite code as metadata", () => {
    const msg = buildInviteMessage("Sam", URL_);
    expect(msg).not.toMatch(/romantic|coworker|parent/i);
  });
});

describe("share hrefs", () => {
  it("builds the cross-platform sms href with an encoded body", () => {
    const href = smsHref("hi there: x?&y");
    expect(href.startsWith("sms:?&body=")).toBe(true);
    expect(href).toContain(encodeURIComponent("hi there: x?&y"));
  });

  it("builds a wa.me link with encoded text", () => {
    expect(whatsappHref("a b")).toBe("https://wa.me/?text=a%20b");
  });
});

describe("inviteExpired", () => {
  const now = new Date("2026-11-24T12:00:00Z");

  it("is true at and after the expiry instant", () => {
    // sendEmailInvite used to email a link that accept_invite would refuse.
    expect(inviteExpired("2026-11-24T11:59:59Z", now)).toBe(true);
    expect(inviteExpired("2026-11-24T12:00:00Z", now)).toBe(true);
    expect(inviteExpired("2026-09-28T00:00:00+00:00", now)).toBe(true);
  });

  it("is false before expiry and when no expiry is recorded", () => {
    expect(inviteExpired("2026-12-05T00:00:00Z", now)).toBe(false);
    expect(inviteExpired(null, now)).toBe(false);
    expect(inviteExpired(undefined, now)).toBe(false);
    expect(inviteExpired("not a date", now)).toBe(false);
  });
});

describe("withJoinIntent", () => {
  it("marks only an invite someone signed in for", () => {
    expect(withJoinIntent("/invite/ABC12345")).toBe("/invite/ABC12345?join=1");
    expect(withJoinIntent("/invite/ABC12345?join=1")).toBe("/invite/ABC12345?join=1");
    expect(withJoinIntent("/connections/new")).toBe("/connections/new");
    expect(withJoinIntent("/invite/ABC/opengraph-image")).toBe("/invite/ABC/opengraph-image");
  });
});
