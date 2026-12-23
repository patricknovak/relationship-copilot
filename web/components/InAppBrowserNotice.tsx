"use client";

import { useState } from "react";
import { androidBrowserHref, type InAppBrowser } from "@/lib/inAppBrowser";
import { Icon } from "@/components/ui/Icon";

// Shown instead of a Google button that cannot work: the way out of an app's
// built-in browser (lib/inAppBrowser.ts).
export default function InAppBrowserNotice({
  browser,
  url,
}: {
  browser: InAppBrowser;
  /** Absolute link to open in the real browser. */
  url: string;
}) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const androidHref = browser.android ? androidBrowserHref(url) : null;
  const where = browser.app ? `inside ${browser.app}` : "inside another app";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section
      aria-label="Open in your browser"
      className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
    >
      <p className="font-semibold">Open this in your browser to sign in</p>
      <p className="mt-1 leading-relaxed">
        You&apos;re viewing this {where}, where Google sign-in is blocked.{" "}
        {androidHref
          ? "One tap opens it in your normal browser."
          : "Tap the ••• menu and choose to open it in your browser, or copy the link and paste it into Safari."}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {androidHref && (
          <a href={androidHref} className="btn-primary">
            Open in browser
            <Icon name="arrow-right" className="h-4 w-4" />
          </a>
        )}
        <button type="button" onClick={copy} className={androidHref ? "btn-secondary" : "btn-primary"}>
          <Icon name={copied === "yes" ? "check" : "copy"} className="h-4 w-4" />
          {copied === "yes" ? "Link copied" : "Copy link"}
        </button>
      </div>
      <p role="status" className={copied ? "mt-2 break-all" : "sr-only"}>
        {copied === "yes" && "Copied. Now paste it into your browser."}
        {copied === "failed" && `Couldn't copy it here. The link is ${url}`}
      </p>
    </section>
  );
}
