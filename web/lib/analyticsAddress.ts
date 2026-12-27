// What Google Analytics is told about a page's address. One place, used for
// the page itself, the page before it, and every move between pages.
//
// The path keeps its shape with ids and codes replaced ("/connections/[id]"),
// and the query keeps only campaign tags and Google's own click ids. Anything
// new in a query is therefore left out until it is added here.
import {
  GA4_MEASUREMENT_ID,
  isMeasurablePath,
  PRIVATE_PATH_PREFIXES,
} from "@/lib/analytics";

const KEPT_PARAM = /^(utm_[a-z_]+|gclid|gclsrc|dclid|gbraid|wbraid)$/;

/** Fixed words in the private routes; any other part of one is an id or code. */
const ROUTE_WORDS = new Set([
  "blueprint",
  "callback",
  "confirm",
  "explore",
  "history",
  "look-back",
  "new",
  "onboarding",
  "prompts",
]);

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function tidyPath(pathname: string): string {
  const parts = pathname.split("/");
  const inApp = (PRIVATE_PATH_PREFIXES as readonly string[]).includes(`/${parts[1]}`);
  return parts
    .map((part, i) => {
      if (i < 2 || !part) return part;
      if (UUID.test(part)) return "[id]";
      return inApp && !ROUTE_WORDS.has(part) ? "[id]" : part;
    })
    .join("/");
}

/** The address to report for `href`; "" when there is none. */
export function analyticsAddress(href: string): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return "";
  }
  const kept = new URLSearchParams(
    [...url.searchParams].filter(([key]) => KEPT_PARAM.test(key)),
  ).toString();
  return `${url.origin}${tidyPath(url.pathname)}${kept ? `?${kept}` : ""}`;
}

let watching = false;

/**
 * Give the tag this page's address, now and after every move within the site.
 * Call before the tag loads: it then wraps history outside ours, so the
 * address is already right when it hears about a move. Inside the app the
 * tag's own switch turns it off, in case it was loaded on a public page.
 */
export function reportTidyAddresses(): void {
  if (watching || typeof window === "undefined" || !window.gtag) return;
  watching = true;

  const referrer = analyticsAddress(document.referrer);
  const report = () => {
    (window as unknown as Record<string, unknown>)[`ga-disable-${GA4_MEASUREMENT_ID}`] =
      !isMeasurablePath(window.location.pathname);
    window.gtag?.("set", {
      page_location: analyticsAddress(window.location.href),
      ...(referrer ? { page_referrer: referrer } : {}),
    });
  };
  report();

  for (const method of ["pushState", "replaceState"] as const) {
    const original = window.history[method];
    window.history[method] = function (this: History, ...args) {
      original.apply(this, args);
      report();
    };
  }
  window.addEventListener("popstate", report, { capture: true });
}
