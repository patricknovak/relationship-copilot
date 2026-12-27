import type { Metadata } from "next";
import Link from "next/link";
import { signInVia } from "@/lib/signInCopy";
import { createClient, getUser } from "@/lib/supabase/server";
import { connectionLabel } from "@/lib/relationships";
import { isClosedConnection } from "@/lib/connectionStatus";
import {
  CATCH_UP_WINDOW_DAYS,
  connectionBadge,
  dailyState,
  shiftDate,
  todayIn,
  todayUtc,
  waitingDailies,
} from "@/lib/dailyState";
import { fetchOthersHaveAnswered } from "@/lib/othersHaveAnswered";
import { PREMIUM_MONTHLY_DISPLAY } from "@/lib/pricing";
import { connectionsSummary } from "@/lib/connectionsSummary";
import type { ConnectionType } from "@/lib/database.types";
import { Avatar } from "@/components/ui/Avatar";
import { Icon, TYPE_ICON, TYPE_TINT } from "@/components/ui/Icon";
import EmptyState from "@/components/ui/EmptyState";
import LookBackCard from "@/components/LookBackCard";
import { offerLookBack } from "@/lib/lookBack";

type ConnectionRow = {
  id: string;
  type: ConnectionType;
  status: string;
  them: string | null;
  badge: ReturnType<typeof connectionBadge>;
};

const BADGE_CLS: Record<NonNullable<ConnectionRow["badge"]>["tone"], string> = {
  action: "pill-action",
  quiet: "pill-quiet",
  done: "pill-done",
};

