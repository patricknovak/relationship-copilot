// Browsers built into other apps (a link tapped in Instagram, Messenger,
// Facebook, TikTok…). Google refuses to sign anyone in there
// ("disallowed_useragent"), and a sign-in link from an email opens in the
// phone's real browser instead, so an invite tapped in a chat could end at a
// Google error page. Messages, WhatsApp and Telegram hand links to the real
// browser and are not listed. Pure; the caller passes the User-Agent.

export type InAppBrowser = {
  /** App name for the page, or null when only "some app" is known. */
  app: string | null;
  /** Android can hand a link to the default browser; iOS has to be asked. */
  android: boolean;
};

const APPS: [RegExp, string][] = [
  [/\bInstagram\b/, "Instagram"],
  [/\b(?:MessengerForiOS|MessengerLiteForiOS|Orca-Android)\b|FBAN\/Messenger|FB_IAB\/(?:MESSENGER|Orca)/i, "Messenger"],
  [/\bFBA[NV]\/|\bFB_IAB\//, "Facebook"],
  [/\bBarcelona\b/, "Threads"],
  [/musical_ly|BytedanceWebview|\bTikTok\b/i, "TikTok"],
  [/\bSnapchat\b/, "Snapchat"],
  [/\bTwitter(?:Android| for iPhone)/, "X"],
  [/\bLinkedInApp\b/, "LinkedIn"],
  [/\bPinterest\//, "Pinterest"],
  [/\bLine\/\d/, "LINE"],
  [/\bMicroMessenger\//, "WeChat"],
];

export function detectInAppBrowser(userAgent: string | null | undefined): InAppBrowser | null {
  const ua = userAgent ?? "";
  if (!ua) return null;
  const android = /\bAndroid\b/.test(ua);
  for (const [pattern, app] of APPS) {
    if (pattern.test(ua)) return { app, android };
  }
  // Android's own marker for an embedded WebView in any other app.
  if (android && /;\s*wv\)/.test(ua)) return { app: null, android };
  return null;
}

/** An Android link that opens `url` in the person's default browser. */
export function androidBrowserHref(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const scheme = parsed.protocol.replace(":", "");
  if (scheme !== "https" && scheme !== "http") return null;
  const target = `${parsed.host}${parsed.pathname}${parsed.search}`;
  return `intent://${target}#Intent;scheme=${scheme};action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;end`;
}
