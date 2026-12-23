import { beforeEach, describe, expect, it, vi } from "vitest";

// generateBlueprint on a connection someone has left: it must stop before
// anything is read for, or sent to, the AI provider.
const grokChat = vi.fn();
const createAdminClient = vi.fn();
let status = "archived";
const reads: string[] = [];

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/grok", () => ({
  aiEnabled: () => true,
  grokModel: () => "test",
  grokChat: (...args: unknown[]) => grokChat(...args),
}));
vi.mock("@/lib/audit", () => ({ logAudit: async () => {} }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => createAdminClient() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    rpc: async () => ({ data: false }),
    from: (table: string) => {
      reads.push(table);
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) b[m] = () => b;
      b.maybeSingle = async () => ({
        data: table === "connections" ? { id: "c1", type: "friend", status } : null,
      });
      return b;
    },
  }),
}));

import { generateBlueprint } from "@/app/actions/blueprint";

describe("generateBlueprint on a closed connection", () => {
  beforeEach(() => {
    reads.length = 0;
    grokChat.mockReset();
    createAdminClient.mockReset();
  });

  it.each(["archived", "blocked"])("stops on %s without reading any answers", async (s) => {
    status = s;
    await expect(generateBlueprint("c1")).rejects.toThrow(
      "redirect:/connections/c1/blueprint?error=closed",
    );
    expect(reads).toEqual(["connections"]);
    expect(createAdminClient).not.toHaveBeenCalled();
    expect(grokChat).not.toHaveBeenCalled();
  });

  it("carries on for a live connection", async () => {
    status = "active";
    // Nothing revealed in this fake, so the next check is the one that stops it.
    await expect(generateBlueprint("c1")).rejects.toThrow("error=notready");
    expect(reads).toContain("prompt_instances");
  });
});
