-- Migration 0051: one email to an inviter whose person hasn't joined; the
-- invite page's one-question lookup; funnel steps count a single question.

insert into auth.users (id, email) values
  ('d3200000-0000-0000-0000-000000000001', 'waiting-a@example.com'),
  ('d3200000-0000-0000-0000-000000000002', 'waiting-b@example.com'),
  ('d3200000-0000-0000-0000-000000000003', 'waiting-c@example.com');

-- The connection's age and its link's age, as production has them: the
-- expiry trigger gives every link 14 days.
create function pg_temp.invited(p_conn uuid, p_ago interval) returns void
language sql as $$
  update public.connections
     set created_at = now() - p_ago,
         invite_expires_at = now() - p_ago + interval '14 days'
   where id = p_conn;
$$;

insert into connections (id, type, status, created_by, invite_code, timezone) values
  ('d3200000-aaaa-aaaa-aaaa-000000000001', 'friend', 'pending',
   'd3200000-0000-0000-0000-000000000001', 'WAITING00032', 'America/New_York'),
  ('d3200000-aaaa-aaaa-aaaa-000000000002', 'sibling', 'pending',
   'd3200000-0000-0000-0000-000000000001', 'WAITING00033', 'America/New_York');

create temp view waiting as
  select * from public.invite_waiting_candidates()
   where connection_id::text like 'd3200000%';

do $$
declare
  n int;
  rec record;
  c1 constant uuid := 'd3200000-aaaa-aaaa-aaaa-000000000001';
  c2 constant uuid := 'd3200000-aaaa-aaaa-aaaa-000000000002';
  set1 constant uuid := 'd3200000-1111-0000-0000-000000000001';
  set2 constant uuid := 'd3200000-1111-0000-0000-000000000002';
  daily1 constant uuid := 'd3200000-1111-0000-0000-000000000003';
  a constant uuid := 'd3200000-0000-0000-0000-000000000001';
  b constant uuid := 'd3200000-0000-0000-0000-000000000002';
