"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/redirect";
import {
  parseAuthProviders,
  type OAuthProvider,
} from "@/lib/authProviders";
import { resolveTurnstileSiteKey } from "@/lib/turnstile";
import { AUTH_LINK_FAILED_MESSAGE } from "@/lib/authConfirm";
import {
  loginHeadline,
  loginIntentFromNext,
  loginSubhead,
  type LoginIntent,
} from "@/lib/inviteStatus";
import InAppBrowserNotice from "@/components/InAppBrowserNotice";
import type { InAppBrowser } from "@/lib/inAppBrowser";
import Turnstile from "@/components/Turnstile";
import { Icon } from "@/components/ui/Icon";
import { BrandTile } from "@/components/Brand";
import { friendlyAuthError } from "@/lib/authErrors";

const ENABLED_PROVIDERS = parseAuthProviders(
  process.env.NEXT_PUBLIC_AUTH_PROVIDERS,
);

const TURNSTILE_SITE_KEY = resolveTurnstileSiteKey(
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
);

export default function LoginForm({
  nextPath,
  inviterName,
  switchingAccount = false,
  inApp = null,
}: {
  /** Already validated with safeNextPath (may be empty). */
  nextPath: string;
  /** Display name only — never an ID. Null when unknown or not an invitee. */
  inviterName: string | null;
  /** They just signed out to use another account: let Google ask which. */
  switchingAccount?: boolean;
  /** Set inside another app's browser, where Google sign-in is refused. */
  inApp?: { browser: InAppBrowser; url: string } | null;
}) {
  const intent: LoginIntent = loginIntentFromNext(nextPath || null);
  const headline = loginHeadline(intent, inviterName);
  const subhead = loginSubhead(intent, inviterName);

  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authLinkFailed, setAuthLinkFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<OAuthProvider | null>(null);
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaKey, setCaptchaKey] = useState(0);
  const [captchaStuck, setCaptchaStuck] = useState(false);
  const [emailOpen, setEmailOpen] = useState(
    ENABLED_PROVIDERS.length === 0 || !!inApp,
  );
  const emailInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("error") === "auth") {
      setSent(false);
      setAuthLinkFailed(true);
      setEmailOpen(true);
      setError(AUTH_LINK_FAILED_MESSAGE);
      requestAnimationFrame(() => {
        emailInputRef.current?.focus();
      });
    }
  }, []);

  const redirectTo =
    typeof window !== "undefined"
      ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          safeNextPath(nextPath || null, ""),
        )}`
      : undefined;

  async function sendMagicLink(e: React.FormEvent) {
    e.preventDefault();
    if (TURNSTILE_SITE_KEY && !captchaToken) {
      setError("Please complete the verification check first.");
      return;
    }
    setLoading(true);
    setError(null);
    setAuthLinkFailed(false);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: redirectTo,
        captchaToken: captchaToken ?? undefined,
      },
    });
    setLoading(false);
    if (TURNSTILE_SITE_KEY) {
      setCaptchaToken(null);
      setCaptchaKey((k) => k + 1);
    }
    if (error) setError(friendlyAuthError(error.message));
    else setSent(true);
  }

  function retryCaptcha() {
    setCaptchaStuck(false);
    setCaptchaToken(null);
    setCaptchaKey((k) => k + 1);
  }

  function focusResendForm() {
    setSent(false);
    setAuthLinkFailed(true);
    setEmailOpen(true);
    if (!error) setError(AUTH_LINK_FAILED_MESSAGE);
    requestAnimationFrame(() => {
      emailInputRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      emailInputRef.current?.focus();
    });
  }

  function sendNewLink() {
    focusResendForm();
    if (
      email.trim() &&
      (!TURNSTILE_SITE_KEY || captchaToken) &&
      formRef.current
    ) {
      requestAnimationFrame(() => formRef.current?.requestSubmit());
    }
  }

  async function signInWith(provider: OAuthProvider) {
    setError(null);
    setAuthLinkFailed(false);
    setOauthLoading(provider);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo,
        // Without this Google silently picks the account that just left.
        ...(switchingAccount && provider === "google"
          ? { queryParams: { prompt: "select_account" } }
          : {}),
      },
    });
    if (error) {
      setOauthLoading(null);
      setError(
        error.message.toLowerCase().includes("not enabled")
          ? `Sign-in with ${provider[0].toUpperCase()}${provider.slice(1)} isn't available yet — try email or another provider.`
          : `We couldn't start sign-in with ${provider[0].toUpperCase()}${provider.slice(1)}. Please try again.`,
      );
    }
  }

  const googleEnabled = ENABLED_PROVIDERS.includes("google") && !inApp;
  const otherProviders = ENABLED_PROVIDERS.filter((p) => p !== "google");

  return (
    <div className="hero-glow relative overflow-hidden">
      <div aria-hidden className="blob -left-24 top-10 h-72 w-72 animate-drift bg-brand-300/40 dark:bg-brand-700/30" />
      <div aria-hidden className="blob -right-24 bottom-0 h-72 w-72 animate-drift bg-accent-200/50 [animation-delay:-7s] dark:bg-accent-900/25" />
      <div className="relative mx-auto grid max-w-5xl items-center gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-24">
        {/* Brand panel: desktop only, no interactive elements. */}
        <aside className="hidden lg:block">
          <BrandTile className="h-16 w-16 drop-shadow-xl" />
          <h2 className="mt-6 text-display-lg">Answer in private. Reveal together.</h2>
          <p className="mt-4 max-w-md text-base leading-relaxed text-ink-soft">
            One account, every relationship that matters. Your answers stay
            hidden until you&apos;ve both shared — enforced in the database, not
            only in the app.
          </p>
          <ul className="mt-8 space-y-3 text-sm text-ink-soft">
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"><Icon name="lock" className="h-4 w-4" /></span>
              No peeking, for either of you
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"><Icon name="lifebuoy" className="h-4 w-4" /></span>
              Safety resources, always free
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"><Icon name="download" className="h-4 w-4" /></span>
              Export or delete your words anytime
            </li>
          </ul>
        </aside>

        <div className="mx-auto w-full max-w-md">
        <div className="card-hero animate-fade-up !p-7 sm:!p-9">
          <p className="eyebrow">Sign in or sign up</p>
          <h1 className="mt-2 text-display-md">{headline}</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">{subhead}</p>

          {inApp && ENABLED_PROVIDERS.includes("google") && (
            <div className="mt-6">
              <InAppBrowserNotice browser={inApp.browser} url={inApp.url} />
            </div>
          )}

          {/* Google is the primary door until cross-device email is proven. */}
          {googleEnabled && (
            <div className="mt-6">
              <button
                onClick={() => signInWith("google")}
                disabled={oauthLoading !== null}
                className="btn-primary btn-lg flex w-full items-center justify-center gap-2.5 disabled:opacity-60"
              >
                <GoogleIcon />
                {oauthLoading === "google" ? "Connecting…" : "Continue with Google"}
              </button>
            </div>
          )}

          {otherProviders.length > 0 && (
            <div className={`space-y-2.5 ${googleEnabled ? "mt-3" : "mt-6"}`}>
              {otherProviders.includes("apple") && (
                <button
                  onClick={() => signInWith("apple")}
                  disabled={oauthLoading !== null}
                  className="flex w-full items-center justify-center gap-2.5 rounded-full bg-black px-5 py-2.5 text-sm font-medium text-white shadow-soft transition hover:bg-gray-900 disabled:opacity-60"
                >
                  <AppleIcon />
                  {oauthLoading === "apple" ? "Connecting…" : "Continue with Apple"}
                </button>
              )}
              {otherProviders.includes("facebook") && (
                <button
                  onClick={() => signInWith("facebook")}
                  disabled={oauthLoading !== null}
                  className="flex w-full items-center justify-center gap-2.5 rounded-full bg-[#1877F2] px-5 py-2.5 text-sm font-medium text-white shadow-soft transition hover:bg-[#0f6ae0] disabled:opacity-60"
                >
                  <FacebookIcon />
                  {oauthLoading === "facebook"
                    ? "Connecting…"
                    : "Continue with Facebook"}
                </button>
              )}
            </div>
          )}

          {/* Email magic link — secondary until cross-device email QA passes. */}
          {ENABLED_PROVIDERS.length > 0 ? (
            <div className="mt-6">
              {!emailOpen ? (
                <button
                  type="button"
                  onClick={() => setEmailOpen(true)}
                  className="w-full rounded-full py-2.5 text-center text-sm font-medium text-ink-soft underline-offset-[3px] transition hover:text-ink hover:underline"
                >
                  Or use email instead
                </button>
              ) : (
                <div className="mb-4 flex items-center gap-3 text-xs text-ink-faint">
                  <span className="hairline flex-1" />
                  or use email
                  <span className="hairline flex-1" />
                </div>
              )}
            </div>
          ) : (
            <div className="mt-6" />
          )}

          {error && (
            <div className="mb-4 space-y-2">
              <p id="login-error" role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>
              {authLinkFailed && !sent && (
                <button
                  type="button"
                  onClick={sendNewLink}
                  className="text-sm font-medium text-brand-700 underline underline-offset-2 hover:text-brand-900 dark:text-brand-300"
                >
                  Send a new link
                </button>
              )}
            </div>
          )}

          {emailOpen &&
            (sent ? (
              <div className="space-y-3">
                <div role="status" className="flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 p-4 text-sm text-brand-800 dark:border-brand-800/60 dark:bg-brand-900/30 dark:text-brand-200">
                  <Icon name="mail" className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>Check your inbox for a sign-in link. Open it on this device, in this same browser if you can.</span>
                </div>
                <button
                  type="button"
                  onClick={focusResendForm}
                  className="text-sm font-medium text-brand-700 underline underline-offset-2 hover:text-brand-900 dark:text-brand-300"
                >
                  Send a new link
                </button>
              </div>
            ) : (
              // `action` is only what analytics reports as the form's address;
              // sendMagicLink handles every submit.
              <form ref={formRef} action="/login" onSubmit={sendMagicLink} className="space-y-3">
                <label htmlFor="login-email" className="sr-only">
                  Email address
                </label>
                <input
                  id="login-email"
                  ref={emailInputRef}
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="input"
                  autoComplete="email"
                  inputMode="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="send"
                  aria-describedby={error ? "login-error" : undefined}
                />
                {TURNSTILE_SITE_KEY && (
                  <Turnstile
                    key={captchaKey}
                    siteKey={TURNSTILE_SITE_KEY}
                    onToken={setCaptchaToken}
                    onProblem={setCaptchaStuck}
                  />
                )}
                {captchaStuck && (
                  <div role="alert" className="text-sm leading-relaxed text-ink-soft">
                    <p>
                      The check that you&apos;re a person didn&apos;t load, so we can&apos;t send
                      the email yet.{" "}
                      {inApp
                        ? "Try again, or open this page in your normal browser."
                        : googleEnabled
                          ? "Try again, turn off any content blocker for this page, or continue with Google."
                          : "Try again, or turn off any content blocker for this page."}
                    </p>
                    <button type="button" onClick={retryCaptcha} className="link mt-1 py-1.5">
                      Try again
                    </button>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loading || (!!TURNSTILE_SITE_KEY && !captchaToken)}
                  className="btn-secondary w-full !py-3 disabled:opacity-60"
                >
                  {loading
                    ? "Sending…"
                    : authLinkFailed
                      ? "Email me a new link"
                      : "Email me a secure link"}
                </button>
              </form>
            ))}
        </div>
        <p className="mt-6 text-center text-xs text-ink-faint">
          By continuing you agree to our{" "}
          <Link href="/terms" className="link">
            Terms
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="link">
            Privacy Policy
          </Link>
          . You need to be 13 or older.
        </p>
        </div>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden>
      <path
        fill="#4285F4"
        d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.57-5.17 3.57-8.81Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.95H1.27v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58v-3.1H1.27a12 12 0 0 0 0 10.78l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.35.6 4.6 1.8l3.44-3.45A11.97 11.97 0 0 0 1.27 6.6l4.01 3.1C6.22 6.88 8.87 4.77 12 4.77Z"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
      <path d="M16.7 12.86c.02 2.85 2.5 3.8 2.53 3.81-.02.07-.4 1.36-1.3 2.7-.79 1.15-1.6 2.3-2.89 2.32-1.26.02-1.67-.74-3.12-.74-1.44 0-1.9.72-3.09.77-1.24.05-2.18-1.25-2.97-2.4C4.24 16.97 3 12.71 4.66 9.9a4.62 4.62 0 0 1 3.9-2.37c1.22-.02 2.37.82 3.12.82.74 0 2.14-1.01 3.61-.86.62.03 2.35.25 3.46 1.88-.09.06-2.07 1.21-2.05 3.5ZM14.32 5.94c.66-.8 1.1-1.9.98-3-.95.04-2.1.63-2.78 1.43-.61.7-1.14 1.83-1 2.91 1.06.08 2.14-.54 2.8-1.34Z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="currentColor" aria-hidden>
      <path d="M24 12a12 12 0 1 0-13.88 11.85v-8.38H7.08V12h3.04V9.36c0-3 1.8-4.67 4.53-4.67 1.31 0 2.69.23 2.69.23v2.96h-1.52c-1.49 0-1.95.93-1.95 1.88V12h3.32l-.53 3.47h-2.79v8.38A12 12 0 0 0 24 12Z" />
    </svg>
  );
}
