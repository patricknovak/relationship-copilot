import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildLookBack,
  isNewYearSet,
  LOOK_BACK_MAX,
  lookBackDate,
  lookBackYear,
  newYearQuestionId,
  newYearQuestionsFor,
  newYearSet,
  offerLookBack,
  pickNewYearQuestion,
  revealedThisYear,
  setsToShow,
  type LookBackInstance,
  type LookBackResponse,
} from "@/lib/lookBack";
import type { ConnectionType } from "@/lib/database.types";
import { seededFor } from "@/lib/seededQuestions.fixture";

const ME = "me";
const THEM = "them";

function set(id: string, over: Partial<LookBackInstance> = {}): LookBackInstance {
  return {
    id,
    kind: "daily",
    status: "revealed",
    template_id: "t",
    questions: [{ id: "q1", text: `Question ${id}?`, format: "free_text" }],
    revealed_at: "2026-12-10T12:00:00Z",
    created_at: "2026-12-10T08:00:00Z",
    ...over,
  };
}
const said = (instance_id: string, user_id: string, text: unknown): LookBackResponse => ({
  instance_id,
  user_id,
  answers: { q1: text },
});
const both = (id: string) => [said(id, ME, `mine ${id}`), said(id, THEM, `theirs ${id}`)];
const build = (sets: LookBackInstance[], responses: LookBackResponse[], tz = "UTC") =>
  buildLookBack({ sets, responses, me: ME, them: THEM, tz });

afterEach(() => vi.unstubAllEnvs());

describe("when it is offered", () => {
  it("runs from December 26 to January 15, naming the year being welcomed", () => {
    expect(lookBackYear("2026-12-25")).toBeNull();
    expect(lookBackYear("2026-12-26")).toBe(2027);
    expect(lookBackYear("2026-12-31")).toBe(2027);
    expect(lookBackYear("2027-01-01")).toBe(2027);
    expect(lookBackYear("2027-01-15")).toBe(2027);
    expect(lookBackYear("2027-01-16")).toBeNull();
    expect(lookBackYear("2027-06-30")).toBeNull();
  });

  it("listens to the tests' date only next to a database on the same machine", () => {
    vi.stubEnv("E2E_LOOK_BACK_DATE", "1999-12-30");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    expect(lookBackDate("UTC")).not.toBe("1999-12-30");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:24321");
    expect(lookBackDate("UTC")).toBe("1999-12-30");
  });

  const offered = (rows: { questions: unknown }[], status = "active") => {
    const asked: [string, unknown][] = [];
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => (asked.push([c, v]), q),
      order: () => q,
      limit: async () => ({ data: rows }),
    };
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:1");
    const supabase = { from: () => q } as unknown as Parameters<typeof offerLookBack>[0];
    return { asked, result: offerLookBack(supabase, { id: "c", status, timezone: "UTC" }) };
  };

  it("needs three revealed sets, asks only for revealed ones, and a live connection", async () => {
    vi.stubEnv("E2E_LOOK_BACK_DATE", "2026-12-30");
    const three = [set("a"), set("b"), set("c")];
    const ok = offered(three);
    expect(await ok.result).toBe(true);
    expect(ok.asked).toContainEqual(["status", "revealed"]);
    expect(await offered(three.slice(1)).result).toBe(false);
    expect(await offered([]).result).toBe(false);
    for (const closed of ["archived", "blocked"]) {
      const o = offered(three, closed);
      expect(await o.result).toBe(false);
      expect(o.asked).toEqual([]);
    }
  });

  it("asks the database nothing out of season", async () => {
    vi.stubEnv("E2E_LOOK_BACK_DATE", "2027-02-10");
    const o = offered([set("a"), set("b"), set("c")]);
    expect(await o.result).toBe(false);
    expect(o.asked).toEqual([]);
  });
});

