-- 0052: closed connections stay closed to new writes, and an answer counts
-- only when it answers the questions that were asked.
--
--   1. Answers, replies, reactions and new question sets need a live
--      connection (not archived or blocked). Leaving promises that nothing
--      new happens there and that each person keeps what they wrote.
--   2. An answer written by a client that has any content must hold
--      non-blank text for every question in its set. The app has always
--      required this; the database now does too. (A wholly blank row still
--      stores and still counts for nothing.)
--
-- Additive: two functions, one trigger, policies altered in place. No table,
-- column or data change. Service-role writes are unaffected. Re-runnable.

create or replace function public.connection_accepts_writes(p_conn uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.connection_members m
      join public.connections c on c.id = m.connection_id
     where m.connection_id = p_conn
       and m.user_id = auth.uid()
       and m.joined_at is not null
       and c.status not in ('archived', 'blocked')
  );
$$;
revoke all on function public.connection_accepts_writes(uuid) from public, anon;
grant execute on function public.connection_accepts_writes(uuid) to authenticated, service_role;

-- 1. Live connections only.
alter policy responses_insert on public.prompt_responses
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.prompt_instances i
       where i.id = prompt_responses.instance_id
         and i.status = 'open'
         and public.connection_accepts_writes(i.connection_id)
    )
  );

alter policy responses_update on public.prompt_responses
  using (
    user_id = (select auth.uid())
    and (select i.status from public.prompt_instances i
          where i.id = prompt_responses.instance_id) = 'open'
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.prompt_instances i
       where i.id = prompt_responses.instance_id
         and i.status = 'open'
         and public.connection_accepts_writes(i.connection_id)
    )
  );

alter policy discussions_insert on public.prompt_discussions
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.prompt_instances i
       where i.id = prompt_discussions.instance_id
         and i.status = 'revealed'
         and public.connection_accepts_writes(i.connection_id)
    )
  );

alter policy answer_reactions_insert on public.answer_reactions
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.prompt_instances i
       where i.id = answer_reactions.instance_id
         and i.status = 'revealed'
         and public.connection_accepts_writes(i.connection_id)
    )
    and exists (
      select 1 from public.prompt_responses r
       where r.instance_id = answer_reactions.instance_id
         and r.user_id = answer_reactions.target_user_id
    )
  );

alter policy answer_reactions_update on public.answer_reactions
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.prompt_instances i
       where i.id = answer_reactions.instance_id
         and i.status = 'revealed'
         and public.connection_accepts_writes(i.connection_id)
    )
    and exists (
      select 1 from public.prompt_responses r
       where r.instance_id = answer_reactions.instance_id
         and r.user_id = answer_reactions.target_user_id
    )
  );

-- 2. Every question answered. Client writes only (auth.uid() is set); the
--    service role and SQL maintenance are not affected.
create or replace function public.prompt_responses_require_answers()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_questions jsonb;
begin
  if auth.uid() is null then return new; end if;

  -- A wholly blank answer may be stored, as before: it neither unlocks nor
  -- reveals anything (response_has_content, 0010).
  if jsonb_typeof(new.answers) = 'object' and not exists (
    select 1 from jsonb_each_text(new.answers) where btrim(value) <> ''
  ) then
    return new;
  end if;

  -- Read under the caller's own RLS: a non-member finds nothing.
  select i.questions into v_questions
    from public.prompt_instances i where i.id = new.instance_id;

  if v_questions is null
     or jsonb_typeof(v_questions) <> 'array'
     or jsonb_array_length(v_questions) = 0
     or jsonb_typeof(new.answers) is distinct from 'object'
     or exists (
       select 1
         from jsonb_array_elements(v_questions) q
        where jsonb_typeof(new.answers -> (q ->> 'id')) is distinct from 'string'
           or (new.answers ->> (q ->> 'id')) !~ '[^[:space:]]'
     )
  then
    raise exception 'prompt_responses: every question needs an answer'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.prompt_responses_require_answers() from public, anon, authenticated;

drop trigger if exists trg_prompt_responses_require_answers on public.prompt_responses;
create trigger trg_prompt_responses_require_answers
  before insert or update on public.prompt_responses
  for each row execute function public.prompt_responses_require_answers();

-- 3. New question sets need a live connection too.
alter policy instances_insert on public.prompt_instances
  with check (public.connection_accepts_writes(connection_id));
