import { describe, expect, it, vi } from "vitest";

// Quizzes & challenges on a connection someone has left: nothing can be
// started or answered there, so an old link goes back to the connection.
let status = "archived";
const reads: string[] = [];

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("notFound");
  },
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/app/actions/prompts", () => ({ startElective: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  getUser: async () => ({ id: "u1" }),
  createClient: async () => ({
    from: (table: string) => {
      reads.push(table);
      if (table !== "connections") throw new Error("read on");
      const b: Record<string, unknown> = {};
      for (const m of ["select", "eq"]) b[m] = () => b;
      b.maybeSingle = async () => ({ data: { id: "c1", type: "friend", status } });
      return b;
    },
  }),
}));

import ExplorePage from "@/app/connections/[id]/explore/page";

const open = () =>
  ExplorePage({ params: Promise.resolve({ id: "c1" }), searchParams: Promise.resolve({}) });

describe("the activities page", () => {
  it.each(["archived", "blocked"])("sends an old link back when %s", async (s) => {
    status = s;
    await expect(open()).rejects.toThrow("redirect:/connections/c1");
  });

  it.each(["active", "onboarding"])("still opens when %s", async (s) => {
    status = s;
    await expect(open()).rejects.toThrow("read on");
  });
});