describe("what it shows", () => {
  it("only what is revealed and has words from both", () => {
    const sets = [
      set("ok"),
      set("open", { status: "open", revealed_at: null }),
      // Never expected, and still not shown: open, but with both rows readable.
      set("odd", { status: "open" }),
      set("onlyme"),
      set("onlythem"),
      set("blank"),
    ];
    const months = build(sets, [
      ...both("ok"),
      ...both("open"),
      ...both("odd"),
      said("onlyme", ME, "x"),
      said("onlythem", THEM, "x"),
      said("blank", ME, "x"),
      said("blank", THEM, "  \n "),
      said("ok", "someone-else", "stray"),
    ]);
    expect(months.flatMap((m) => m.items)).toEqual([
      { key: "ok-q1", instanceId: "ok", question: "Question ok?", mine: "mine ok", theirs: "theirs ok" },
    ]);
  });

  it("reads oldest to newest, by month on the pair's own calendar", () => {
    const sets = [
      set("new", { revealed_at: "2027-01-01T05:00:00Z" }), // still Dec 31 in Vancouver
      set("old", { revealed_at: "2026-11-02T12:00:00Z" }),
    ];
    const rows = [...both("new"), ...both("old")];
    expect(build(sets, rows, "America/Vancouver").map((m) => m.label)).toEqual([
      "November 2026",
      "December 2026",
    ]);
    expect(build(sets, rows).map((m) => m.label)).toEqual(["November 2026", "January 2027"]);
  });

  it("leaves out numbers out of ten and keeps choices", () => {
    const quiz = set("quiz", {
      kind: "quiz",
      questions: [
        { id: "s", text: "Scale?", format: "scale" },
        { id: "c", text: "Choice?", format: "choice", options: ["a", "b"] },
      ],
    });
    const answers = { s: "7", c: "a" };
    const months = build([quiz], [
      { instance_id: "quiz", user_id: ME, answers },
      { instance_id: "quiz", user_id: THEM, answers },
    ]);
    expect(months[0].items.map((i) => i.question)).toEqual(["Choice?"]);
  });

  it("covers one year and stops at a readable length, newest kept", () => {
    const sets = [
      set("open", { status: "open", revealed_at: null }),
      set("lastyear", { revealed_at: "2025-12-01T12:00:00Z" }),
      ...Array.from({ length: LOOK_BACK_MAX + 5 }, (_, i) =>
        set(`s${i}`, { revealed_at: new Date(Date.UTC(2026, 6, 1 + i)).toISOString() }),
      ),
    ];
    const year = revealedThisYear(sets, "2026-12-30", "UTC");
    expect(year).toHaveLength(LOOK_BACK_MAX + 5);
    const shown = setsToShow(year);
    expect(shown).toHaveLength(LOOK_BACK_MAX);
    expect(shown[0].id).toBe(`s${LOOK_BACK_MAX + 4}`);
  });
});

describe("the New Year question", () => {
  const TYPES: ConnectionType[] = [
    "romantic", "friend", "family", "coworker", "parent_child", "sibling", "mentor",
  ];

  it("is word for word from the packs that kind of pair already gets", () => {
    for (const type of TYPES) {
      const seeded = seededFor(type);
      expect(newYearQuestionsFor(type).length).toBeGreaterThan(1);
      for (const q of newYearQuestionsFor(type)) expect(seeded.has(q), `${type}: ${q}`).toBe(true);
    }
  });

  it("skips one they have already been asked, open or not", () => {
    const [first, second] = newYearQuestionsFor("romantic");
    const asked = (text: string) => ({ questions: [{ id: "q1", text }] });
    expect(pickNewYearQuestion("romantic", [])).toBe(first);
    expect(pickNewYearQuestion("romantic", [asked(first)])).toBe(second);
    expect(pickNewYearQuestion("romantic", newYearQuestionsFor("romantic").map(asked))).toBe(first);
  });

  it("is one set per pair per year, the first if both started one", () => {
    const run = (id: string, year: number, created_at: string) =>
      set(id, {
        kind: "challenge",
        template_id: null,
        status: "open",
        revealed_at: null,
        created_at,
        questions: [{ id: newYearQuestionId(year), text: "?" }],
      });
    const all = [
      set("daily"),
      run("later", 2027, "2026-12-30T10:00:01Z"),
      run("first", 2027, "2026-12-30T10:00:00Z"),
      run("before", 2026, "2025-12-30T10:00:00Z"),
    ];
    expect(newYearSet(all, 2027)?.id).toBe("first");
    expect(newYearSet(all, 2028)).toBeNull();
    expect(isNewYearSet(all[1])).toBe(true);
    expect(isNewYearSet({ kind: "challenge", template_id: "t" })).toBe(false);
    expect(isNewYearSet({ kind: "daily", template_id: null })).toBe(false);
  });
});
