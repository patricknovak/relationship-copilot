import { describe, expect, it } from "vitest";
import { connectionsSummary } from "./connectionsSummary";

describe("connectionsSummary", () => {
  it("puts what is waiting on you first", () => {
    expect(connectionsSummary({ yourTurn: 2, awaitingJoin: 1 })).toBe("2 waiting on you.");
  });
  it("tells a waiting inviter what they can do", () => {
    expect(connectionsSummary({ yourTurn: 0, awaitingJoin: 1 })).toMatch(/send them the link again/);
    expect(connectionsSummary({ yourTurn: 0, awaitingJoin: 2 })).toMatch(/^2 people/);
  });
  it("only says nothing is waiting when that is all there is to say", () => {
    expect(connectionsSummary({ yourTurn: 0, awaitingJoin: 0 })).toBe(
      "Nothing waiting on you right now.",
    );
  });
});
