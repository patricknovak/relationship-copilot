import { describe, expect, it } from "vitest";
import { hasUnsavedWords, mergeEarlyAnswers } from "./earlyAnswers";
import type { PromptQuestion } from "./database.types";

const QUESTIONS = [
  { id: "s", text: "How close?", format: "scale", min: 1, max: 10 },
  { id: "c", text: "Which?", format: "choice", options: ["Walk", "Walk and talk"] },
  { id: "t", text: "What made you smile?", format: "free_text" },
] as PromptQuestion[];

/** rendered: what the page arrived with. draft: restored from this device.
 *  early: what was in the page when the script started. */
function merge(id: string, rendered: string, draft: string | null, early: string) {
  return mergeEarlyAnswers({
    questions: QUESTIONS,
    rendered: { [id]: rendered },
    current: { [id]: draft ?? rendered },
    early: { [id]: early },
  })[id];
}

describe("mergeEarlyAnswers", () => {
  it("replaces a scale or choice answer, never joins two", () => {
    expect(merge("s", "3", null, "4")).toBe("4");
    expect(merge("s", "", "3", "4")).toBe("4");
    // "10" contains "1", and one option contains the other.
    expect(merge("s", "10", null, "1")).toBe("1");
    expect(merge("c", "Walk and talk", null, "Walk")).toBe("Walk");
    expect(merge("c", "", "Walk", "Walk and talk")).toBe("Walk and talk");
  });

  it("takes an edit of the answer on the page as it is", () => {
    const was = "You called me on Sunday.";
    expect(merge("t", was, null, `${was} It helped.`)).toBe(`${was} It helped.`);
    expect(merge("t", was, null, "You called me on Monday.")).toBe("You called me on Monday.");
    expect(merge("t", was, null, "You called me.")).toBe("You called me.");
    expect(merge("t", was, null, "Something else entirely")).toBe("Something else entirely");
  });

  it("fills an empty box", () => {
    expect(merge("t", "", null, "Early words")).toBe("Early words");
  });

  it("does not repeat a draft the browser had already put back", () => {
    const draft = "I felt loved when you waited up.";
    expect(merge("t", "", draft, draft)).toBe(draft);
    expect(merge("t", "", draft, "I felt loved")).toBe(draft);
    expect(merge("t", "", draft, `${draft} Really.`)).toBe(`${draft} Really.`);
    expect(merge("t", "", draft, "I felt so loved when you waited up.")).toBe(
      "I felt so loved when you waited up.",
    );
  });

  it("keeps both when new words were typed over an unseen draft", () => {
    expect(merge("t", "", "The long letter I started", "Coffee")).toBe(
      "The long letter I started\nCoffee",
    );
  });

  it("keeps a draft's additions and the new ones, and the shared part once", () => {
    const was = "You called me.";
    expect(merge("t", was, `${was} On Sunday night.`, `${was} Twice!`)).toBe(
      `${was} On Sunday night.\nTwice!`,
    );
    expect(merge("t", was, `${was} On Sunday night.`, `Honestly: ${was}`)).toBe(
      `Honestly: ${was} On Sunday night.`,
    );
    // The browser put the draft back over the older answer, then it was edited.
    expect(merge("t", was, `${was} On Sunday night.`, `${was} On a Sunday night.`)).toBe(
      `${was} On a Sunday night.`,
    );
  });
});

describe("hasUnsavedWords", () => {
  it("is false for the saved answer just being looked at", () => {
    expect(hasUnsavedWords(QUESTIONS, { t: "A walk" }, { t: "A walk" })).toBe(false);
    expect(hasUnsavedWords(QUESTIONS, { t: "A walk" }, { t: "A walk \n" })).toBe(false);
    expect(hasUnsavedWords(QUESTIONS, {}, {})).toBe(false);
    expect(hasUnsavedWords(QUESTIONS, {}, { t: "" })).toBe(false);
  });

  it("is true for a first answer, an edit, or a cleared box", () => {
    expect(hasUnsavedWords(QUESTIONS, {}, { t: "A" })).toBe(true);
    expect(hasUnsavedWords(QUESTIONS, { t: "A walk" }, { t: "A long walk" })).toBe(true);
    expect(hasUnsavedWords(QUESTIONS, { s: "3", t: "A walk" }, { s: "4", t: "A walk" })).toBe(true);
    expect(hasUnsavedWords(QUESTIONS, { t: "A walk" }, { t: "" })).toBe(true);
  });
});
