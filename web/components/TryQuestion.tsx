"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AuthSwitch } from "@/components/AuthHint";
import SafetySupport from "@/components/SafetySupport";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { pushQuestionsCtaClick } from "@/lib/analytics";
import { questionsCtaHrefs } from "@/lib/questionsCta";
import { detectSafetySignals, type SafetySeverity } from "@/lib/safety";
import { keepTryDraft, readTryDraft, type TryPerson } from "@/lib/tryQuestion";

// One real question, answered before any sign-up (lib/tryQuestion.ts). The
// other half stays a locked box: we never make up what their person would say.
export default function TryQuestion({
  people,
  page,
}: {
  people: TryPerson[];
  /** `page` value on the existing questions_cta_click event. */
  page: string;
}) {
  const [who, setWho] = useState(0);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [done, setDone] = useState(false);
  const [empty, setEmpty] = useState(false);
  const [safety, setSafety] = useState<SafetySeverity>("none");
  // Not a controlled field: on a slow phone people type before this script
  // runs, and React would put a controlled one back to empty.
  const box = useRef<HTMLTextAreaElement>(null);
  const result = useRef<HTMLDivElement>(null);

  const person = people[who];
  const question = person.questions[index % person.questions.length];

  useEffect(() => {
    const early = box.current?.value ?? "";
    if (early.trim()) {
      setAnswer(early);
      return;
    }
    const kept = readTryDraft();
    if (!kept) return;
    const w = people.findIndex((p) => p.questions.includes(kept.question));
    if (w < 0) return;
    setWho(w);
    setIndex(people[w].questions.indexOf(kept.question));
    setAnswer(kept.answer);
    if (box.current) box.current.value = kept.answer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function change(nextWho: number, nextIndex: number) {
    setWho(nextWho);
    setIndex(nextIndex);
    const p = people[nextWho];
    keepTryDraft({ question: p.questions[nextIndex % p.questions.length], answer });
  }

  function finish() {
    const words = box.current?.value ?? "";
    if (!words.trim()) {
      setEmpty(true);
      box.current?.focus();
      return;
    }
    setAnswer(words);
    // The free safety screen, run here in the browser: nothing is logged.
    setSafety(detectSafetySignals(words).severity);
    setDone(true);
    requestAnimationFrame(() => result.current?.focus());
  }

  function edit() {
    setDone(false);
    requestAnimationFrame(() => box.current?.focus());
  }

  const { signedIn, signedOut } = questionsCtaHrefs(person.slug);
  const invite = (href: string) => (
    <Link
      href={href}
      onClick={() => pushQuestionsCtaClick(page)}
      className="btn-primary btn-lg w-full sm:w-auto"
    >
      Invite {person.them}
      <Icon name="arrow-right" className="h-4 w-4" />
    </Link>
  );

  return (
    <section
      id="try"
      aria-label="Try one question"
      className="card-hero scroll-mt-20 text-left"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">Try one question</p>
        <span className="pill-quiet">No sign-up</span>
      </div>

      {!done && people.length > 1 && (
        <fieldset className="mt-4">
          <legend className="text-sm text-ink-soft">Who do you have in mind?</legend>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {people.map((p, i) => (
              <label
                key={p.slug}
                className="cursor-pointer rounded-full border border-surface-line bg-surface px-3 py-2.5 text-sm font-medium text-ink-soft transition hover:border-brand-400 has-[:checked]:border-brand-700 has-[:checked]:bg-brand-700 has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500 has-[:focus-visible]:ring-offset-2 dark:has-[:checked]:bg-brand-500"
              >
                <input
                  type="radio"
                  name="try-who"
                  checked={i === who}
                  onChange={() => change(i, 0)}
                  className="sr-only"
                />
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <p id="try-question" className="mt-4 font-display text-xl leading-snug text-ink sm:text-2xl">
        &ldquo;{question}&rdquo;
      </p>

      {/* Kept in the page when done, so going back to edit loses nothing. */}
      <div hidden={done}>
        <textarea
          ref={box}
          rows={4}
          maxLength={4000}
          defaultValue=""
          aria-labelledby="try-question"
          aria-describedby="try-private"
          placeholder="Write what's true for you…"
          onChange={(e) => {
            setAnswer(e.target.value);
            setEmpty(false);
            keepTryDraft({ question, answer: e.target.value });
          }}
          className="input mt-3 min-h-28 text-base leading-relaxed"
        />
        <p id="try-private" className="mt-2 flex items-start gap-1.5 text-xs text-ink-soft">
          <Icon name="lock" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Stays in this browser tab. It isn&apos;t sent to us, and it&apos;s gone when you close the tab.
        </p>
        {empty && (
          <p role="alert" className="mt-2 text-sm text-rose-700 dark:text-rose-300">
            Write a few words first. Nobody will see them.
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={finish} className="btn-primary">
            I&apos;ve answered
          </button>
          {person.questions.length > 1 && (
            <button
              type="button"
              onClick={() => change(who, (index + 1) % person.questions.length)}
              className="btn-ghost"
            >
              Another question
            </button>
          )}
        </div>
      </div>

      {done && (
        <div ref={result} tabIndex={-1} className="mt-4 outline-none">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="answer-you">
              <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                <Avatar name="You" size="xs" variant="you" ring={false} />
                You
              </p>
              <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-ink">
                {answer}
              </p>
              <button type="button" onClick={edit} className="link mt-2 py-1 text-xs">
                Change it
              </button>
            </div>
            <div className="answer-them flex flex-col items-start justify-center">
              <Icon name="lock" className="h-5 w-5 text-accent-700 dark:text-accent-300" />
              <p className="mt-2 text-sm leading-relaxed text-ink">
                Their answer would be here, hidden until you&apos;ve both shared. They
                couldn&apos;t see yours either.
              </p>
            </div>
          </div>

          {safety !== "none" && (
            <div className="mt-4">
              <SafetySupport level={safety} />
            </div>
          )}

          {safety !== "high" && (
            <>
              <h3 className="mt-5 font-display text-xl text-ink">That&apos;s your half.</h3>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                To do this for real, make a free account and send one person a link. You each
                answer on your own, then see both answers side by side.
              </p>
              <div className="mt-4">
                <AuthSwitch signedIn={invite(signedIn)} signedOut={invite(signedOut)} />
              </div>
              <p className="mt-3 text-xs leading-relaxed text-ink-soft">
                What you wrote here stays here. Once you&apos;re in, you&apos;ll get a question to
                answer together.
              </p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
