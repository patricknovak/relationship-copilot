import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { FOR_PAGES } from "@/lib/forPages";
import Link from "next/link";
import { Fraunces, Inter } from "next/font/google";
import SiteHeader from "@/components/SiteHeader";
import ThemeScript from "@/components/ThemeScript";
import { AuthHintScript } from "@/components/AuthHint";
import ConsentDefaults from "@/components/ConsentDefaults";
import Analytics from "@/components/Analytics";
import CookieConsent from "@/components/CookieConsent";
import AppTabBar from "@/components/AppTabBar";
import { LogoMark } from "@/components/Brand";
import { Icon } from "@/components/ui/Icon";
import { CANONICAL_ORIGIN } from "@/lib/site";
import { CSP_NONCE_HEADER } from "@/lib/cspNonce";
import "./globals.css";

const display = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  axes: ["opsz"],
});

const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  // Prefer the production host so relative metadata (OG URLs, etc.) stay
  // consistent with rel=canonical even when NEXT_PUBLIC_SITE_URL points at a
  // preview or localhost. Absolute canonicals on public pages also lock this.
  metadataBase: new URL(CANONICAL_ORIGIN),
  title: {
    default: "Relationship Copilot — Closer, on purpose.",
    template: "%s — Relationship Copilot",
  },
  description:
    "Answer thoughtful questions together and see each other's answers only when you've both shared — for partners, friends, siblings, parents and teens, coworkers, and mentors.",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "32x32" },
    ],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    siteName: "Relationship Copilot",
    title: "Relationship Copilot — Closer, on purpose.",
    description:
      "Answer together. Reveal together. Grow together — for every relationship that matters.",
  },
  twitter: {
    card: "summary_large_image",
  },
};

// Browser chrome (address bar, status bar) matches the page instead of
// flashing white above the dark theme.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf8f4" },
    { media: "(prefers-color-scheme: dark)", color: "#181219" },
  ],
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Per-request CSP nonce from proxy.ts — required for enforced script-src.
  const nonce = (await headers()).get(CSP_NONCE_HEADER) ?? undefined;

  return (
    // suppressHydrationWarning: ThemeScript and AuthHintScript set attributes
    // on <html> before React hydrates (theme, data-auth). Applies to this
    // element's own attributes only, not its children.
    <html
      lang="en"
      className={`${display.variable} ${sans.variable}`}
      suppressHydrationWarning
    >
      <head>
        <ThemeScript nonce={nonce} />
        <AuthHintScript nonce={nonce} />
        {/* Consent Mode v2 defaults must run before GTM loads. */}
        <ConsentDefaults nonce={nonce} />
      </head>
      <body className="flex min-h-screen min-w-0 flex-col font-sans">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-brand-700 focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
        >
          Skip to content
        </a>
        <SiteHeader />

        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
        <AppTabBar />

        <footer className="relative mt-20 overflow-hidden border-t border-brand-900/40 bg-[#1b131c] text-brand-100/80">
          <div
            aria-hidden
            className="blob -left-24 -top-32 h-72 w-72 bg-brand-700/30"
          />
          <div
            aria-hidden
            className="blob -right-16 bottom-0 h-64 w-64 bg-accent-700/20"
          />
          <div className="relative mx-auto max-w-5xl px-4 py-14 sm:px-6">
            <div className="grid gap-10 sm:grid-cols-[1.3fr_1fr_1fr]">
              <div>
                <p className="flex items-center gap-2.5 font-display text-xl text-white">
                  <LogoMark className="h-6 w-8 text-white" />
                  Relationship&nbsp;Copilot
                </p>
                <p className="mt-3 max-w-sm text-sm leading-relaxed">
                  Closer, on purpose — for partners, friends, siblings,
                  parents and teens, coworkers, and mentors, across the whole
                  arc of a relationship.
                </p>
                <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-brand-100">
                  <Icon name="lock" className="h-3.5 w-3.5" />
                  Answers stay private until you&apos;ve both shared
                </p>
              </div>
              <div className="text-sm">
                <p className="font-semibold text-white">Explore</p>
                <ul className="mt-2 space-y-0.5">
                  <li>
                    <Link href="/library" className="inline-block py-1 hover:text-white">
                      Library
                    </Link>
                  </li>
                  <li>
                    <Link href="/questions" className="inline-block py-1 hover:text-white">
                      Questions to ask
                    </Link>
                  </li>
                  <li>
                    <Link href="/pricing" className="inline-block py-1 hover:text-white">
                      Pricing
                    </Link>
                  </li>
                </ul>
                <p className="mt-6 font-semibold text-white">Questions for</p>
                <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-0.5">
                  {FOR_PAGES.map((p) => (
                    <li key={p.slug}>
                      <Link href={`/for/${p.slug}`} className="inline-block py-1 hover:text-white">
                        {p.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="text-sm">
                <p className="font-semibold text-white">Trust</p>
                <ul className="mt-2 space-y-0.5">
                  <li>
                    <Link href="/privacy" className="inline-block py-1 hover:text-white">
                      Privacy
                    </Link>
                  </li>
                  <li>
                    <Link href="/terms" className="inline-block py-1 hover:text-white">
                      Terms
                    </Link>
                  </li>
                  <li>
                    <Link href="/about" className="inline-block py-1 hover:text-white">
                      About
                    </Link>
                  </li>
                  <li>
                    <a
                      href="https://planetterrian.com/support/?brand=relationship_copilot"
                      className="inline-block py-1 hover:text-white"
                    >
                      Help and feedback
                    </a>
                  </li>
                </ul>
                <p className="mt-6 font-semibold text-white">Here for you</p>
                <p className="mt-3 leading-relaxed">
                  Relationship wellness and coaching-style guidance. It is not
                  therapy, medical, or diagnostic advice.
                </p>
                <Link
                  href="/safety"
                  className="mt-3 inline-flex items-center gap-2 rounded-full bg-rose-500/15 px-3 py-1.5 text-sm font-semibold text-rose-200 transition hover:bg-rose-500/25"
                >
                  <Icon name="lifebuoy" className="h-4 w-4" />
                  In crisis? Find support — always free
                </Link>
              </div>
            </div>
            <p className="mt-12 text-xs text-brand-100/50">
              © {new Date().getFullYear()} Relationship Copilot · Vancouver, Canada
            </p>
          </div>
        </footer>
        <Analytics nonce={nonce} />
        <CookieConsent />
      </body>
    </html>
  );
}