function ConnectionList({ items }: { items: ConnectionRow[] }) {
  return (
    <ul className="stagger mt-5 space-y-3">
      {items.map((c) => {
        const pending = c.status === "pending";
        return (
          <li key={c.id}>
            <Link
              href={`/connections/${c.id}`}
              className="card card-hover group flex items-center gap-4 !p-4"
            >
              {c.them ? (
                <Avatar name={c.them} size="lg" variant="them" />
              ) : (
                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-brand-300 text-brand-400 dark:border-brand-700">
                  <Icon name={pending ? "send" : TYPE_ICON[c.type]} className="h-6 w-6" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="truncate font-display text-xl text-ink">
                    {c.them ?? connectionLabel(c.type)}
                  </p>
                  {c.badge ? (
                    <span className={BADGE_CLS[c.badge.tone]}>{c.badge.label}</span>
                  ) : (
                    <span className={c.status === "active" ? "pill-brand" : "pill-quiet"}>
                      {STATUS_LABEL[c.status] ?? c.status}
                    </span>
                  )}
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-soft">
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${TYPE_TINT[c.type]}`}>
                    <Icon name={TYPE_ICON[c.type]} className="h-2.5 w-2.5" strokeWidth={2.2} />
                  </span>
                  {c.them
                    ? connectionLabel(c.type)
                    : pending
                      ? "Open it to send your invite link"
                      : (STATUS_LABEL[c.status] ?? c.status)}
                </p>
              </div>
              <Icon
                name="chevron-right"
                className="hidden h-5 w-5 shrink-0 text-ink-faint transition group-hover:translate-x-0.5 group-hover:text-brand-600 sm:block"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Waiting for your person",
  onboarding: "First questions",
  active: "Active",
  archived: "Archived",
  blocked: "Blocked",
};

export const metadata: Metadata = { title: "Your connections" };

export default async function ConnectionsPage() {
  const supabase = await createClient();
  // RLS scopes this to the signed-in user's connections.
  const [user, { data: connections }] = await Promise.all([
    getUser(),
    supabase
      .from("connections")
      .select("id, type, status, created_at, timezone")
      .order("created_at", { ascending: false }),
  ]);

  const ids = (connections ?? []).map((c) => c.id);

  // The other person in each connection, by display name only.
  //
  // Independent of the question reads below, so they all run together.
  const themByConnection = new Map<string, string | null>();
  // Members rows exist only once someone has joined (accept_invite).
  const partnerJoined = new Set<string>();
  const namesP = (async () => {
  if (ids.length && user) {
    const { data: members } = await supabase
      .from("connection_members")
      .select("connection_id, user_id")
      .in("connection_id", ids)
      .neq("user_id", user.id);
    for (const m of members ?? []) partnerJoined.add(m.connection_id);
    const otherIds = Array.from(new Set((members ?? []).map((m) => m.user_id)));
    const { data: profiles } = otherIds.length
      ? await supabase
          .from("partner_profiles")
          .select("id, display_name")
          .in("id", otherIds)
      : { data: [] as { id: string; display_name: string | null }[] };
    for (const m of members ?? []) {
      const name = profiles?.find((p) => p.id === m.user_id)?.display_name;
      themByConnection.set(m.connection_id, name?.trim() || null);
    }
  }
  })();

  // Whose turn it is in each connection. Reads go through RLS; the boolean
  // RPC is the only way to learn the other person has answered before you
  // have. Today's question, earlier ones they answered and you have not, and
  // open activities all count: a list that only looked at today said
  // "Waiting on them" to someone whose answer was the one being waited for.
  const joinable = (connections ?? []).filter(
    (c) => c.status === "active" || c.status === "onboarding",
  );
  const activeIds = joinable.map((c) => c.id);
  const todayFor = new Map(joinable.map((c) => [c.id, todayIn(c.timezone)] as const));
  const firstSetIds = (connections ?? [])
    .filter((c) => c.status === "pending" || c.status === "onboarding")
    .map((c) => c.id);

  type Open = { id: string; connection_id: string; kind: string; status: string; scheduled_for: string | null };
  const COLS = "id, connection_id, kind, status, scheduled_for";
  const none = Promise.resolve({ data: [] as Open[] });
  // The New Year look back is offered here only to someone with one live
  // connection. With several, each has it on its own page: this list is not
  // the place to single one out.
  const live = (connections ?? []).filter((c) => !isClosedConnection(c.status));
  const only = live.length === 1 && joinable.includes(live[0]) ? live[0] : null;
  const [, dailiesRes, runsRes, firstRes, revealedRes, lookBack] = await Promise.all([
    namesP,
    // From a day before the catch-up window, since "today" differs by zone.
    activeIds.length
      ? supabase
          .from("prompt_instances")
          .select(COLS)
          .in("connection_id", activeIds)
          .eq("kind", "daily")
          .gte("scheduled_for", shiftDate(todayUtc(), -(CATCH_UP_WINDOW_DAYS + 1)))
      : none,
    activeIds.length
      ? supabase
          .from("prompt_instances")
          .select(COLS)
          .in("connection_id", activeIds)
          .in("kind", ["quiz", "challenge"])
          .eq("status", "open")
      : none,
    firstSetIds.length
      ? supabase
          .from("prompt_instances")
          .select(COLS)
          .in("connection_id", firstSetIds)
          .eq("kind", "onboarding")
      : none,
    // Only asked for pairs whose long first set is still open.
    firstSetIds.length
      ? supabase
          .from("prompt_instances")
          .select("connection_id")
          .in("connection_id", firstSetIds)
          .eq("status", "revealed")
      : Promise.resolve({ data: [] as { connection_id: string }[] }),
    only ? offerLookBack(supabase, only) : Promise.resolve(false),
  ]);
  const dailies: Open[] = dailiesRes.data ?? [];
  const runs: Open[] = runsRes.data ?? [];
  const firstSets: Open[] = firstRes.data ?? [];
  const revealedIn = new Set((revealedRes.data ?? []).map((r) => r.connection_id));

  const openIds = [...dailies, ...runs, ...firstSets]
    .filter((i) => i.status === "open")
    .map((i) => i.id);
  // My own answers to anything still open. Asked by connection rather than by
  // a list of ids: a quiet month across several people is hundreds of ids,
  // more than fits in one request address.
  const { data: mine } =
    openIds.length && user
      ? await supabase
          .from("prompt_responses")
          .select("instance_id, prompt_instances!inner(connection_id, status)")
          .eq("user_id", user.id)
          .in("prompt_instances.connection_id", [...new Set([...activeIds, ...firstSetIds])])
          .eq("prompt_instances.status", "open")
      : { data: [] as { instance_id: string }[] };
  const answeredByMe = new Set((mine ?? []).map((r) => r.instance_id));
  const answeredByThem = await fetchOthersHaveAnswered(
    supabase,
    openIds.filter((x) => !answeredByMe.has(x)),
  );
  const stateOf = (i: Open | undefined) =>
    dailyState({
      hasInstance: !!i,
      status: i?.status,
      iAnswered: !!i && answeredByMe.has(i.id),
      theyAnswered: !!i && (i.status === "revealed" || answeredByThem.has(i.id)),
    });

  const badgeByConnection = new Map<string, ConnectionRow["badge"]>();
  for (const c of connections ?? []) {
    if (c.status !== "active" && c.status !== "onboarding" && c.status !== "pending") continue;
    const today = todayFor.get(c.id) ?? todayUtc();
    const ours = dailies.filter((d) => d.connection_id === c.id);
    const waitingOnMe =
      waitingDailies({ instances: ours, today, answeredByMe, answeredByThem }).length +
      runs.filter(
        (r) => r.connection_id === c.id && !answeredByMe.has(r.id) && answeredByThem.has(r.id),
      ).length;
    badgeByConnection.set(
      c.id,
      connectionBadge({
        joined: partnerJoined.has(c.id),
        daily: stateOf(ours.find((d) => d.scheduled_for === today)),
        firstSet: stateOf(firstSets.find((i) => i.connection_id === c.id)),
        onFirstSet: c.status === "pending" || c.status === "onboarding",
        waitingOnMe,
        hasRevealed: revealedIn.has(c.id),
      }),
    );
  }

  const rows: ConnectionRow[] = (connections ?? []).map((c) => ({
    id: c.id,
    type: c.type,
    status: c.status,
    them: themByConnection.get(c.id) ?? null,
    badge: badgeByConnection.get(c.id) ?? null,
  }));

  const listed = rows.filter((c) => c.status !== "archived");
  const yourTurn = listed.filter((c) => c.badge?.tone === "action").length;
  const awaitingJoin = listed.filter((c) => c.status === "pending").length;

  return (
    <div className="page has-tabbar">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Your people</p>
          <h1 className="mt-2 text-display-md">Your connections</h1>
          {listed.length > 0 && (
            <p className="mt-2 text-sm text-ink-soft">
              {connectionsSummary({ yourTurn, awaitingJoin })}
            </p>
          )}
        </div>
        <Link href="/connections/new" className="btn-primary">
          <Icon name="plus" className="h-4 w-4" strokeWidth={2.2} />
          New connection
        </Link>
      </div>

      {rows.length === 0 ? (
        <div className="mt-10">
          <EmptyState
            icon="rings"
            title="Invite someone to start"
            body={
              <>
                Create a connection, share the link, and answer your first
                questions together. You both sign in with {signInVia()}. Safety resources stay
                free; Premium ({PREMIUM_MONTHLY_DISPLAY}) is optional.
              </>
            }
          >
            <Link href="/connections/new" className="btn-primary btn-lg">
              Create and invite
              <Icon name="arrow-right" className="h-4 w-4" />
            </Link>
          </EmptyState>
        </div>
      ) : (
        <>
          <ConnectionList items={listed} />
          {only && lookBack && partnerJoined.has(only.id) && (
            <LookBackCard connectionId={only.id} themName={themByConnection.get(only.id) ?? null} />
          )}
          {rows.some((c) => c.status === "archived") && (
            <details className="mt-10">
              <summary className="inline-block cursor-pointer list-none py-2 text-sm font-medium text-ink-faint hover:text-ink [&::-webkit-details-marker]:hidden">
                Archived ({rows.filter((c) => c.status === "archived").length})
              </summary>
              <div className="mt-3 opacity-70">
                <ConnectionList
                  items={rows.filter((c) => c.status === "archived")}
                />
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
