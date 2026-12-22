-- Two gentle emails for a new pair in which nobody has answered anything.
--
-- Every notification that is on by default needs somebody to move first:
-- "your turn" fires when the other person answers, "you both answered" when
-- the reveal opens. A pair that joins and then goes quiet hears nothing at
-- all. The daily question email would reach them, but it is opt-in.
--
--   first_question           the day after the pair is complete, to anyone
--                            who has not already been told their questions
--                            are ready ("partner_joined" says that to the
--                            inviter the moment the other person joins);
--   first_question_reminder  one follow-up, three days after that, if there
--                            is still not a single answer from either side.
--
-- So nobody gets more than two emails about getting started. Both stop as
-- soon as either person answers anything: from then on "your turn" and the
-- 36-hour reminder take over. Both ride on the "your turn" preference and
-- are claimed in notification_log against the pair's first-questions
-- instance, once per person, like every other kind.
--
-- Additive: two more allowed kinds and one new function. No table, policy
-- or data changes. The app tolerates the function being absent (the job
-- reports "unavailable" and sends nothing), so applying this file is what
-- switches the two emails on.

alter table public.notification_log
  drop constraint if exists notification_log_kind_check;
alter table public.notification_log
  add constraint notification_log_kind_check
  check (kind in (
    'your_turn', 'revealed', 'daily_ready', 'partner_joined',
    'discussion_reply', 'turn_reminder',
    'first_question', 'first_question_reminder'
  ));

-- Candidates, selected server-side. One row per (pair, person) where:
--   * the connection is live and has exactly two joined members;
--   * neither has saved an answer with content to anything in it;
--   * the wait is measured from the later of the two joins, and is inside
--     the window (bounded, so switching email on late never mails a pair
--     that went quiet long ago);
--   * the person has not switched "your turn" off;
--   * the person has had no nudge of any kind, from any connection, in the
--     last p_quiet_hours.
-- It never says who has or hasn't answered. Ids, a timezone and a first
-- name only; never answer content. Service role only.
create or replace function public.first_question_candidates(
  p_first_min_hours int default 20,
  p_first_max_hours int default 336,
  p_reminder_gap_hours int default 72,
  p_reminder_max_hours int default 504,
  p_quiet_hours int default 22,
  p_limit int default 100
)
returns table (
  kind text,
  instance_id uuid,
  connection_id uuid,
  recipient_id uuid,
  other_name text,
  timezone text
)
language sql
stable
security definer
set search_path = ''
as $$
  with quiet_pairs as (
    select i.id as instance_id,
           c.id as connection_id,
           me.user_id as recipient_id,
           them.display_name as other_name,
           c.timezone,
           greatest(me.joined_at, other.joined_at) as since,
           (select max(n.sent_at) from public.notification_log n
             where n.instance_id = i.id
               and n.user_id = me.user_id
               and n.kind in ('partner_joined', 'first_question')) as told_at
      from public.connections c
      join public.prompt_instances i
        on i.connection_id = c.id and i.kind = 'onboarding' and i.status = 'open'
      join public.connection_members me
        on me.connection_id = c.id and me.joined_at is not null
      join public.connection_members other
        on other.connection_id = c.id
       and other.user_id <> me.user_id
       and other.joined_at is not null
      join public.profiles mine on mine.id = me.user_id
      left join public.profiles them on them.id = other.user_id
     where c.status in ('onboarding', 'active')
       and greatest(me.joined_at, other.joined_at)
           >= now() - make_interval(hours => greatest(p_first_max_hours, p_reminder_max_hours))
       and not exists (
         select 1 from public.connection_members m
          where m.connection_id = c.id
            and m.joined_at is not null
            and m.user_id <> me.user_id
            and m.user_id <> other.user_id
       )
       and coalesce(mine.preferences -> 'notifications' -> 'your_turn', 'true'::jsonb)
           <> 'false'::jsonb
       and not exists (
         select 1
           from public.prompt_instances any_set
           join public.prompt_responses r on r.instance_id = any_set.id
          where any_set.connection_id = c.id
            and public.response_has_content(r.answers)
       )
       and not exists (
         select 1 from public.notification_log n
          where n.user_id = me.user_id
            and n.kind in ('your_turn', 'turn_reminder', 'partner_joined',
                           'daily_ready', 'first_question', 'first_question_reminder')
            and n.sent_at > now() - make_interval(hours => p_quiet_hours)
       )
  ),
  due as (
    select case when q.told_at is null
                then 'first_question' else 'first_question_reminder' end as kind,
           q.*
      from quiet_pairs q
     where (q.told_at is null
            and q.since <= now() - make_interval(hours => p_first_min_hours)
            and q.since >= now() - make_interval(hours => p_first_max_hours))
        or (q.told_at <= now() - make_interval(hours => p_reminder_gap_hours)
            and q.since >= now() - make_interval(hours => p_reminder_max_hours))
  )
  select d.kind, d.instance_id, d.connection_id, d.recipient_id, d.other_name, d.timezone
    from due d
   where not exists (
     select 1 from public.notification_log n
      where n.instance_id = d.instance_id
        and n.user_id = d.recipient_id
        and n.kind = 'first_question_reminder'
   )
   order by d.since, d.instance_id, d.recipient_id
   limit p_limit;
$$;

revoke all on function public.first_question_candidates(int, int, int, int, int, int) from public, anon, authenticated;
grant execute on function public.first_question_candidates(int, int, int, int, int, int) to service_role;