begin
  assert (select invite_expires_at between now() + interval '13 days 23 hours'
                                       and now() + interval '14 days 1 hour'
            from connections where id = c1),
    'the candidate rule reads a link''s age from its 14-day life; that life changed';

  -- Just made: nothing.
  select count(*) into n from waiting;
  assert n = 0, format('EXPECTED nothing for a new invite, got %s', n);
  perform pg_temp.invited(c1, interval '47 hours');
  perform pg_temp.invited(c2, interval '1 hour');
  select count(*) into n from waiting;
  assert n = 0, format('EXPECTED nothing before two days, got %s', n);

  -- Two days on: the inviter, once, even with nothing opened yet.
  perform pg_temp.invited(c1, interval '50 hours');
  select count(*) into n from waiting;
  assert n = 1, format('EXPECTED one candidate, got %s', n);
  select * into rec from waiting;
  assert rec.connection_id = c1 and rec.recipient_id = a, 'EXPECTED the inviter of c1';
  assert rec.timezone = 'America/New_York', 'EXPECTED the connection time zone';
  assert rec.instance_id is null, 'EXPECTED no set yet';
  insert into prompt_instances (id, connection_id, kind, status, scheduled_for, questions) values
    (set1, c1, 'onboarding', 'open', '1970-01-01', '[{"id":"q1","text":"?"}]'),
    (set2, c2, 'onboarding', 'open', '1970-01-01', '[{"id":"q1","text":"?"}]'),
    (daily1, c1, 'daily', 'open', current_date, '[{"id":"q1","text":"?"}]');
  select count(*) into n from waiting where instance_id = set1;
  assert n = 1, 'EXPECTED one row, on the first set, once it exists';

  -- No backlog on the first run: anything past the window gets nothing,
  -- link still valid or not.
  perform pg_temp.invited(c1, interval '85 hours');
  select count(*) into n from waiting;
  assert n = 0, format('EXPECTED nothing past the window, got %s', n);
  perform pg_temp.invited(c1, interval '10 days');
  select count(*) into n from waiting;
  assert n = 0, format('EXPECTED nothing for a ten-day-old invite, got %s', n);
  perform pg_temp.invited(c1, interval '60 days');
  select count(*) into n from waiting;
  assert n = 0, format('EXPECTED nothing for an expired invite, got %s', n);

  -- Expired or withdrawn inside the window: nothing.
  perform pg_temp.invited(c1, interval '50 hours');
  update connections set invite_expires_at = now() - interval '1 minute' where id = c1;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED nothing once the link has expired';
  update connections set invite_code = null where id = c1;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED nothing without a link';
  update connections set invite_code = 'WAITING00032' where id = c1;

  -- A connection two days old whose link was made just now waits again.
  update connections set created_at = now() - interval '50 hours',
                         invite_expires_at = now() + interval '14 days' - interval '1 hour'
   where id = c1;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED nothing right after a new link';
  perform pg_temp.invited(c1, interval '50 hours');
  select count(*) into n from waiting;
  assert n = 1, 'the fixture should be due again';

  -- Preference off: never. Another preference off: no effect.
  update profiles set preferences = '{"notifications":{"your_turn":false}}' where id = a;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED none when "your turn" is off';
  update profiles set preferences = '{"notifications":{"daily_ready":false}}' where id = a;
  select count(*) into n from waiting;
  assert n = 1, 'EXPECTED an unrelated preference to change nothing';
  update profiles set preferences = '{}' where id = a;

  -- Emailed about anything, from any connection, in the last 22 hours: wait.
  insert into notification_log (instance_id, user_id, kind, sent_at)
    values (set2, a, 'revealed', now() - interval '21 hours');
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED someone emailed today to wait';
  update notification_log set sent_at = now() - interval '23 hours' where instance_id = set2;
  select count(*) into n from waiting;
  assert n = 1, 'EXPECTED them back after 22 hours';
  delete from notification_log where instance_id = set2;

  -- Sent once: never again for this connection, even with a new link later,
  -- and whichever set it was logged against.
  insert into notification_log (instance_id, user_id, kind, sent_at)
    values (set1, a, 'invite_waiting', now() - interval '30 hours');
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED no second email';
  update notification_log set instance_id = daily1 where instance_id = set1;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED no second email when logged on another set';
  -- The inviter's other connection has its own, once this one is a day old.
  perform pg_temp.invited(c2, interval '50 hours');
  select count(*) into n from waiting where connection_id = c2;
  assert n = 1, 'EXPECTED once per connection, not once per person';
  update notification_log set sent_at = now() where instance_id = daily1;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED two invites never to mail on the same day';
  delete from notification_log where instance_id = daily1;
  perform pg_temp.invited(c2, interval '1 hour');

  -- Archived or blocked: never.
  perform set_config('app.bypass_connection_guards', '1', true);
  update connections set status = 'archived' where id = c1;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED nothing for an archived connection';
  update connections set status = 'blocked' where id = c1;
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED nothing for a blocked connection';
  update connections set status = 'pending' where id = c1;

  -- They joined: never, even if the status had not caught up.
  insert into connection_members (connection_id, user_id, role, joined_at)
    values (c1, b, 'member', now());
  select count(*) into n from waiting;
  assert n = 0, 'EXPECTED nothing once they have joined';
  delete from connection_members where connection_id = c1 and user_id = b;

  -- The inviter's own answers make no difference, and nothing about them
  -- comes out.
  insert into prompt_responses (instance_id, user_id, answers) values (daily1, a, '{"q1":"x"}');
  select count(*) into n from waiting;
  assert n = 1, 'EXPECTED an early answer to change nothing';
  delete from prompt_responses where instance_id = daily1;

  begin
    set local role authenticated;
    perform public.invite_waiting_candidates();
    assert false, 'authenticated must not execute invite_waiting_candidates';
  exception when insufficient_privilege then null;
  end;
  reset role;
  begin
    set local role anon;
    perform public.invite_waiting_candidates();
    assert false, 'anon must not execute invite_waiting_candidates';
  exception when insufficient_privilege then null;
  end;
  reset role;

  raise notice 'PASS: invite-waiting candidates (once per connection, two to three days, no backlog)';
end $$;

drop view waiting;

-- The invite page's lookup, and the funnel steps, for one question answered
-- alone.
do $$
declare
  flag boolean;
  c1 constant uuid := 'd3200000-aaaa-aaaa-aaaa-000000000001';
  daily1 constant uuid := 'd3200000-1111-0000-0000-000000000003';
