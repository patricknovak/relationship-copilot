import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { startNewYearQuestion } from "@/app/actions/prompts";
import PendingButton from "@/components/PendingButton";
import { Avatar } from "@/components/ui/Avatar";
import { Icon } from "@/components/ui/Icon";
import { isClosedConnection } from "@/lib/connectionStatus";
import { dailyState } from "@/lib/dailyState";
import type { PromptQuestion } from "@/lib/database.types";
import {
  buildLookBack,
  loadSets,
  LOOK_BACK_MIN,
  lookBackDate,
  lookBackYear,
  newYearSet,
  pickNewYearQuestion,
  revealedThisYear,
  setsToShow,
} from "@/lib/lookBack";
import { createClient, getUser } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Looking back" };

// A pair's year in their own words, for New Year. Every read goes through the
// member's own session, so the RLS reveal gate decides what can appear, and
// only sets that are already revealed are asked for.
export default async function LookBackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [user, { data: conn }, { data: members }] = await Promise.all([
    getUser(),
    supabase.from("connections").select("id, type, status, timezone").eq("id", id).maybeSingle(),
    supabase.from("connection_members").select("user_id, joined_at").eq("connection_id", id),
  ]);
  if (!conn || !user) notFound();
  // Someone left, or an account was deleted: the connection page says so, and
  // this page stays out of it.
  if (isClosedConnection(conn.status)) redirect(`/connections/${id}`);
  const them = (members ?? []).find((m) => m.user_id !== user.id && m.joined_at)?.user_id;
  if (!them) redirect(`/connections/${id}`);

  const historyHref = `/connections/${id}/history`;
  const today = lookBackDate(conn.timezone);
  const year = lookBackYear(today);
  if (year === null) redirect(historyHref);

  const instances = await loadSets(supabase, id);
  const revealed = revealedThisYear(instances, today, conn.timezone);
  const sets = setsToShow(revealed);
  const run = newYearSet(instances, year);
  const [{ data: responses }, { data: profiles }, { data: myRun }, { data: theirRun }] =
    await Promise.all([
      sets.length
        ? supabase
            .from("prompt_responses")
            .select("instance_id, user_id, answers")
            .in("instance_id", sets.map((i) => i.id))
        : Promise.resolve({ data: [] }),
      supabase.from("partner_profiles").select("id, display_name").in("id", [user.id, them]),
      run
        ? supabase
            .from("prompt_responses")
            .select("id")
            .eq("instance_id", run.id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      run
        ? supabase.rpc("others_have_answered", { p_instance: run.id })
        : Promise.resolve({ data: false }),
    ]);
  const months = buildLookBack({
    sets,
    responses: responses ?? [],
    me: user.id,
    them,
    tz: conn.timezone,
  });
  const shown = new Set(months.flatMap((m) => m.items.map((i) => i.instanceId)));
  if (shown.size < LOOK_BACK_MIN) redirect(historyHref);

  const nameOf = (uid: string) =>
    profiles?.find((p) => p.id === uid)?.display_name?.trim() || null;
  const myName = nameOf(user.id);
  const themName = nameOf(them);
  const earlier = sets.length < instances.filter((i) => i.status === "revealed").length;

  const question = run
    ? ((run.questions as PromptQuestion[])[0]?.text ?? "")
    : pickNewYearQuestion(conn.type, instances);
  const state = dailyState({
    hasInstance: !!run,
    status: run?.status,
    iAnswered: !!myRun,
    theyAnswered: !!theirRun,
  });
  const line = {
    none: "You each answer in private. It opens when you both have.",
    answer: "You each answer in private. It opens when you both have.",
    your_turn: `${themName ?? "Your person"} has answered. Answer yours and you'll both see both.`,
    waiting: `Your answer is in. It opens as soon as ${themName ?? "your person"} answers.`,
    revealed: "You've both answered this one.",
  }[state];
  const cta = {
    none: "Answer this one",
    answer: "Answer this one",
    your_turn: "Answer this one",
    waiting: "Review your answer",
    revealed: "See what you both said",
  }[state];

  return (
    <div className="page has-tabbar">
      <Link href={`/connections/${id}`} className="back-link">
        <Icon name="arrow-left" className="h-4 w-4" />
        Back
      </Link>
      <p className="eyebrow mt-3">You and {themName ?? "your person"}</p>
      <h1 className="mt-2 text-display-md">What you&apos;ve told each other</h1>
      <p className="mt-3 max-w-xl text-ink-soft">
        Questions you both answered this past year, in the order they opened. Read it on your own,
        or side by side.
      </p>

      {months.map((m) => (
        <section key={m.label} className="mt-10">
          <h2 className="text-xl">{m.label}</h2>
          <ul className="mt-4 space-y-5">
            {m.items.map((it) => (
              <li key={it.key} className="card !p-4 sm:!p-5">
                <h3 className="font-display text-xl leading-snug text-ink">{it.question}</h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {[
                    { mine: true, label: "You", avatar: myName ?? "You", text: it.mine },
                    { mine: false, label: themName ?? "Them", avatar: themName ?? "?", text: it.theirs },
                  ].map((a) => (
                    <div key={a.label} className={a.mine ? "answer-you" : "answer-them"}>
                      <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                        <Avatar name={a.avatar} size="xs" variant={a.mine ? "you" : "them"} ring={false} />
                        {a.label}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap break-words text-base leading-relaxed text-ink">
                        {a.text}
                      </p>
                    </div>
                  ))}
                </div>
                <Link
                  href={`/connections/${id}/prompts/${it.instanceId}`}
                  prefetch={false}
                  className="link mt-2 inline-flex items-center gap-1 py-1.5 text-sm"
                >
                  Talk about it
                  <span className="sr-only">: {it.question}</span>
                  <Icon name="arrow-right" className="h-3.5 w-3.5" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {earlier && (
        <p className="mt-8 text-sm text-ink-soft">
          The rest is in{" "}
          <Link href={historyHref} className="link">
            Everything you&apos;ve revealed
          </Link>
          .
        </p>
      )}

      <section id="new-year" aria-labelledby="new-year-heading" className="card-hero mt-12 scroll-mt-24">
        <h2 id="new-year-heading" className="eyebrow">
          One for the new year
        </h2>
        <p className="mt-3 font-display text-2xl leading-snug text-ink">&ldquo;{question}&rdquo;</p>
        <p className="mt-2 text-sm text-ink-soft">{line}</p>
        {run ? (
          <Link
            href={`/connections/${id}/prompts/${run.id}`}
            className={`${state === "waiting" || state === "revealed" ? "btn-secondary" : "btn-primary"} mt-4 inline-flex`}
          >
            {cta}
            <Icon name="arrow-right" className="h-4 w-4" />
          </Link>
        ) : (
          <form action={startNewYearQuestion.bind(null, id)} className="mt-4">
            <PendingButton className="btn-primary" pendingLabel="Opening…">
              {cta}
            </PendingButton>
          </form>
        )}
      </section>
    </div>
  );
}
