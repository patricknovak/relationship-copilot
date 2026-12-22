-- Three additions for the one-question route to a first reveal. None of them
-- touches the reveal gate, a policy or anyone's answers.
--
--   1. invite_waiting: one email to an inviter whose person has not joined,
--      two to three days after the invite was made.
--   2. invite_inviter_answered_one(code): the invite page can say "they have
--      already answered" when that was a single question. Yes or no only,
--      like invite_inviter_has_answered (0033).
--   3. claim_funnel_step: answered_before_join and first_question_answered
--      also count a single daily question, not only the first set.
--
-- The app works without this file: the hourly job reports "unavailable" and
-- sends nothing, the invite page leaves the line out, and the two steps count
-- the first set only. Applying it is what switches the email on.

-- ---------------------------------------------------------------------------
-- 1. invite_waiting
-- ---------------------------------------------------------------------------

alter table public.notification_log
  drop constraint if exists notification_log_kind_check;
alter table public.notification_log
  add constraint notification_log_kind_check
  check (kind in (
    'your_turn', 'revealed', 'daily_ready', 'partner_joined',
    'discussion_reply', 'turn_reminder',
    'first_question', 'first_question_reminder',
    'invite_waiting'
  ));

-- One row per connection where:
--   * it is still pending, and its creator is the only person who has joined;
--   * the invite link still works;
--   * the current link was made p_min_hours to p_max_hours ago. The age is
--     that of the link, not only of the connection, so nobody hears "they
--     haven't joined" an hour after making a new one. The upper bound is what
--     keeps the first run small: older invites are never mailed. 84 hours is
--     48 plus a 22-hour quiet hold plus a night;
--   * this email has never gone out for the connection, whichever set it was
--     logged against;
--   * the inviter has not switched "your turn" off;
--   * the inviter has had no notification of any kind, from any connection,
--     in the last p_quiet_hours.
-- instance_id is the connection's first set, which notification_log is keyed
-- on. It is null when the inviter has not opened anything yet; the job then
-- creates the set, exactly as opening it would.
-- Ids and a timezone only. Service role only.
create or replace function public.invite_waiting_candidates(
  p_min_hours int default 48,
  p_max_hours int default 84,
  p_quiet_hours int default 22,
  p_limit int default 50
)
returns table (
  instance_id uuid,
  connection_id uuid,
  recipient_id uuid,
  timezone text
)
language sql
stable
security definer
set search_path = ''
as $$
  with pending as (
    select c.id, c.created_by, c.timezone,
           -- A link always gets 14 days (connections_set_invite_expiry, 0014).
           greatest(c.created_at, c.invite_expires_at - interval '14 days') as invited_at
      from public.connections c
     where c.status = 'pending'
       and c.invite_code is not null
       and c.invite_expires_at > now()
  )
  select i.id, p.id, p.created_by, p.timezone
    from pending p
    join public.connection_members me
      on me.connection_id = p.id and me.user_id = p.created_by and me.joined_at is not null
    join public.profiles mine on mine.id = p.created_by
    left join public.prompt_instances i
      on i.connection_id = p.id and i.kind = 'onboarding'
   where p.invited_at <= now() - make_interval(hours => p_min_hours)
     and p.invited_at >= now() - make_interval(hours => p_max_hours)
     and not exists (
       select 1 from public.connection_members other
        where other.connection_id = p.id
          and other.user_id <> p.created_by
          and other.joined_at is not null
     )
     and coalesce(mine.preferences -> 'notifications' -> 'your_turn', 'true'::jsonb)
         <> 'false'::jsonb
     and not exists (
       select 1
         from public.notification_log n
         join public.prompt_instances logged on logged.id = n.instance_id
        where logged.connection_id = p.id
          and n.kind = 'invite_waiting'
     )
     and not exists (
       select 1 from public.notification_log n
        where n.user_id = p.created_by
          and n.sent_at > now() - make_interval(hours => p_quiet_hours)
     )
   order by p.invited_at, p.id
   limit p_limit;
$$;

