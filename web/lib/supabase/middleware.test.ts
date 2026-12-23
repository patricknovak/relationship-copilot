import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

type SetAll = (
  cookies: { name: string; value: string; options: object }[],
  headers?: Record<string, string>,
) => void;
let writes: Parameters<SetAll>[] = [];

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, opts: { cookies: { setAll: SetAll } }) => ({
    auth: {
      getUser: async () => {
        for (const w of writes) opts.cookies.setAll(...w);
        return { data: { user: null } };
      },
    },
  }),
}));

import { updateSession } from "./middleware";

const NO_STORE = "private, no-cache, no-store, must-revalidate, max-age=0";
const cookie = (name: string) => ({ name, value: "v", options: { path: "/" } });

describe("updateSession", () => {
  beforeEach(() => {
    writes = [];
  });

  it("marks a response carrying refreshed session cookies as never cacheable", async () => {
    // The library sends the headers with its first write only.
    writes = [
      [[cookie("a")], { "Cache-Control": NO_STORE, Pragma: "no-cache" }],
      [[cookie("b")], {}],
    ];
    const res = await updateSession(new NextRequest("https://example.com/"));
    expect(res.headers.get("cache-control")).toBe(NO_STORE);
    expect(res.headers.get("pragma")).toBe("no-cache");
    expect(res.cookies.get("b")?.value).toBe("v");
  });

  it("leaves other responses alone, so public pages stay cacheable", async () => {
    const res = await updateSession(new NextRequest("https://example.com/"));
    expect(res.headers.get("cache-control")).toBeNull();
  });
});
