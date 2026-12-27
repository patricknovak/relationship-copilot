import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QuestionsCta from "@/components/QuestionsCta";
import SharePublic from "@/components/SharePublic";
import { Icon } from "@/components/ui/Icon";
import {
  NEW_YEAR_GROUPS,
  NEW_YEAR_PATH,
  newYearQuestionById,
  newYearQuestionPath,
} from "@/lib/newYearQuestions";
import { QUESTIONS_SIGN_IN_HINT } from "@/lib/questionPages";
import { canonicalUrl, pageOpenGraph } from "@/lib/site";

// One New Year question on its own: for two people sharing a phone, and to
// send to someone. The id picks from the fixed list (lib/newYearQuestions.ts);
// nothing from the address is ever shown.
type Props = { params: Promise<{ id: string }> };

export function generateStaticParams() {
  return NEW_YEAR_GROUPS.flatMap((g) => [...g.back, ...g.ahead]).map((q) => ({ id: q.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = newYearQuestionById((await params).id);
  if (!found) return { title: "New Year questions" };
  const { question, group } = found;
  const url = canonicalUrl(newYearQuestionPath(question.id));
  const description = `A New Year question ${group.title.toLowerCase()}. Think of your own answer before you hear theirs.`;
  return {
    title: question.text,
    description,
    // Search engines get the whole list; chat apps read the og: fields, which
    // name this one question.
    alternates: { canonical: canonicalUrl(NEW_YEAR_PATH) },
    openGraph: pageOpenGraph({
      title: question.text,
      description,
      url,
      images: [
        { url: `${url}/preview.png`, width: 1200, height: 630, alt: question.text, type: "image/png" },
      ],
    }),
  };
}

export default async function NewYearQuestionPage({ params }: Props) {
  const found = newYearQuestionById((await params).id);
  if (!found) notFound();
  const { question, group, position, total, next } = found;
  const forWhom = group.title.toLowerCase();

  return (
    <div className="page">
      <Link href={NEW_YEAR_PATH} className="back-link">
        <Icon name="arrow-left" className="h-4 w-4" />
        All New Year questions
      </Link>

      <section className="card-hero mt-6" aria-label="New Year question">
        <div className="flex items-center justify-between gap-3">
          <p className="eyebrow">New Year question {forWhom}</p>
          <span className="pill-quiet shrink-0">
            {position} of {total}
          </span>
        </div>
        <h1 className="mt-6 text-display-lg">{question.text}</h1>
        <p className="mt-6 text-sm leading-relaxed text-ink-soft">
          Together? Each settle on your answer before either of you says it out loud. Apart? Send
          it, and answer it for each other.
        </p>
      </section>

      <div className="mt-5">
        {/* replace: Back goes to the list, however many they went through. */}
        <Link href={newYearQuestionPath(next.id)} replace className="btn-primary btn-lg w-full sm:w-auto">
          Another question
          <Icon name="arrow-right" className="h-4 w-4" />
        </Link>
      </div>
      <div className="mt-4">
        <SharePublic
          key={question.id}
          url={canonicalUrl(newYearQuestionPath(question.id))}
          text={question.text}
          label="Send this question"
        />
      </div>

      <section className="mt-12">
        <h2 className="text-2xl">Easier to write than to say?</h2>
        <p className="mt-2 text-base leading-relaxed text-ink-soft">
          Make a free account and send one person a link. You each answer in private, and neither
          of you sees the other&apos;s answer until you&apos;ve both shared. You&apos;ll get our
          questions {forWhom}; this one may not come first.
        </p>
        <div className="mt-5">
          <QuestionsCta page="new-year-question" listSlug={group.slug} />
        </div>
        <p className="mt-3 text-xs text-ink-soft">{QUESTIONS_SIGN_IN_HINT}</p>
      </section>
    </div>
  );
}