revoke all on function public.invite_waiting_candidates(int, int, int, int) from public, anon, authenticated;
grant execute on function public.invite_waiting_candidates(int, int, int, int) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Invite page: has the inviter already answered a single question?
--    The same rules as invite_inviter_has_answered: the live code is the
--    authorization, boolean only, service role only. Separate from it because
--    the page says "it starts with one question" for this one and not for the
--    whole first set. Open questions only: that is what the joiner lands on.
-- ---------------------------------------------------------------------------

create or replace function public.invite_inviter_answered_one(p_code text)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
      from public.connections c
      join public.prompt_instances i
        on i.connection_id = c.id and i.kind = 'daily' and i.status = 'open'
      join public.prompt_responses r
        on r.instance_id = i.id and r.user_id = c.created_by
     where c.invite_code = upper(trim(p_code))
       and c.invite_expires_at is not null
       and c.invite_expires_at > now()
       and c.status not in ('archived', 'blocked')
       and public.response_has_content(r.answers)
  );
$$;

revoke all on function public.invite_inviter_answered_one(text) from public, anon, authenticated;
grant execute on function public.invite_inviter_answered_one(text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Funnel steps: the first answer may be a single daily question. Same body
--    as 0041 except for the two "kind in" lines.
-- ---------------------------------------------------------------------------

create or replace function public.claim_funnel_step(
  p_connection_id uuid,
  p_step text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_step text;
  joined_count int;
begin
  if auth.uid() is null then
    return false;
  end if;

  if p_step is null
     or p_step not in (
       'invite_sent',
       'partner_joined',
       'answered_before_join',
       'first_question_answered'
     ) then
    return false;
  end if;

  if not exists (
    select 1
    from public.connection_members m
    where m.connection_id = p_connection_id
      and m.user_id = auth.uid()
      and m.joined_at is not null
  ) then
    return false;
  end if;

  select count(*)::int into joined_count
    from public.connection_members m
   where m.connection_id = p_connection_id
     and m.joined_at is not null;

  if p_step = 'partner_joined' and joined_count < 2 then
    return false;
  end if;

  -- Only while the caller is still alone, and only after they have answered.
  if p_step = 'answered_before_join' then
    if joined_count <> 1 then
      return false;
    end if;
    if not exists (
      select 1
        from public.prompt_instances i
        join public.prompt_responses r
          on r.instance_id = i.id and r.user_id = auth.uid()
       where i.connection_id = p_connection_id
         and i.kind in ('onboarding', 'daily')
         and public.response_has_content(r.answers)
    ) then
      return false;
    end if;
  end if;

  -- First answer on this connection (partner present or not).
  if p_step = 'first_question_answered' then
    if not exists (
      select 1
        from public.prompt_instances i
        join public.prompt_responses r
          on r.instance_id = i.id and r.user_id = auth.uid()
       where i.connection_id = p_connection_id
         and i.kind in ('onboarding', 'daily')
         and public.response_has_content(r.answers)
    ) then
      return false;
    end if;
  end if;

  insert into public.connection_funnel_steps (connection_id, step)
  values (p_connection_id, p_step)
  on conflict (connection_id, step) do nothing
  returning step into inserted_step;

  return inserted_step is not null;
end;
$$;

comment on function public.claim_funnel_step(uuid, text) is
  'Returns true iff this call claimed the once-only funnel step marker for a '
  'connection the caller belongs to. partner_joined requires two joined '
  'members; answered_before_join requires the caller alone with an answer to '
  'the first set or a daily question; first_question_answered requires the '
  'caller has such an answer. Steps: invite_sent, partner_joined, '
  'answered_before_join, first_question_answered.';

-- A pair that has been answering daily questions for a while must not be
-- counted as a first answer the next time either of them answers. Mark the
-- step as already taken, dated at the real first answer (same approach as the
-- backfill in 0018). No event is sent for these.
insert into public.connection_funnel_steps (connection_id, step, claimed_at)
select i.connection_id, 'first_question_answered', min(r.submitted_at)
  from public.prompt_instances i
  join public.prompt_responses r on r.instance_id = i.id
 where i.kind in ('onboarding', 'daily')
   and public.response_has_content(r.answers)
 group by i.connection_id
on conflict (connection_id, step) do nothing;
