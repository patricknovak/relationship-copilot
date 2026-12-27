"use client";

import { useEffect, useRef } from "react";

// Minimal Cloudflare Turnstile wrapper — no SDK dependency. Renders the
// widget and reports tokens up via onToken (null on expiry/error). Tokens are
// single-use: remount the component (change its `key`) after each auth
// attempt to get a fresh one.
//
// Content blockers, some apps' built-in browsers and poor connections can keep
// the check from loading. The sign-in button waits for it, so onProblem says
// when that has happened (and again if it recovers): otherwise the button
// stays grey with no reason given.

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, opts: Record<string, unknown>) => string;
      remove: (widgetId: string) => void;
    };
  }
}

const SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** How long the check may take to appear before we say something. */
const LOAD_TIMEOUT_MS = 10_000;

export default function Turnstile({
  siteKey,
  onToken,
  onProblem,
}: {
  siteKey: string;
  onToken: (token: string | null) => void;
  onProblem: (stuck: boolean) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;
  const onProblemRef = useRef(onProblem);
  onProblemRef.current = onProblem;

  useEffect(() => {
    let widgetId: string | null = null;
    let script: HTMLScriptElement | null = null;

    const failed = () => {
      onTokenRef.current(null);
      onProblemRef.current(true);
    };
    const slow = setTimeout(failed, LOAD_TIMEOUT_MS);

    function render() {
      if (!containerRef.current) return;
      if (!window.turnstile) return scriptFailed();
      clearTimeout(slow);
      onProblemRef.current(false);
      widgetId = window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        theme: "auto",
        callback: (token: string) => {
          onProblemRef.current(false);
          onTokenRef.current(token);
        },
        "expired-callback": () => onTokenRef.current(null),
        "error-callback": failed,
        "unsupported-callback": failed,
      });
    }
    // A tag that has failed never fires again, so a retry needs a new one.
    // Some blockers answer with an empty script, which "loads" and does nothing.
    function scriptFailed() {
      clearTimeout(slow);
      script?.remove();
      failed();
    }

    if (window.turnstile) {
      render();
    } else {
      script = document.querySelector<HTMLScriptElement>(
        `script[src="${SCRIPT_SRC}"]`,
      );
      if (!script) {
        script = document.createElement("script");
        script.src = SCRIPT_SRC;
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", render);
      script.addEventListener("error", scriptFailed);
    }

    return () => {
      clearTimeout(slow);
      script?.removeEventListener("load", render);
      script?.removeEventListener("error", scriptFailed);
      if (widgetId && window.turnstile) window.turnstile.remove(widgetId);
    };
  }, [siteKey]);

  return <div ref={containerRef} className="flex justify-center" />;
}