begin
  select public.invite_inviter_answered_one('WAITING00032') into flag;
  assert flag is false, 'EXPECTED false before any answer';

  set local role authenticated;
  set local "test.user_id" = 'd3200000-0000-0000-0000-000000000001';
  select public.claim_funnel_step(c1, 'answered_before_join') into flag;
  assert flag is false, 'EXPECTED no claim before any answer';
  -- A blank save is not an answer.
  insert into prompt_responses (instance_id, user_id, answers)
    values (daily1, 'd3200000-0000-0000-0000-000000000001', '{"q1":"  "}');
  select public.claim_funnel_step(c1, 'first_question_answered') into flag;
  assert flag is false, 'EXPECTED no claim for a blank save';
  update prompt_responses set answers = '{"q1":"the lake"}' where instance_id = daily1;
  reset role;

  set local role service_role;
  select public.invite_inviter_answered_one(' waiting00032 ') into flag;
  assert flag is true, 'EXPECTED true for the live code, any case';
  select public.invite_inviter_has_answered('WAITING00032') into flag;
  assert flag is false, 'EXPECTED the first-set lookup to stay about the first set';
  select public.invite_inviter_answered_one('NOPE00000000') into flag;
  assert flag is false, 'EXPECTED false for an unknown code';
  reset role;

  set local role authenticated;
  select public.claim_funnel_step(c1, 'first_question_answered') into flag;
  assert flag is true, 'EXPECTED one question to count as the first answer';
  select public.claim_funnel_step(c1, 'first_question_answered') into flag;
  assert flag is false, 'EXPECTED it once only';
  select public.claim_funnel_step(c1, 'answered_before_join') into flag;
  assert flag is true, 'EXPECTED one question to count as answering before the join';
  select public.claim_funnel_step(c1, 'answered_before_join') into flag;
  assert flag is false, 'EXPECTED it once only';
  begin
    perform public.invite_inviter_answered_one('WAITING00032');
    assert false, 'authenticated must not execute invite_inviter_answered_one';
  exception when insufficient_privilege then null;
  end;
  reset role;
  begin
    set local role anon;
    perform public.invite_inviter_answered_one('WAITING00032');
    assert false, 'anon must not execute invite_inviter_answered_one';
  exception when insufficient_privilege then null;
  end;
  reset role;

  -- Used, expired and archived codes answer nothing.
  perform set_config('app.bypass_connection_guards', '1', true);
  update connections set status = 'archived' where id = c1;
  select public.invite_inviter_answered_one('WAITING00032') into flag;
  assert flag is false, 'EXPECTED false for an archived connection';
  update connections set status = 'pending', invite_expires_at = now() - interval '1 minute' where id = c1;
  select public.invite_inviter_answered_one('WAITING00032') into flag;
  assert flag is false, 'EXPECTED false for an expired link';
  update connections set invite_expires_at = now() + interval '10 days' where id = c1;

  raise notice 'PASS: one-question lookup is yes/no, live codes only; both funnel steps count it once';
end $$;

-- The gate: that early answer stays sealed when they join, and reveals on
-- the second answer only.
set role authenticated;
set "test.user_id" = 'd3200000-0000-0000-0000-000000000002';
select public.accept_invite('WAITING00032');
do $$
declare n int;
begin
  select count(*) into n from prompt_responses where instance_id = 'd3200000-1111-0000-0000-000000000003';
  assert n = 0, format('REVEAL LEAK: the joiner saw %s response(s) before answering', n);
  assert (select status from prompt_instances where id = 'd3200000-1111-0000-0000-000000000003') = 'open',
    'JOIN REVEALED a single early answer';
  insert into prompt_responses (instance_id, user_id, answers)
    values ('d3200000-1111-0000-0000-000000000003', 'd3200000-0000-0000-0000-000000000002', '{"q1":"the pier"}');
  assert (select status from prompt_instances where id = 'd3200000-1111-0000-0000-000000000003') = 'revealed',
    'EXPECTED the second answer to reveal';
  select count(*) into n from prompt_responses where instance_id = 'd3200000-1111-0000-0000-000000000003';
  assert n = 2, 'EXPECTED both answers after the reveal';
  assert public.claim_funnel_step('d3200000-aaaa-aaaa-aaaa-000000000001', 'answered_before_join') is false,
    'EXPECTED no answered_before_join claim after the join';
  raise notice 'PASS: a single early answer stays sealed until both have answered';
end $$;
reset role;
reset "test.user_id";

-- The migration's own backfill (and that it can be applied twice): a pair
-- that answered before it was applied is marked as counted, at the date of
-- the real first answer, so their next answer is not reported as a first.
delete from connection_funnel_steps
 where connection_id = 'd3200000-aaaa-aaaa-aaaa-000000000001';
update prompt_responses set submitted_at = '2026-01-02 03:04:05+00'
 where instance_id = 'd3200000-1111-0000-0000-000000000003'
   and user_id = 'd3200000-0000-0000-0000-000000000001';
\ir ../migrations/0051_invite_waiting.sql
do $$
begin
  assert (select claimed_at from connection_funnel_steps
           where connection_id = 'd3200000-aaaa-aaaa-aaaa-000000000001'
             and step = 'first_question_answered') = '2026-01-02 03:04:05+00',
    'EXPECTED the backfill to date the step at the first answer';
  assert not exists (select 1 from connection_funnel_steps
                      where connection_id = 'd3200000-aaaa-aaaa-aaaa-000000000002'),
    'EXPECTED no marker for a connection nobody has answered in';
  raise notice 'PASS: the backfill marks existing first answers once, and re-applying is safe';
end $$;
