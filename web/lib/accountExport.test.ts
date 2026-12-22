import { beforeEach, describe, expect, it, vi } from "vitest";

// GET /api/account/export against a fake session client: the file is either
// whole or not sent, is never cacheable, and long histories are read in
// batches.
type Result = { data?: unknown; error?: { code?: string } | null; count?: number };
let results: Record<string, Result> = {};
const idBatches: number[] = [];
const logAudit = vi.fn();

function builder(table: string) {
  const b: Record<string, unknown> = {};
  for (const m of ["select", "eq", "gte", "maybeSingle"]) b[m] = () => b;
  b.in = (_c: string, ids: string[]) => {
    if (table === "prompt_instances") idBatches.push(ids.length);
    return b;
  };
  b.then = (resolve: (r: Result) => unknown) =>
    resolve({ data: null, error: null, ...results[table] });
  return b;
}
vi.mock("@/lib/audit", () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: builder }) }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "me", email: "me@example.com" } } }) },
    from: builder,
  }),
}));

import { GET } from "@/app/api/account/export/route";

describe("account export", () => {
  beforeEach(() => {
    results = {};
    idBatches.length = 0;
    logAudit.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sends the file, never cacheable", async () => {
    results.prompt_responses = { data: [{ instance_id: "i1", answers: { q1: "mine" } }] };
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect((await res.json()).prompt_responses).toHaveLength(1);
    expect(logAudit).toHaveBeenCalledTimes(1);
  });

  it("sends no file when part of it could not be read", async () => {
    results.prompt_discussions = { error: { code: "57014" } };
    const res = await GET();
    expect(res.status).toBe(503);
    expect(logAudit).not.toHaveBeenCalled(); // doesn't use up the export allowance
  });

  it("still works on a database without a newer table", async () => {
    results.invite_notes = { error: { code: "PGRST205" } };
    expect((await GET()).status).toBe(200);
  });

  it("reads a long history in batches", async () => {
    results.prompt_responses = {
      data: Array.from({ length: 250 }, (_, i) => ({ instance_id: `i${i}`, answers: {} })),
    };
    expect((await GET()).status).toBe(200);
    expect(idBatches).toEqual([100, 100, 50]);
  });
});
