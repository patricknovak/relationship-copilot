import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MINIMUM_AGE, isUnderMinimumAge, latestAllowedBirthday } from "@/lib/minimumAge";

let stored: { birthday: string | null; intake: unknown } | null = null;
let readError: { message: string } | null = null;
const saved: Record<string, unknown>[] = [];

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: readError ? null : stored, error: readError }) }),
      }),
      update: (row: Record<string, unknown>) => ({
        eq: async () => (saved.push(row), { error: null }),
      }),
    }),
  }),
}));

import { saveProfile } from "@/app/actions/profile";

describe("minimum age", () => {
  it("is the age the Terms and Privacy pages state", () => {
    const page = (name: string) =>
      readFileSync(new URL(`../app/${name}/page.tsx`, import.meta.url), "utf8").replace(/\s+/g, " ");
    expect(page("terms")).toContain(`You must be at least ${MINIMUM_AGE} to use the service`);
    expect(page("privacy")).toContain(`not available to children under ${MINIMUM_AGE}.`);
  });

  it("lets someone in on their 13th birthday, wherever they are", () => {
    const noon = new Date("2026-06-10T12:00:00Z"); // already June 11 at UTC+14
    expect(latestAllowedBirthday(noon)).toBe("2013-06-11");
    expect(isUnderMinimumAge("2013-06-10", noon)).toBe(false);
    expect(isUnderMinimumAge("2013-06-11", noon)).toBe(false);
    expect(isUnderMinimumAge("2013-06-12", noon)).toBe(true);
    expect(isUnderMinimumAge("1950-12-31", noon)).toBe(false);
  });

  it("is always a real date, and handles a February 29 birthday", () => {
    expect(latestAllowedBirthday(new Date("2028-02-29T01:00:00Z"))).toBe("2015-02-28");
    expect(isUnderMinimumAge("2012-02-29", new Date("2025-02-27T12:00:00Z"))).toBe(true);
    expect(isUnderMinimumAge("2012-02-29", new Date("2025-03-01T00:00:00Z"))).toBe(false);
  });
});

describe("saveProfile and the minimum age", () => {
  const save = (birthday: string) => {
    const f = new FormData();
    f.set("display_name", "Sam");
    f.set("birthday", birthday);
    return saveProfile(f);
  };
  const CHILD = `${new Date().getUTCFullYear() - 10}-01-01`;

  beforeEach(() => {
    stored = { birthday: null, intake: {} };
    readError = null;
    saved.length = 0;
  });

  it("does not save a birthday under the minimum age", async () => {
    await expect(save(CHILD)).rejects.toThrow("redirect:/onboarding?error=age");
    expect(saved).toEqual([]);
  });

  it("saves an older birthday, or none", async () => {
    await expect(save("1990-01-01")).rejects.toThrow("redirect:/connections/new");
    await expect(save("")).rejects.toThrow("redirect:/connections/new");
    expect(saved.map((r) => r.birthday)).toEqual(["1990-01-01", null]);
  });

  it("does not lock out an account that already has one saved", async () => {
    stored = { birthday: CHILD, intake: {} };
    await expect(save(CHILD)).rejects.toThrow("redirect:/connections/new");
    expect(saved).toHaveLength(1);
  });

  it("changes nothing when the saved profile cannot be read", async () => {
    readError = { message: "timeout" };
    await expect(save("1990-01-01")).rejects.toThrow("redirect:/onboarding?error=save");
    expect(saved).toEqual([]);
  });
});
