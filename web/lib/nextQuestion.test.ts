import { describe, expect, it, vi } from "vitest";
import { loadNextQuestion, nextQuestionCopy } from "./nextQuestion";
import { shiftDate, todayIn } from "./dailyState";

const TODAY = todayIn("America/Vancouver");

/** A session that answers from these rows and records what was asked. */
function session(input: {
  dailies: ({ id: string; status: string; questions: unknown } | null)[];
  mine?: boolean;
  theirs?: boolean;
}) {
  const reads = [...input.dailies];
  const rpc = vi.fn(async (name: string) => ({
    data: name === "others_have_answered" ? !!input.theirs : "created",
  }));
  const selected: string[] = [];
  const filters: string[] = [];
  const from = vi.fn((table: string) => {
    const chain = {
      select: (cols: string) => {
        selected.push(`${table}:${cols}`);
        return chain;
      },
      eq: (col: string, value: unknown) => {
        filters.push(`${table}.${col}=${value}`);
        return chain;
      },
      maybeSingle: async () => ({
        data: table === "prompt_instances" ? (reads.shift() ?? null) : input.mine ? { id: "r" } : null,
      }),
    };
    return chain;
  });
  return { client: { from, rpc } as never, from, rpc, selected, filters };
}

const daily = (status = "open") => ({ id: "today", status, questions: [{ id: "q1", text: "Next?" }] });
const ask = (client: never, current: { kind: string; scheduled_for: string | null }) =>
  loadNextQuestion(client, {
    connectionId: "c",
    userId: "me",
    timezone: "America/Vancouver",
    current: { id: "shown", ...current },
  });
const earlier = { kind: "daily", scheduled_for: shiftDate(TODAY, -2) };

describe("loadNextQuestion", () => {
  it("knows without asking that today's own reveal means tomorrow", async () => {
    const s = session({ dailies: [] });
    expect((await ask(s.client, { kind: "daily", scheduled_for: TODAY })).state).toBe("revealed");
    expect(s.from).not.toHaveBeenCalled();
    expect(s.rpc).not.toHaveBeenCalled();
  });

  it("offers today's question after an earlier one is revealed", async () => {
    const s = session({ dailies: [daily()] });
    expect(await ask(s.client, earlier)).toEqual({ state: "answer", id: "today", text: "Next?" });
    // The other person's answer is only ever a yes or no here.
    expect(s.selected.join()).not.toContain("answers");
  });

  it("says whose turn it is on it", async () => {
    expect((await ask(session({ dailies: [daily()], theirs: true }).client, earlier)).state).toBe("your_turn");
    expect((await ask(session({ dailies: [daily()], mine: true }).client, earlier)).state).toBe("waiting");
    expect((await ask(session({ dailies: [daily("revealed")] }).client, earlier)).state).toBe("revealed");
  });

  it("creates today's question when nobody has opened it yet", async () => {
    const s = session({ dailies: [null, daily()] });
    expect((await ask(s.client, { kind: "onboarding", scheduled_for: null })).id).toBe("today");
    expect(s.rpc).toHaveBeenCalledWith("ensure_daily_prompt", { p_conn: "c", p_date: TODAY });
    // Not the first read again: identical reads are answered once per render.
    expect(s.filters).toContain("prompt_instances.id=created");
  });

  it("has a way on even when there is no question to show", async () => {
    expect(await ask(session({ dailies: [null, null] }).client, earlier)).toEqual({
      state: "none",
      id: null,
      text: "",
    });
  });
});

describe("nextQuestionCopy", () => {
  it("offers a button only when there is something to answer", () => {
    for (const s of ["answer", "your_turn"] as const) expect(nextQuestionCopy(s, "Sam").cta).toBeTruthy();
    for (const s of ["waiting", "revealed", "none"] as const) expect(nextQuestionCopy(s, "Sam").cta).toBeNull();
  });

  it("reads well with and without a name", () => {
    expect(nextQuestionCopy("your_turn", " Sam ").headline).toBe("Sam already answered the next one.");
    expect(nextQuestionCopy("your_turn", null).headline).toBe("Your person already answered the next one.");
    expect(nextQuestionCopy("answer", null).body).toContain("when you've both answered.");
  });
});
