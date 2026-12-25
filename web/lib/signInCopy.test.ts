import { describe, expect, it } from "vitest";
import { continueLine, signInVia } from "./signInCopy";

describe("sign-in copy follows NEXT_PUBLIC_AUTH_PROVIDERS", () => {
  it("names the configured providers, and the email link /login always offers", () => {
    expect(signInVia("google")).toBe("Google or email");
    expect(signInVia("google,apple")).toBe("Google, Apple or email");
    expect(signInVia("google,apple,facebook")).toBe("Google, Apple, Facebook or email");
    expect(continueLine("google")).toBe("Continue with Google or email — no password to invent.");
  });

  it("falls back to the email link when no provider is on", () => {
    expect(signInVia("none")).toBe("a secure email link");
    expect(continueLine("none")).toMatch(/email link/);
  });
});
