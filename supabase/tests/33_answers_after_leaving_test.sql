-- 0052: a closed connection takes no new answers, replies, reactions or sets;
-- an answer with content must answer every question.
insert into auth.users (id, email) values
  ('f3000000-0000-0000-0000-000000000001', 'left@example.com'),
  ('f3000000-0000-0000-0000-000000000002', 'stayed@example.com');
insert into connections (id, type, status, created_by) values
  ('f3000000-0000-0000-0000-0000000000c1', 'romantic', 'active', 'f3000000-0000-0000-0000-000000000001');
insert into connection_members (connection_id, user_id, role, joined_at) values
  ('f3000000-0000-0000-0000-0000000000c1', 'f3000000-0000-0000-0000-000000000002', 'member', now());
insert into prompt_instances (id, connection_id, kind, questions, scheduled_for) values
  ('f3000000-0000-0000-0000-0000000000d1', 'f3000000-0000-0000-0000-0000000000c1', 'daily',
   '[{"id":"q1","text":"a"},{"id":"q2","text":"b"}]', '2026-12-01'),
  ('f3000000-0000-0000-0000-0000000000d2', 'f3000000-0000-0000-0000-0000000000c1', 'daily',
   '[{"id":"q1","text":"a"}]', '2026-12-02');
insert into prompt_responses (instance_id, user_id, answers) values
  ('f3000000-0000-0000-0000-0000000000d1', 'f3000000-0000-0000-0000-000000000001', '{"q1":"p","q2":"p"}'),
  ('f3000000-0000-0000-0000-0000000000d2', 'f3000000-0000-0000-0000-000000000001', '{"q1":"p"}');

create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin execute q; return false; exception when others then return true; end $$;

-- Try an answer, report whether it exposed the other person's, undo it.
create function pg_temp.exposes(a text) returns boolean language plpgsql as $$
declare n int; st text;
begin
  insert into prompt_responses (instance_id, user_id, answers) values
    ('f3000000-0000-0000-0000-0000000000d1', auth.uid(), a::jsonb);
  select count(*) into n from prompt_responses where user_id <> auth.uid();
  select status into st from prompt_instances where id = 'f3000000-0000-0000-0000-0000000000d1';
  raise exception '%', case when n > 0 or st <> 'open' then 'exposed' else 'sealed' end;
exception when others then return sqlerrm = 'exposed'; end $$;

-- 1. Live connection: an incomplete or empty answer unlocks nothing.
do $$
declare a text; n int; st text;
begin
  set local role authenticated;
  set local "test.user_id" = 'f3000000-0000-0000-0000-000000000002';
  foreach a in array array[
    '{}', '{"q1":"x"}', '{"other":"x"}', '{"q1":"x","q2":"  "}', E'{"q1":"x","q2":"\\n\\t"}',
    '{"q1":"x","q2":{"a":1}}', '{"q1":"x","q2":null}', '"x"', '["x"]']
  loop
    assert not pg_temp.exposes(a), format('EXPECTED sealed: %s', a);
  end loop;
  select count(*) into n from prompt_responses where user_id <> auth.uid();
  assert n = 0, 'EXPECTED the other answer to stay private';

  insert into prompt_responses (instance_id, user_id, answers) values
    ('f3000000-0000-0000-0000-0000000000d1', 'f3000000-0000-0000-0000-000000000002', '{"q1":"x","q2":"y"}');
  select status into st from prompt_instances where id = 'f3000000-0000-0000-0000-0000000000d1';
  assert st = 'revealed', 'EXPECTED a complete answer to reveal';
  insert into prompt_discussions (instance_id, user_id, body) values
    ('f3000000-0000-0000-0000-0000000000d1', auth.uid(), 'hello');
  raise notice 'PASS: only a complete answer reveals';
end $$;

-- 2. After one person leaves, nothing new, and what was private stays so.
do $$
declare n int; t record;
begin
  select id, kind, questions into t from prompt_templates where active and kind = 'challenge' limit 1;
  set local role authenticated;
  set local "test.user_id" = 'f3000000-0000-0000-0000-000000000001';
  update connections set status = 'archived' where id = 'f3000000-0000-0000-0000-0000000000c1';
  set local "test.user_id" = 'f3000000-0000-0000-0000-000000000002';
  assert pg_temp.refused($q$insert into prompt_responses (instance_id, user_id, answers) values
    ('f3000000-0000-0000-0000-0000000000d2', 'f3000000-0000-0000-0000-000000000002', '{"q1":"x"}')$q$),
    'EXPECTED no answers after leaving';
  assert pg_temp.refused($q$insert into prompt_discussions (instance_id, user_id, body) values
    ('f3000000-0000-0000-0000-0000000000d1', 'f3000000-0000-0000-0000-000000000002', 'x')$q$),
    'EXPECTED no replies after leaving';
  assert pg_temp.refused($q$insert into answer_reactions (instance_id, user_id, target_user_id, question_id, emoji) values
    ('f3000000-0000-0000-0000-0000000000d1', 'f3000000-0000-0000-0000-000000000002', 'f3000000-0000-0000-0000-000000000001', 'q1', '👀')$q$),
    'EXPECTED no reactions after leaving';
  assert pg_temp.refused(format('insert into prompt_instances (connection_id, template_id, kind, questions) values (%L,%L,%L,%L)',
    'f3000000-0000-0000-0000-0000000000c1', t.id, t.kind, t.questions)), 'EXPECTED no new sets after leaving';
  select count(*) into n from prompt_responses
   where instance_id = 'f3000000-0000-0000-0000-0000000000d2' and user_id <> auth.uid();
  assert n = 0, 'EXPECTED the unrevealed answer to stay private';
  select count(*) into n from prompt_responses where instance_id = 'f3000000-0000-0000-0000-0000000000d1';
  assert n = 2, 'EXPECTED what was already revealed to stay readable';
  raise notice 'PASS: a closed connection takes nothing new';
end $$;

delete from auth.users where id in ('f3000000-0000-0000-0000-000000000001', 'f3000000-0000-0000-0000-000000000002');
delete from connections where id = 'f3000000-0000-0000-0000-0000000000c1';
