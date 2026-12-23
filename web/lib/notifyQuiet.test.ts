import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// "Your turn" to someone who has stopped answering: three in a row about one
// connection, then nothing until they answer again. Runs notifyUser against
// a small in-memory database, so what is asserted is what would be sent.

const sendEmail = vi.fn();
const sendPush = vi.fn();
vi.mock("@/lib/email", () => ({
  emailConfigured: () => true,
  sendEmail: (...args: unknown[]) => sendEmail(...args),
}));
vi.mock("@/lib/webPush", () => ({
  vapidFromEnv: () => ({ publicKey: "p", privateKey: "k", subject: "s" }),
  parsePushSubscription: (s: unknown) => s,
  sendPush: (...args: unknown[]) => sendPush(...args),
}));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));

import { notifyUser } from "./notify";

type Row = Record<string, unknown>;
const at = (day: number, hour = 12) => new Date(Date.UTC(2026, 11, day, hour)).toISOString();

function database() {
  const tables: Record<string, Row[]> = {
    profiles: [{ id: "alex", preferences: {} }],
    prompt_instances: [],
    prompt_responses: [],
    notification_log: [],
    push_subscriptions: [{ user_id: "alex", endpoint: "e", p256dh: "p", auth: "a" }],
  };
  const clock = { now: at(1) };
  const failing = new Set<string>();
  const selected: string[] = [];
  const value = (row: Row, col: string) => {
    const [head, field] = col.split(".");
    if (!field) return row[head];
    return tables[head].find((i) => i.id === row.instance_id)?.[field];
  };
  const from = (table: string) => {
    const tests: ((r: Row) => boolean)[] = [];
    let verb = "select";
    let added: Row | null = null;
    let max = Infinity;
    let one = false;
    let sort: string | null = null;
    const b: Record<string, unknown> = {
      select: (cols: string) => (selected.push(`${table}: ${cols}`), b),
      eq: (c: string, v: unknown) => (tests.push((r) => value(r, c) === v), b),
      gt: (c: string, v: string) => (tests.push((r) => String(value(r, c)) > v), b),
      order: (c: string) => ((sort = c), b),
      limit: (n: number) => ((max = n), b),
      maybeSingle: () => ((one = true), b),
      insert: (row: Row) => ((verb = "insert"), (added = row), b),
      update: () => ((verb = "update"), b),
      delete: () => ((verb = "delete"), b),
      then: (resolve: (r: unknown) => unknown) => {
        if (failing.has(table) && verb === "select") {
          return resolve({ data: null, error: { code: "57014" }, count: null });
        }
        if (verb === "insert") {
          const row: Row = { ...added, sent_at: clock.now };
          const dup = tables[table].some(
            (r) => r.instance_id === row.instance_id && r.user_id === row.user_id && r.kind === row.kind,
          );
          if (dup) return resolve({ data: null, error: { code: "23505" } });
          tables[table].push(row);
          return resolve({ data: [row], error: null });
        }
        let rows = tables[table].filter((r) => tests.every((t) => t(r)));
        if (verb === "delete") {
          tables[table] = tables[table].filter((r) => !rows.includes(r));
          return resolve({ data: null, error: null });
        }
        if (sort) rows = [...rows].sort((x, y) => (String(x[sort!]) < String(y[sort!]) ? 1 : -1));
        rows = rows.slice(0, max);
        return resolve({ data: one ? (rows[0] ?? null) : rows, error: null, count: rows.length });
      },
    };
    return b;
  };
  const admin = {
    from,
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "alex@example.com" } }, error: null }) } },
  };
  return { admin: admin as never, tables, clock, failing, selected };
}

type Db = ReturnType<typeof database>;

