import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QuestionsCta from "@/components/QuestionsCta";
import { forPageBySlug } from "@/lib/forPages";
import { breadcrumbJsonLdScriptContent, faqPageJsonLdScriptContent } from "@/lib/jsonLd";
import { NEW_YEAR_PAGE, NEW_YEAR_PATH } from "@/lib/newYearQuestions";
import {
  QUESTION_PAGES,
  QUESTIONS_BLOCK_COPY,
  QUESTIONS_HUB,
  QUESTIONS_SIGN_IN_HINT,
  questionPageBySlug,
} from "@/lib/questionPages";
import type { QuestionSection } from "@/lib/questionSections";
import { canonicalUrl, pageOpenGraph } from "@/lib/site";
import SharePublic from "@/components/SharePublic";
import { Icon } from "@/components/ui/Icon";

export function generateStaticParams() {
  return QUESTION_PAGES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = questionPageBySlug(slug);
  if (!page) return { title: "Questions" };
  const url = canonicalUrl(`/questions/${page.slug}`);
  return {
    title: page.metaTitle,
    description: page.metaDescription,
    alternates: { canonical: url },
    openGraph: pageOpenGraph({
      title: page.metaTitle,
      description: page.metaDescription,
      url,
    }),
  };
}

export default async function QuestionsTypePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = questionPageBySlug(slug);
  if (!page) notFound();

  const url = canonicalUrl(`/questions/${page.slug}`);
  const article = forPageBySlug(page.forSlug)?.article;

  return (
    <div className="page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: faqPageJsonLdScriptContent({ url, faqs: page.faqs }),
        }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: breadcrumbJsonLdScriptContent([
            { name: QUESTIONS_HUB.title, url: canonicalUrl("/questions") },
            { name: page.title, url },
          ]),
        }}
      />
      <Link href="/questions" className="back-link">
        <Icon name="arrow-left" className="h-4 w-4" />
        All question lists
      </Link>
      <h1 className="mt-4 text-display-lg">{page.title}</h1>
      <p className="mt-4 text-base leading-relaxed text-ink-soft">{page.intro}</p>
      {page.sections && (
        <nav className="mt-5 flex flex-wrap gap-2" aria-label="On this page">
          {page.sections.map((s) => (
            <a key={s.id} href={`#${s.id}`} className="chip chip-hover">
              {s.navLabel ?? s.title}
            </a>
          ))}
        </nav>
      )}
      <div className="mt-5">
        <SharePublic url={url} text={page.title} label="Share this list" />
      </div>

      {page.howTo && (
        <section className="card-tint mt-8">
          <h2 className="text-lg">How to use them</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-soft">{page.howTo}</p>
        </section>
      )}

      {page.sections ? (
        page.sections.map((s) => <Section key={s.id} section={s} />)
      ) : (
        <ol className="stagger mt-10 space-y-3">
          {page.questions.map((q, i) => (
            <li key={q.text} className="card flex gap-4 !p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-100 font-display text-base text-brand-800 dark:bg-brand-900/40 dark:text-brand-100">
                {i + 1}
              </span>
              <p className="pt-1.5 font-display text-lg leading-snug text-ink">
                &ldquo;{q.text}&rdquo;
              </p>
            </li>
          ))}
        </ol>
      )}

      <section className="card-hero mt-12 text-center">
        <p className="mx-auto max-w-md text-base leading-relaxed text-ink">
          {QUESTIONS_BLOCK_COPY}
        </p>
        <div className="mt-5">
          <QuestionsCta page={page.slug} listSlug={page.slug} />
        </div>
        <p className="mt-3 text-xs text-ink-faint">{QUESTIONS_SIGN_IN_HINT}</p>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl">Common questions</h2>
        <div className="mt-5 space-y-3">
          {page.faqs.map((f) => (
            <details key={f.q} className="card group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink [&::-webkit-details-marker]:hidden">
                {f.q}
                <Icon
                  name="plus"
                  className="h-4 w-4 shrink-0 text-brand-500 transition-transform group-open:rotate-45 dark:text-brand-300"
                />
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {article && (
        <Link href={`/library/${article.slug}`} className="card card-hover mt-12 flex items-center gap-3 !p-4">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-200">
            <Icon name="book" className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="eyebrow block">From the library</span>
            <span className="block font-display text-lg leading-snug text-ink">{article.title}</span>
          </span>
          <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-ink-faint" />
        </Link>
      )}

      <nav className="mt-12" aria-label="More question lists">
        <h2 className="text-2xl">More question lists</h2>
        <ul className="mt-4 grid gap-x-6 text-sm sm:grid-cols-2">
          {QUESTION_PAGES.filter((p) => p.slug !== page.slug).map((p) => (
            <li key={p.slug}>
              <Link href={`/questions/${p.slug}`} className="link inline-block py-2">
                {p.title}
              </Link>
            </li>
          ))}
          <li>
            <Link href={NEW_YEAR_PATH} className="link inline-block py-2">
              {NEW_YEAR_PAGE.title}
            </Link>
          </li>
          <li>
            <Link href={`/for/${page.forSlug}`} className="link inline-block py-2">
              How it works with {page.forLabel}
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  );
}

/** One heading and its questions; a mentor's side has several small groups. */
function Section({ section }: { section: QuestionSection }) {
  return (
    <section id={section.id} className="mt-12 scroll-mt-20">
      <h2 className="text-2xl">{section.title}</h2>
      {section.intro && (
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">{section.intro}</p>
      )}
      {section.groups.map((g, i) => (
        <div key={g.title ?? i} className={g.title ? "mt-6" : "mt-4"}>
          {g.title && <h3 className="text-sm font-semibold text-ink-soft">{g.title}</h3>}
          <ul className="card mt-3 divide-y divide-surface-line !px-5 !py-1">
            {g.questions.map((q) => (
              <li key={q} className="py-3.5 font-display text-lg leading-snug text-ink">
                {q}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
