import { afterEach, describe, expect, it, vi } from "vitest";
import { draftKey, forgetDraftsOnThisDevice } from "@/lib/drafts";

function fakeStorage(entries: Record<string, string>) {
  const map = new Map(Object.entries(entries));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    keys: () => [...map.keys()],
  };
}

describe("forgetDraftsOnThisDevice", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("removes every draft and nothing else", () => {
    const store = fakeStorage({
      [draftKey("i1", "sam")]: "{}",
      theme: "dark",
      [draftKey("i2", "sam")]: "{}",
      [draftKey("i1", "alex")]: "{}",
      "rc-analytics-consent": "denied",
    });
    vi.stubGlobal("localStorage", store);
    forgetDraftsOnThisDevice();
    expect(store.keys()).toEqual(["theme", "rc-analytics-consent"]);
  });

  it("never gets in the way of signing out", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(() => forgetDraftsOnThisDevice()).not.toThrow();
  });
});
