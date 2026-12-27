import type { Metadata } from "next";
import Link from "next/link";
import SharePublic from "@/components/SharePublic";
import TryQuestion from "@/components/TryQuestion";
import { Icon, TYPE_ICON, TYPE_TINT } from "@/components/ui/Icon";
import { forPageBySlug } from "@/lib/forPages";
import {
  NEW_YEAR_GROUPS,
  NEW_YEAR_PAGE,
  NEW_YEAR_PATH,
  newYearQuestionPath,
  newYearTryPeople,
  type NewYearQuestion,
} from "@/lib/newYearQuestions";
import { questionPageBySlug } from "@/lib/questionPages";
import { canonicalUrl, pageOpenGraph } from "@/lib/site";

const url = canonicalUrl(NEW_YEAR_PATH);

export const metadata: Metadata = {
  title: NEW_YEAR_PAGE.metaTitle,
  description: NEW_YEAR_PAGE.metaDescription,
  alternates: { canonical: url },
  openGraph: pageOpenGraph({
    title: NEW_YEAR_PAGE.metaTitle,
    description: NEW_YEAR_PAGE.metaDescription,
    url,
  }),
};

export default function NewYearQuestionsPage() {
  return (
    <div className="page">
      <Link href="/questions" className="back-link">
        <Icon name="arrow-left" className="h-4 w-4" />
        All question lists
      </Link>
      <h1 className="mt-4 text-display-lg">{NEW_YEAR_PAGE.title}</h1>
      <p className="mt-4 text-base leading-relaxed text-ink-soft">{NEW_YEAR_PAGE.intro}</p>
      <nav className="mt-5 flex flex-wrap gap-2" aria-label="On this page">
        {NEW_YEAR_GROUPS.map((g) => (
          <a key={g.slug} href={`#${g.slug}`} className="chip chip-hover">
            {g.title}
          </a>
        ))}
        <a href="#try" className="chip chip-hover">
          Answer one here
        </a>
      </nav>

      <section className="card-tint mt-8">
        <h2 className="text-lg">A good way to ask them</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
          Pick one, not all of them. Each write your answer down before either of you says it
          out loud, then swap. Whoever goes second can&apos;t be steered by whoever went first.
        </p>
        <p className="mt-2 text-sm leading-relaxed text-ink-soft">
          Tap a question to see it on its own, for two people and one phone, or to send it to
          someone.
        </p>
      </section>

      {NEW_YEAR_GROUPS.map((g) => {
        const type = forPageBySlug(g.slug)?.type;
        return (
          <section key={g.slug} id={g.slug} className="mt-12 scroll-mt-20">
            <h2 className="flex items-center gap-3 text-2xl">
              {type && (
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${TYPE_TINT[type]}`}>
                  <Icon name={TYPE_ICON[type]} className="h-5 w-5" />
                </span>
              )}
              {g.title}
            </h2>
            <QuestionList label="Looking back" questions={g.back} />
            <QuestionList label="Looking ahead" questions={g.ahead} />
            <p className="mt-4 text-sm text-ink-soft">
              Want more? See{" "}
              <Link href={`/questions/${g.slug}`} className="link">
                {questionPageBySlug(g.slug)?.title.toLowerCase()}
              </Link>
              .
            </p>
          </section>
        );
      })}

      <div className="mt-14">
        <TryQuestion people={newYearTryPeople()} page="try-new-year" />
      </div>

      <div className="mt-8">
        <SharePublic url={url} text={NEW_YEAR_PAGE.title} label="Share this list" />
      </div>
    </div>
  );
}

function QuestionList({ label, questions }: { label: string; questions: NewYearQuestion[] }) {
  return (
    <>
      <h3 className="mt-6 text-sm font-semibold text-ink-soft">{label}</h3>
      <ul className="mt-3 space-y-3">
        {questions.map((q) => (
          <li key={q.id}>
            <Link
              href={newYearQuestionPath(q.id)}
              prefetch={false}
              className="card card-hover flex items-center gap-3 !p-4 font-display text-lg leading-snug text-ink"
            >
              <span className="min-w-0 flex-1">{q.text}</span>
              <Icon name="chevron-right" className="h-5 w-5 shrink-0 text-ink-faint" />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
