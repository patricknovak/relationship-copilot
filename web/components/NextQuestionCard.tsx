import Link from "next/link";
import PendingButton from "@/components/PendingButton";
import { Icon } from "@/components/ui/Icon";
import { turnOnDailyReminderHere } from "@/app/actions/profile";
import { nextQuestionCopy, type NextQuestion } from "@/lib/nextQuestion";

/**
 * The way on from a reveal, at the end of the page both people read. Either
 * today's question is waiting (often the case for a new pair: the inviter's
 * answer sat there for a day or two before the other person joined), or it
 * opens tomorrow and they can ask to be told.
 */
export default function NextQuestionCard({
  connectionId,
  instanceId,
  next,
  themName,
  dailyEmail,
  first,
}: {
  connectionId: string;
  /** The reveal this card sits under. */
  instanceId: string;
  next: NextQuestion;
  themName: string | null;
  /** Whether the opt-in "new question" email can go out, and is on. */
  dailyEmail: "unavailable" | "off" | "on";
  /** The pair's first reveal: the offer stands out once, then steps back. */
  first: boolean;
}) {
  const copy = nextQuestionCopy(next.state, themName);
  const ready = copy.cta !== null && next.id !== null;
  return (
    <section
      id="next-question"
      aria-labelledby="next-question-heading"
      className={`mt-10 scroll-mt-24 ${ready ? "card-hero" : "card"}`}
    >
      <p className="eyebrow">Next question</p>
      <h2 id="next-question-heading" className="mt-2 text-xl">
        {copy.headline}
      </h2>
      {ready && next.text && (
        <p className="mt-3 font-display text-2xl leading-snug text-ink">
          &ldquo;{next.text}&rdquo;
        </p>
      )}
      <p className="mt-2 text-sm text-ink-soft">{copy.body}</p>
      {ready ? (
        <Link href={`/connections/${connectionId}/prompts/${next.id}`} className="btn-primary mt-4 inline-flex">
          {copy.cta}
          <Icon name="arrow-right" className="h-4 w-4" />
        </Link>
      ) : next.state === "revealed" && dailyEmail !== "unavailable" ? (
        // Announced when the button is replaced by the confirmation.
        <div aria-live="polite" className="mt-4">
          {dailyEmail === "on" ? (
            <p className="flex items-start gap-2 text-sm font-medium text-ink">
              <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" />
              <span>
                We&apos;ll email you when it&apos;s ready. You can change this in{" "}
                <Link href="/account" className="link">
                  Account
                </Link>
                .
              </span>
            </p>
          ) : (
            <form action={turnOnDailyReminderHere.bind(null, connectionId, instanceId)}>
              <PendingButton className={first ? "btn-primary" : "btn-secondary btn-sm"} pendingLabel="Saving…">
                <Icon name="bell" className="h-4 w-4" />
                Email me when it&apos;s ready
              </PendingButton>
              <p className="mt-2 text-xs text-ink-faint">
                Only on days you haven&apos;t answered yet. Turn it off any time.
              </p>
            </form>
          )}
        </div>
      ) : (
        <Link href={`/connections/${connectionId}#today`} className="link mt-3 inline-block text-sm">
          Back to your connection
        </Link>
      )}
    </section>
  );
}
