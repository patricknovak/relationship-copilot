-- 0053: two privacy tidy-ups.
--
--   1. Safety review labels stay internal. Signed-in people can still read
--      the safety records made from their own writing. Records made while
--      preparing a shared reflection (Blueprint, digest) are about both
--      people's words, so only the server reads them. Labels that older
--      reflections carried move to a server-only table; new reflections have
--      not carried them since 2026-12-22.
--   2. The "Things we're trying" list follows the rule 0052 set for answers,
--      replies and reactions: a closed connection takes no more changes.
--      Everyone who could read the list still can.
--
-- Nothing is dropped and no record is lost. The app works before and after
-- this runs. Re-runnable.

-- 1a. Safety records: your own writing only. An older record without a known
--     source counts as shared, as it already does in the data export.
alter policy safety_select on public.safety_events
  using (
    user_id = (select auth.uid())
    and surfaced_resources ->> 'source' in ('answer', 'discussion', 'blueprint_intake')
  );

-- 1b. Labels on older reflections: keep them for review, out of the shared row.
create table if not exists public.insight_review_labels (
  insight_id uuid primary key references public.relationship_insights (id) on delete cascade,
  categories jsonb not null,
  created_at timestamptz not null default now()
);
comment on table public.insight_review_labels is
  'Internal review labels moved off older relationship_insights rows (0053). Service role only.';
alter table public.insight_review_labels enable row level security;
revoke all on public.insight_review_labels from public, anon, authenticated;
grant select, insert, delete on public.insight_review_labels to service_role;

insert into public.insight_review_labels (insight_id, categories)
select id, coalesce(safety_flags -> 'categories', payload -> 'categories')
  from public.relationship_insights
 where safety_flags ? 'categories'
    or (payload ? 'safety' and payload ? 'categories')
on conflict (insight_id) do nothing;

update public.relationship_insights
   set safety_flags = safety_flags - 'categories',
       payload = case when payload ? 'safety' then payload - 'categories' else payload end
 where safety_flags ? 'categories'
    or (payload ? 'safety' and payload ? 'categories');

-- 2. The shared list: live connections only (connection_accepts_writes, 0052).
alter policy connection_goals_insert on public.connection_goals
  with check (
    created_by = (select auth.uid())
    and public.connection_accepts_writes(connection_id)
  );

alter policy connection_goals_update on public.connection_goals
  using (public.connection_accepts_writes(connection_id))
  with check (public.connection_accepts_writes(connection_id));

alter policy connection_goals_delete on public.connection_goals
  using (public.connection_accepts_writes(connection_id));