/** The other person answers that day's question; Alex is (or isn't) told. */
function theyAnswer(db: Db, connectionId: string, day: number, kind = "daily") {
  const instanceId = `${connectionId}-${kind}-${day}`;
  db.tables.prompt_instances.push({ id: instanceId, connection_id: connectionId, kind });
  db.clock.now = at(day);
  return notifyUser({
    admin: db.admin,
    userId: "alex",
    instanceId,
    connectionId,
    kind: "your_turn",
    themName: "Sam",
  });
}
function alexAnswers(db: Db, connectionId: string, onDay: number, now: number) {
  db.tables.prompt_responses.push({
    instance_id: `${connectionId}-daily-${onDay}`,
    user_id: "alex",
    submitted_at: at(now, 18),
  });
}

describe("your turn, to someone who has gone quiet", () => {
  beforeEach(() => {
    vi.stubEnv("NOTIFY_SECRET", "secret");
    vi.spyOn(console, "error").mockImplementation(() => {});
    sendEmail.mockReset().mockResolvedValue({ sent: true, id: "e" });
    sendPush.mockReset().mockResolvedValue("sent");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sends the third and not the fourth, by email or push", async () => {
    const db = database();
    for (const day of [1, 2, 3]) expect(await theyAnswer(db, "partner", day)).toBe("sent");
    expect(sendEmail).toHaveBeenCalledTimes(3);
    expect(sendPush).toHaveBeenCalledTimes(3);
    for (const day of [4, 5, 6]) expect(await theyAnswer(db, "partner", day)).toBe("skipped_quiet");
    expect(sendEmail).toHaveBeenCalledTimes(3);
    expect(sendPush).toHaveBeenCalledTimes(3);
  });

  it("starts again once they answer, and never sends the skipped ones late", async () => {
    const db = database();
    for (const day of [1, 2, 3, 4]) await theyAnswer(db, "partner", day);
    // An old question counts as an answer.
    alexAnswers(db, "partner", 2, 5);
    expect(
      await notifyUser({
        admin: db.admin,
        userId: "alex",
        instanceId: "partner-daily-4",
        connectionId: "partner",
        kind: "your_turn",
        themName: "Sam",
      }),
    ).toBe("skipped_dup");
    for (const day of [6, 7, 8]) expect(await theyAnswer(db, "partner", day)).toBe("sent");
    expect(await theyAnswer(db, "partner", 9)).toBe("skipped_quiet");
    expect(sendEmail).toHaveBeenCalledTimes(6);
  });

  it("counts two connections separately, and answers too", async () => {
    const db = database();
    for (const day of [1, 2, 3, 4]) await theyAnswer(db, "partner", day);
    for (const day of [5, 6, 7]) expect(await theyAnswer(db, "parent", day)).toBe("sent");
    alexAnswers(db, "parent", 5, 7);
    expect(await theyAnswer(db, "parent", 8)).toBe("sent");
    expect(await theyAnswer(db, "partner", 8)).toBe("skipped_quiet");
  });

  it("leaves a quiz and every other kind of email alone", async () => {
    const db = database();
    for (const day of [1, 2, 3, 4]) await theyAnswer(db, "partner", day);
    expect(await theyAnswer(db, "partner", 5, "quiz")).toBe("sent");
    for (const kind of ["turn_reminder", "revealed", "first_question", "first_question_reminder", "invite_waiting", "partner_joined"] as const) {
      expect(
        await notifyUser({
          admin: db.admin,
          userId: "alex",
          instanceId: "partner-daily-4",
          connectionId: "partner",
          kind,
          themName: "Sam",
        }),
      ).toBe("sent");
    }
  });

  it("sends nothing, and leaves it for the hourly job, when it can't tell", async () => {
    const db = database();
    db.failing.add("prompt_responses");
    expect(await theyAnswer(db, "partner", 1)).toBe("failed");
    expect(sendEmail).not.toHaveBeenCalled();
    expect(db.tables.notification_log).toEqual([]);
  });

  it("never reads what anyone wrote", async () => {
    const db = database();
    await theyAnswer(db, "partner", 1);
    expect(db.selected.filter((s) => s.startsWith("prompt_responses")).join()).not.toContain("answers");
  });
});
