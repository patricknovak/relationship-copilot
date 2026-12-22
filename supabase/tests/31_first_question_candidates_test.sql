-- Migration 0050: first_question_candidates finds new pairs in which nobody
-- has answered, tells each person at most twice, and stops the moment either
-- of them answers. Scoped to this file's connections throughout.

insert into auth.users (id, email) values
  ('d2050000-0000-0000-0000-000000000001', 'first-a@example.com'),
  ('d2050000-0000-0000-0000-000000000002', 'first-b@example.com'),
  ('d2050000-0000-0000-0000-000000000003', 'first-c@example.com');
update profiles set display_name = 'Ann' where id = 'd2050000-0000-0000-0000-000000000001';
update profiles set display_name = 'Ben' where id = 'd2050000-0000-0000-0000-000000000002';

-- c1: A invited B; complete two days ago.
insert into connections (id, type, status, created_by, timezone) values
  ('d2050000-aaaa-aaaa-aaaa-000000000001', 'friend', 'onboarding', 'd2050000-0000-0000-0000-000000000001', 'America/New_York');
update connection_members set joined_at = now() - interval '20 days'
 where connection_id = 'd2050000-aaaa-aaaa-aaaa-000000000001';
insert into connection_members (connection_id, user_id, role, joined_at) values
  ('d2050000-aaaa-aaaa-aaaa-000000000001', 'd2050000-0000-0000-0000-000000000002', 'member', now() - interval '2 days');
insert into prompt_instances (id, connection_id, kind, status, questions) values
  ('d2050000-1111-0000-0000-000000000001', 'd2050000-aaaa-aaaa-aaaa-000000000001', 'onboarding', 'open', '[{"id":"q1","text":"?"}]');
insert into prompt_instances (id, connection_id, kind, status, scheduled_for, questions) values
  ('d2050000-1111-0000-0000-000000000002', 'd2050000-aaaa-aaaa-aaaa-000000000001', 'daily', 'open', current_date, '[{"id":"q1","text":"?"}]');

create temp view first_q as
  select * from public.first_question_candidates()
   where connection_id::text like 'd2050000%';

do $$
declare
  n int;
  rec record;
  conn constant uuid := 'd2050000-aaaa-aaaa-aaaa-000000000001';
  first_set constant uuid := 'd2050000-1111-0000-0000-000000000001';
  daily constant uuid := 'd2050000-1111-0000-0000-000000000002';
  a constant uuid := 'd2050000-0000-0000-0000-000000000001';
  b constant uuid := 'd2050000-0000-0000-0000-000000000002';
begin
  -- Nobody has been told anything: both get the first email, on the
  -- first-questions instance, each named after the other.
  select count(*) into n from first_q where kind = 'first_question' and instance_id = first_set;
  assert n = 2, format('EXPECTED both people, got %s', n);
  select * into rec from first_q where recipient_id = a;
  assert rec.other_name = 'Ben', 'A''s email names B';
  assert rec.timezone = 'America/New_York', 'expected the connection time zone';
  select * into rec from first_q where recipient_id = b;
  assert rec.other_name = 'Ann', 'B''s email names A';

  -- Measured from the later join, not from when the connection was made.
  update connection_members set joined_at = now() - interval '3 hours' where connection_id = conn and user_id = b;
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED nobody in the first hours, got %s', n);
  -- A pair that went quiet before the window is left alone.
  update connection_members set joined_at = now() - interval '15 days' where connection_id = conn and user_id = b;
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED nobody after two weeks, got %s', n);
  update connection_members set joined_at = now() - interval '2 days' where connection_id = conn and user_id = b;

  -- "They joined" already told A the questions are ready: only B is due.
  insert into notification_log (instance_id, user_id, kind, sent_at)
    values (first_set, a, 'partner_joined', now() - interval '2 days');
  select count(*) into n from first_q;
  assert n = 1, format('EXPECTED only the person not told yet, got %s', n);
  select * into rec from first_q;
  assert rec.recipient_id = b and rec.kind = 'first_question', 'B gets the first email';

  -- Switched off: never a candidate.
  update profiles set preferences = '{"notifications":{"your_turn":false}}' where id = b;
  select count(*) into n from first_q;
  assert n = 0, 'EXPECTED none when "your turn" is off';
  update profiles set preferences = '{}' where id = b;

  -- Once told, not again until the reminder is due.
  insert into notification_log (instance_id, user_id, kind, sent_at)
    values (first_set, b, 'first_question', now() - interval '30 hours');
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED a gap before the reminder, got %s', n);

  -- Three days on, one reminder each, whichever email told them first.
  update connection_members set joined_at = now() - interval '5 days' where connection_id = conn and user_id = b;
  update notification_log set sent_at = now() - interval '4 days' where instance_id = first_set;
  select count(*) into n from first_q where kind = 'first_question_reminder';
  assert n = 2, format('EXPECTED one reminder each, got %s', n);

  -- Someone nudged about anything in the last 22 hours waits.
  insert into notification_log (instance_id, user_id, kind, sent_at)
    values (daily, a, 'daily_ready', now() - interval '5 hours');
  select count(*) into n from first_q where recipient_id = a;
  assert n = 0, 'EXPECTED a person nudged today to wait';
  delete from notification_log where instance_id = daily;

  -- After the reminder: silence, for good.
  insert into notification_log (instance_id, user_id, kind, sent_at)
    values (first_set, a, 'first_question_reminder', now() - interval '2 days'),
           (first_set, b, 'first_question_reminder', now() - interval '2 days');
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED nothing after the reminder, got %s', n);
  delete from notification_log where instance_id = first_set and kind = 'first_question_reminder';
  -- And the reminder is not sent to a pair past its own window.
  update connection_members set joined_at = now() - interval '22 days' where connection_id = conn;
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED no reminder after three weeks, got %s', n);
  update connection_members set joined_at = now() - interval '5 days' where connection_id = conn;

  -- A blank save is not an answer...
  insert into prompt_responses (instance_id, user_id, answers) values (daily, a, '{"q1":"  "}');
  select count(*) into n from first_q;
  assert n = 2, format('EXPECTED a blank save to change nothing, got %s', n);
  -- ...one real answer to anything, by either person, ends it for both.
  update prompt_responses set answers = '{"q1":"x"}' where instance_id = daily and user_id = a;
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED nobody once someone answered, got %s', n);
  delete from prompt_responses where instance_id = daily;

  -- An archived connection is never notified.
  perform set_config('app.bypass_connection_guards', '1', true);
  update connections set status = 'archived' where id = conn;
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED nothing for an archived connection, got %s', n);
  update connections set status = 'onboarding' where id = conn;

  -- Someone still waiting for their person to join gets nothing.
  update connection_members set joined_at = null where connection_id = conn and user_id = b;
  select count(*) into n from first_q;
  assert n = 0, format('EXPECTED nothing before both have joined, got %s', n);

  -- Kinds the table doesn't know are still refused.
  begin
    insert into notification_log (instance_id, user_id, kind) values (first_set, a, 'nonsense');
    assert false, 'an unknown kind must be refused';
  exception when check_violation then null;
  end;

  -- Browsers can't call the selector.
  begin
    set local role authenticated;
    perform public.first_question_candidates();
    assert false, 'authenticated must not execute first_question_candidates';
  exception when insufficient_privilege then null;
  end;
  reset role;

  raise notice 'PASS: first-question candidates (both told once, one reminder, stops on any answer)';
end $$;

drop view first_q;
