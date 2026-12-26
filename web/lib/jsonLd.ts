import { CANONICAL_ORIGIN } from "@/lib/site";
import { PREMIUM_MONTHLY_DISPLAY, PREMIUM_MONTHLY_USD } from "@/lib/pricing";

/**
 * Homepage JSON-LD. Claims only mirror public marketing copy (About + Pricing).
 * No aggregate ratings/reviews — those are not published on the site.
 */
export function homepageJsonLd() {
  const orgId = `${CANONICAL_ORIGIN}/#organization`;
  const websiteId = `${CANONICAL_ORIGIN}/#website`;
  const appId = `${CANONICAL_ORIGIN}/#app`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: "Relationship Copilot",
        url: CANONICAL_ORIGIN,
        description:
          "Answer thoughtful questions together and see each other's answers only when you've both shared — for partners, friends, family, and coworkers.",
        foundingLocation: {
          "@type": "Place",
          name: "Vancouver, Canada",
        },
        founder: {
          "@type": "Person",
          name: "Patrick Novak",
        },
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        url: CANONICAL_ORIGIN,
        name: "Relationship Copilot",
        description:
          "Closer, on purpose — prompts you answer privately and only share together.",
        publisher: { "@id": orgId },
        inLanguage: "en",
      },
      {
        "@type": ["SoftwareApplication", "WebApplication"],
        "@id": appId,
        name: "Relationship Copilot",
        url: CANONICAL_ORIGIN,
        applicationCategory: "LifestyleApplication",
        operatingSystem: "Web",
        browserRequirements: "Requires JavaScript",
        offers: {
          "@type": "Offer",
          name: "Premium",
          price: PREMIUM_MONTHLY_USD,
          priceCurrency: "USD",
          description:
            `Premium (${PREMIUM_MONTHLY_DISPLAY}) adds the AI Relationship Blueprint and weekly digests. Core prompts and safety resources stay free.`,
          url: `${CANONICAL_ORIGIN}/pricing`,
          priceSpecification: {
            "@type": "UnitPriceSpecification",
            price: PREMIUM_MONTHLY_USD,
            priceCurrency: "USD",
            billingDuration: "P1M",
          },
        },
        publisher: { "@id": orgId },
        isPartOf: { "@id": websiteId },
      },
    ],
  };
}

/**
 * Serialize for a `<script type="application/ld+json">` tag.
 * Escapes `<` so a string containing `</script>` cannot break out of the tag.
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** Serialize for a `<script type="application/ld+json">` tag (non-executable). */
export function homepageJsonLdScriptContent(): string {
  // Current homepage strings contain no `<`, so escaping is a no-op and the
  // serialized output stays byte-identical to JSON.stringify alone.
  return serializeJsonLd(homepageJsonLd());
}

export type ArticleJsonLdInput = {
  headline: string;
  description: string | null;
  url: string;
  /** ISO timestamp from education_articles.created_at when available. */
  datePublished?: string | null;
};

/**
 * Article JSON-LD for public library pages. Inlines a minimal Organization /
 * WebSite node (same `@id` as the homepage graph) so Rich Results can resolve
 * author/publisher without fetching the homepage. Evidence stars are
 * display-only — never mapped to AggregateRating.
 */
export function articleJsonLd(input: ArticleJsonLdInput) {
  const orgId = `${CANONICAL_ORIGIN}/#organization`;
  const websiteId = `${CANONICAL_ORIGIN}/#website`;
  // Homepage Organization has no logo — omit here too.
  const organization = {
    "@type": "Organization",
    "@id": orgId,
    name: "Relationship Copilot",
    url: CANONICAL_ORIGIN,
  };
  const website = {
    "@type": "WebSite",
    "@id": websiteId,
    name: "Relationship Copilot",
    url: CANONICAL_ORIGIN,
  };
  const node: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.headline,
    url: input.url,
    inLanguage: "en",
    author: organization,
    publisher: organization,
    isPartOf: website,
  };
  if (input.description) {
    node.description = input.description;
  }
  // Only real columns: education_articles has created_at, no updated_at.
  if (input.datePublished) {
    node.datePublished = input.datePublished;
  }
  return node;
}

export function articleJsonLdScriptContent(input: ArticleJsonLdInput): string {
  return serializeJsonLd(articleJsonLd(input));
}

/**
 * FAQPage JSON-LD for the public per-relationship pages. Questions and
 * answers mirror the visible FAQ exactly (Google requires parity).
 */
export function faqPageJsonLd(input: { url: string; faqs: { q: string; a: string }[] }) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    url: input.url,
    inLanguage: "en",
    mainEntity: input.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}

export function faqPageJsonLdScriptContent(input: {
  url: string;
  faqs: { q: string; a: string }[];
}): string {
  return serializeJsonLd(faqPageJsonLd(input));
}

/**
 * BreadcrumbList JSON-LD: where a page sits on the site. Names mirror the
 * visible links ("All question lists") and the page's own heading.
 */
export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function breadcrumbJsonLdScriptContent(
  items: { name: string; url: string }[],
): string {
  return serializeJsonLd(breadcrumbJsonLd(items));
}

export type PricingJsonLdInput = {
  url: string;
  faqs: { q: string; a: string }[];
  /** Free-tier facts already shown on the page (mirrored, not invented). */
  freeFeatures: string[];
  premiumFeatures: string[];
};

/**
 * Pricing page JSON-LD: Organization + WebSite + SoftwareApplication Offer
 * (Premium from lib/pricing.ts) + FAQPage. Every claim must match visible copy.
 */
export function pricingJsonLd(input: PricingJsonLdInput) {
  const orgId = `${CANONICAL_ORIGIN}/#organization`;
  const websiteId = `${CANONICAL_ORIGIN}/#website`;
  const appId = `${CANONICAL_ORIGIN}/#app`;
  const faq = faqPageJsonLd({ url: input.url, faqs: input.faqs });

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: "Relationship Copilot",
        url: CANONICAL_ORIGIN,
      },
      {
        "@type": "WebSite",
        "@id": websiteId,
        name: "Relationship Copilot",
        url: CANONICAL_ORIGIN,
        publisher: { "@id": orgId },
      },
      {
        "@type": ["SoftwareApplication", "WebApplication"],
        "@id": appId,
        name: "Relationship Copilot",
        url: CANONICAL_ORIGIN,
        applicationCategory: "LifestyleApplication",
        operatingSystem: "Web",
        offers: [
          {
            "@type": "Offer",
            name: "Free",
            price: "0",
            priceCurrency: "USD",
            description: input.freeFeatures.join(". "),
            url: input.url,
          },
          {
            "@type": "Offer",
            name: "Premium",
            price: PREMIUM_MONTHLY_USD,
            priceCurrency: "USD",
            description: `Premium (${PREMIUM_MONTHLY_DISPLAY}): ${input.premiumFeatures.join(". ")}`,
            url: input.url,
            priceSpecification: {
              "@type": "UnitPriceSpecification",
              price: PREMIUM_MONTHLY_USD,
              priceCurrency: "USD",
              billingDuration: "P1M",
            },
          },
        ],
        publisher: { "@id": orgId },
        isPartOf: { "@id": websiteId },
      },
      {
        "@type": "FAQPage",
        "@id": `${input.url}#faq`,
        url: input.url,
        inLanguage: "en",
        mainEntity: faq.mainEntity,
      },
    ],
  };
}

export function pricingJsonLdScriptContent(input: PricingJsonLdInput): string {
  return serializeJsonLd(pricingJsonLd(input));
}
