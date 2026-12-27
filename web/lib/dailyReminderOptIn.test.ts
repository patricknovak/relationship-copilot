import { beforeEach, describe, expect, it, vi } from "vitest";

// The hub's one-tap "email me each new question" writes the whole preferences
// blob, so it must never write from a read that failed.
const read = vi.fn();
const written: unknown[] = [];

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: read }) }),
      update: (row: unknown) => {
        written.push(row);
        return { eq: async () => ({ error: null }) };
      },
    }),
  }),
}));

import { turnOnDailyReminder, turnOnDailyReminderHere } from "@/app/actions/profile";

beforeEach(() => {
  written.length = 0;
  read.mockReset();
});

describe("turnOnDailyReminder", () => {
  it("switches on only the daily question", async () => {
    read.mockResolvedValue({
      data: { preferences: { theme: "dark", notifications: { your_turn: false, revealed: false } } },
      error: null,
    });
    await expect(turnOnDailyReminder("c1")).rejects.toThrow("redirect:/connections/c1?notice=daily-on");
    expect(written).toEqual([
      {
        preferences: {
          theme: "dark",
          notifications: { your_turn: false, revealed: false, daily_ready: true, discussion_reply: true },
        },
      },
    ]);
  });

  it("writes nothing when the current settings can't be read", async () => {
    read.mockResolvedValue({ data: null, error: { code: "57014" } });
    await expect(turnOnDailyReminder("c1")).rejects.toThrow("notice=daily-failed");
    expect(written).toEqual([]);
  });
});

describe("turnOnDailyReminderHere", () => {
  it("switches on only the daily question and stays on the reveal", async () => {
    read.mockResolvedValue({ data: { preferences: { notifications: { revealed: false } } }, error: null });
    await expect(turnOnDailyReminderHere("c1", "i1")).resolves.toBeUndefined();
    expect(written).toEqual([
      {
        preferences: {
          notifications: { your_turn: true, revealed: false, daily_ready: true, discussion_reply: true },
        },
      },
    ]);
  });

  it("says so on the connection page when it could not be saved", async () => {
    read.mockResolvedValue({ data: null, error: { code: "57014" } });
    await expect(turnOnDailyReminderHere("c1", "i1")).rejects.toThrow(
      "redirect:/connections/c1?notice=daily-failed",
    );
    expect(written).toEqual([]);
  });
});
