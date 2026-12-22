import { describe, expect, it } from "vitest";
import { chooseEarlyAnswers } from "./earlyAnswerReminder";

const at = (hour: number) => new Date(Date.UTC(2026, 11, 1, hour)).toISOString();
const base = {
  // Sam created the connection at 08:00; Alex joined at 12:00.
  joins: [
    { connection_id: "c1", user_id: "sam", joined_at: at(8) },
    { connection_id: "c1", user_id: "alex", joined_at: at(12) },
  ],
  instances: [{ id: "q1", connection_id: "c1" }],
  responses: [{ instance_id: "q1", user_id: "sam", submitted_at: at(9) }],
  told: new Set<string>(),
};

describe("chooseEarlyAnswers", () => {
  it("picks the joiner, never the person who answered", () => {
    expect(chooseEarlyAnswers(base)).toEqual([
      { instance_id: "q1", connection_id: "c1", recipient_id: "alex", answered_by_id: "sam" },
    ]);
  });

  it("leaves answers written after the join to the missed-'your turn' sweep", () => {
    expect(
      chooseEarlyAnswers({
        ...base,
        responses: [{ instance_id: "q1", user_id: "sam", submitted_at: at(13) }],
      }),
    ).toEqual([]);
  });

  it("stops once the joiner has answered, or has been told", () => {
    expect(
      chooseEarlyAnswers({
        ...base,
        responses: [
          ...base.responses,
          { instance_id: "q1", user_id: "alex", submitted_at: at(14) },
        ],
      }),
    ).toEqual([]);
    expect(chooseEarlyAnswers({ ...base, told: new Set(["q1:alex"]) })).toEqual([]);
  });

  it("sends one reminder per pair however many answers are waiting", () => {
    const two = {
      ...base,
      instances: [
        { id: "q2", connection_id: "c1" },
        { id: "q1", connection_id: "c1" },
      ],
      responses: [
        ...base.responses,
        { instance_id: "q2", user_id: "sam", submitted_at: at(10) },
      ],
    };
    expect(chooseEarlyAnswers(two).map((p) => p.instance_id)).toEqual(["q2"]);
    // Told about the newest: the older one does not become a second email.
    expect(chooseEarlyAnswers({ ...two, told: new Set(["q2:alex"]) })).toEqual([]);
  });

  it("ignores other connections", () => {
    expect(
      chooseEarlyAnswers({ ...base, instances: [{ id: "q1", connection_id: "c2" }] }),
    ).toEqual([]);
  });
});
