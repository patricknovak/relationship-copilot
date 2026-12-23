import { beforeEach, describe, expect, it, vi } from "vitest";

// deleteAccount against a fake service-role client. The rule under test: a
// step that fails stops the deletion with a message, and nothing after it
// runs. In particular a failed read must never be taken for "nothing there".
type Result = { data?: unknown; error?: { message: string } | null };
type Call = { table: string; verb: string; ids?: string[] };

let calls: Call[] = [];
let respond: (table: string, verb: string, n: number) => Result = () => ({});
const deleteUser = vi.fn();
const cancel = vi.fn();
const signOut = vi.fn();

function builder(table: string) {
  const call: Call = { table, verb: "select" };
  const b: Record<string, unknown> = {};
  b.select = () => b;
  b.update = () => ((call.verb = "update"), b);
  b.delete = () => ((call.verb = "delete"), b);
  b.eq = () => b;
  b.neq = () => b;
  b.maybeSingle = () => b;
  b.in = (_col: string, ids: string[]) => ((call.ids = ids), b);
  b.then = (resolve: (r: Result) => unknown) => {
    calls.push(call);
    const n = calls.filter((c) => c.table === table && c.verb === call.verb).length;
    return resolve({ data: null, error: null, ...respond(table, call.verb, n) });
  };
  return b;
}

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/audit", () => ({ logAudit: async () => {} }));
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ subscriptions: { cancel } }) }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: builder, auth: { admin: { deleteUser } } }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }), signOut },
  }),
}));

import { deleteAccount } from "@/app/actions/account";

const form = () => {
  const f = new FormData();
  f.set("confirm", "DELETE");
  return f;
};
const writes = () => calls.filter((c) => c.verb !== "select");

// "pair" has a partner in it; "solo" has only me.
const healthy = (table: string, verb: string, n: number): Result => {
  if (table === "connection_members")
    return { data: n === 1 ? [{ connection_id: "pair" }, { connection_id: "solo" }] : [{ connection_id: "pair" }] };
  if (table === "subscriptions") return { data: { stripe_subscription_id: "sub_1", status: "active" } };
  return {};
};

describe("deleteAccount", () => {
  beforeEach(() => {
    calls = [];
    respond = healthy;
    deleteUser.mockReset().mockResolvedValue({ error: null });
    cancel.mockReset().mockResolvedValue({});
    signOut.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("archives the shared connection, removes shared reflections, deletes the solo one, then the account", async () => {
    await expect(deleteAccount(form())).rejects.toThrow("redirect:/");
    expect(cancel).toHaveBeenCalledWith("sub_1");
    expect(writes()).toEqual([
      { table: "connections", verb: "update", ids: ["pair"] },
      { table: "relationship_insights", verb: "delete", ids: ["pair"] },
      { table: "connections", verb: "delete", ids: ["solo"] },
    ]);
    expect(deleteUser).toHaveBeenCalledWith("me");
  });

  it.each([
    ["memberships", "connection_members", 1],
    ["partners", "connection_members", 2],
    ["subscription", "subscriptions", 1],
  ])("changes nothing when the %s read fails", async (_name, table, nth) => {
    respond = (t, verb, n) =>
      t === table && n === nth ? { data: null, error: { message: "timeout" } } : healthy(t, verb, n);
    const result = await deleteAccount(form());
    expect(result.error).toMatch(/couldn't finish/i);
    expect(writes()).toEqual([]);
    expect(cancel).not.toHaveBeenCalled();
    expect(deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["archiving", "connections", "update"],
    ["removing shared reflections", "relationship_insights", "delete"],
    ["deleting the solo connection", "connections", "delete"],
  ])("keeps the account when %s fails, so it can be tried again", async (_name, table, failVerb) => {
    respond = (t, verb, n) =>
      t === table && verb === failVerb ? { error: { message: "timeout" } } : healthy(t, verb, n);
    const result = await deleteAccount(form());
    expect(result.error).toMatch(/try again/i);
    expect(deleteUser).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });
});
