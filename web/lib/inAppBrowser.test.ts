import { describe, expect, it } from "vitest";
import { androidBrowserHref, detectInAppBrowser } from "./inAppBrowser";

const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

describe("detectInAppBrowser", () => {
  it.each([
    [`${IOS} Mobile/15E148 Instagram 350.0.0.0 (iPhone15,2; iOS 18_1; en_US)`, "Instagram", false],
    [`${IOS} Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.0;FBDV/iPhone15,2]`, "Facebook", false],
    [`${IOS} Mobile/15E148 [FBAN/MessengerForiOS;FBAV/480.0.0.0]`, "Messenger", false],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0;]", "Facebook", true],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36 Instagram 350.0 Android", "Instagram", true],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0 Mobile Safari/537.36", null, true],
  ])("spots %s", (ua, app, android) => {
    expect(detectInAppBrowser(ua)).toEqual({ app, android });
  });

  it.each([
    `${IOS} Version/18.1 Mobile/15E148 Safari/604.1`,
    `${IOS} CriOS/130.0 Mobile/15E148 Safari/604.1`,
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 15; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "",
    null,
  ])("leaves a real browser alone: %s", (ua) => {
    expect(detectInAppBrowser(ua)).toBeNull();
  });
});

describe("androidBrowserHref", () => {
  it("wraps an https link and refuses anything else", () => {
    expect(androidBrowserHref("https://relationshipcopilot.com/invite/ABC12345")).toBe(
      "intent://relationshipcopilot.com/invite/ABC12345#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end",
    );
    expect(androidBrowserHref("javascript:alert(1)")).toBeNull();
    expect(androidBrowserHref("/invite/ABC12345")).toBeNull();
  });
});
