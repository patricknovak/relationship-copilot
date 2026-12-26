import { faqPageJsonLd } from "./jsonLd";
import { describe, expect, it } from "vitest";
import {
  articleJsonLd,
  articleJsonLdScriptContent,
  breadcrumbJsonLd,
  homepageJsonLd,
  homepageJsonLdScriptContent,
  pricingJsonLd,
  serializeJsonLd,
} from "./jsonLd";

describe("breadcrumbJsonLd", () => {
  it("numbers the trail from 1, with full addresses", () => {
    const data = breadcrumbJsonLd([
      { name: "Questions to ask", url: "https://relationshipcopilot.com/questions" },
      { name: "Questions to ask a friend", url: "https://relationshipcopilot.com/questions/friends" },
    ]);
    expect(data["@type"]).toBe("BreadcrumbList");
    expect(data.itemListElement.map((i) => [i.position, i.item])).toEqual([
      [1, "https://relationshipcopilot.com/questions"],
      [2, "https://relationshipcopilot.com/questions/friends"],
    ]);
  });
});

describe("homepageJsonLd", () => {
  it("emits Organization + WebSite + SoftwareApplication with Premium offer", () => {
    const data = homepageJsonLd();
    expect(data["@context"]).toBe("https://schema.org");
    const graph = data["@graph"];
    expect(graph).toHaveLength(3);

    const org = graph.find((n) => n["@type"] === "Organization");
    const site = graph.find((n) => n["@type"] === "WebSite");
    const app = graph.find(
      (n) =>
        Array.isArray(n["@type"]) &&
        (n["@type"] as string[]).includes("SoftwareApplication"),
    );

    expect(org?.name).toBe("Relationship Copilot");
    expect(site?.url).toBe("https://relationshipcopilot.com");
    expect(app).toBeDefined();
    const offer = app!.offers as {
      price: string;
      priceCurrency: string;
      name: string;
    };
    expect(offer.name).toBe("Premium");
    expect(offer.price).toBe("18.00");
    expect(offer.priceCurrency).toBe("USD");
  });

  it("does not invent ratings or review aggregates", () => {
    const raw = homepageJsonLdScriptContent();
    expect(raw).not.toMatch(/aggregateRating/i);
    expect(raw).not.toMatch(/reviewRating/i);
    expect(JSON.parse(raw)["@graph"][0].name).toBe("Relationship Copilot");
  });

  it("script content stays byte-identical to JSON.stringify for current content", () => {
    // Homepage strings have no `<`, so the escape pass is a no-op.
    expect(homepageJsonLdScriptContent()).toBe(JSON.stringify(homepageJsonLd()));
  });
});

describe("articleJsonLd", () => {
  const org = {
    "@type": "Organization",
    "@id": "https://relationshipcopilot.com/#organization",
    name: "Relationship Copilot",
    url: "https://relationshipcopilot.com",
  };
  const website = {
    "@type": "WebSite",
    "@id": "https://relationshipcopilot.com/#website",
    name: "Relationship Copilot",
    url: "https://relationshipcopilot.com",
  };
  const base = {
    headline: "Attachment basics",
    description: "A short summary.",
    url: "https://relationshipcopilot.com/library/attachment-basics",
    datePublished: "2026-01-15T00:00:00.000Z",
  };

  it("inlines Organization/WebSite nodes that share the homepage @ids", () => {
    const data = articleJsonLd(base);
    expect(data["@context"]).toBe("https://schema.org");
    expect(data["@type"]).toBe("Article");
    expect(data.headline).toBe("Attachment basics");
    expect(data.description).toBe("A short summary.");
    expect(data.url).toBe(base.url);
    expect(data.inLanguage).toBe("en");
    expect(data.datePublished).toBe(base.datePublished);
    expect(data.author).toEqual(org);
    expect(data.publisher).toEqual(org);
    expect(data.isPartOf).toEqual(website);
  });

  it("omits datePublished when absent and never adds ratings", () => {
    const raw = articleJsonLdScriptContent({
      headline: "Bids for connection",
      description: null,
      url: "https://relationshipcopilot.com/library/bids-for-connection",
    });
    const data = JSON.parse(raw);
    expect(data.datePublished).toBeUndefined();
    expect(data.dateModified).toBeUndefined();
    expect(data.description).toBeUndefined();
    expect(raw).not.toMatch(/aggregateRating/i);
    expect(raw).not.toMatch(/reviewRating/i);
    expect(raw).not.toMatch(/evidence/i);
  });

  it("escapes < in script-serialized JSON-LD", () => {
    const raw = articleJsonLdScriptContent({
      headline: 'Title with </script> breakout',
      description: "summary <em>ok</em>",
      url: "https://relationshipcopilot.com/library/test",
    });
    expect(raw).toContain("\\u003c");
    expect(raw).not.toContain("<");
    // Still valid JSON after escape.
    const data = JSON.parse(raw);
    expect(data.headline).toBe("Title with </script> breakout");
    expect(data.description).toBe("summary <em>ok</em>");
  });
});

describe("serializeJsonLd", () => {
  it("escapes angle brackets without changing parseable values", () => {
    const escaped = serializeJsonLd({ a: "<b>x</b>" });
    expect(escaped).toBe('{"a":"\\u003cb>x\\u003c/b>"}');
    expect(JSON.parse(escaped).a).toBe("<b>x</b>");
  });
});

describe("faqPageJsonLd", () => {
  it("mirrors the visible FAQ as Question/Answer pairs", () => {
    const node = faqPageJsonLd({
      url: "https://relationshipcopilot.com/for/siblings",
      faqs: [{ q: "Q1?", a: "A1." }],
    }) as { "@type": string; mainEntity: { name: string; acceptedAnswer: { text: string } }[] };
    expect(node["@type"]).toBe("FAQPage");
    expect(node.mainEntity).toHaveLength(1);
    expect(node.mainEntity[0].name).toBe("Q1?");
    expect(node.mainEntity[0].acceptedAnswer.text).toBe("A1.");
  });
});

describe("pricingJsonLd", () => {
  it("includes Organization, WebSite, Free+Premium offers, and FAQPage", () => {
    const data = pricingJsonLd({
      url: "https://relationshipcopilot.com/pricing",
      faqs: [{ q: "Is Safety paywalled?", a: "No. Safety resources are free." }],
      freeFeatures: ["Safety resources — always free"],
      premiumFeatures: ["AI Relationship Blueprint"],
    });
    const graph = data["@graph"];
    expect(graph.some((n) => n["@type"] === "Organization")).toBe(true);
    expect(graph.some((n) => n["@type"] === "WebSite")).toBe(true);
    const app = graph.find(
      (n) =>
        Array.isArray(n["@type"]) &&
        (n["@type"] as string[]).includes("SoftwareApplication"),
    );
    const offers = app!.offers as { name: string; price: string }[];
    expect(offers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "Free", price: "0" }),
        expect.objectContaining({ name: "Premium", price: "18.00" }),
      ]),
    );
    const faq = graph.find((n) => n["@type"] === "FAQPage") as {
      mainEntity: { name: string }[];
    };
    expect(faq.mainEntity[0].name).toBe("Is Safety paywalled?");
  });
});
