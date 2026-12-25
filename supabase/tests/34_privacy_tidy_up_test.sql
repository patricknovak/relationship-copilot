-- 0053: review labels are server-only, and the shared list of a closed
-- connection takes no more changes.
insert into auth.users (id, email) values
  ('f4000000-0000-0000-0000-000000000001', 'left34@example.com'),
  ('f4000000-0000-0000-0000-000000000002', 'stayed34@example.com');
insert into connections (id, type, status, created_by) values
  ('f4000000-0000-0000-0000-0000000000c1', 'romantic', 'active', 'f4000000-0000-0000-0000-000000000001');
insert into connection_members (connection_id, user_id, role, joined_at) values
  ('f4000000-0000-0000-0000-0000000000c1', 'f4000000-0000-0000-0000-000000000002', 'member', now());
insert into safety_events (user_id, category, surfaced_resources) values
  ('f4000000-0000-0000-0000-000000000001', 'own', '{"source":"answer"}'),
  ('f4000000-0000-0000-0000-000000000001', 'own', '{"source":"discussion"}'),
  ('f4000000-0000-0000-0000-000000000001', 'own', '{"source":"blueprint_intake"}'),
  ('f4000000-0000-0000-0000-000000000001', 'shared', '{"source":"shared_answers"}'),
  ('f4000000-0000-0000-0000-000000000001', 'shared', '{"categories":["x"]}'),
  ('f4000000-0000-0000-0000-000000000001', 'shared', null);
-- Two reflections as they were stored before 2026-12-22, and one as now.
insert into relationship_insights (id, connection_id, kind, summary, payload, safety_flags) values
  ('f4000000-0000-0000-0000-0000000000a1', 'f4000000-0000-0000-0000-0000000000c1', 'blueprint', 'Support resources',
   '{"safety":true,"categories":["x"]}', '{"severity":"high","categories":["x"]}'),
  ('f4000000-0000-0000-0000-0000000000a2', 'f4000000-0000-0000-0000-0000000000c1', 'weekly_digest', 'r',
   '{"reflection":"r","categories":"theirs"}', '{"severity":"elevated","categories":["y"]}'),
  ('f4000000-0000-0000-0000-0000000000a3', 'f4000000-0000-0000-0000-0000000000c1', 'blueprint', 'r',
   '{"reflection":"r"}', '{"severity":"none"}');

-- Run it again over those rows, twice: it is re-runnable.
\i :migration
\i :migration

do $$
declare n int; r record;
begin
  -- The review detail is kept, for the server.
  assert (select categories from insight_review_labels where insight_id = 'f4000000-0000-0000-0000-0000000000a1') = '["x"]',
    'EXPECTED the withheld row''s labels to be kept';
  assert (select categories from insight_review_labels where insight_id = 'f4000000-0000-0000-0000-0000000000a2') = '["y"]',
    'EXPECTED the other row''s labels to be kept';

  set local role authenticated;
  set local "test.user_id" = 'f4000000-0000-0000-0000-000000000001';
  select count(*), count(*) filter (where category = 'own') as own into r from safety_events;
  assert r.count = 3 and r.own = 3, format('EXPECTED only records of my own writing, got %s', r);
  select count(*) into n from relationship_insights;
  assert n = 3, 'EXPECTED every reflection to stay readable';
  assert not exists (select 1 from relationship_insights where safety_flags ? 'categories' or (payload ? 'safety' and payload ? 'categories')),
    'EXPECTED no labels on shared rows';
  assert (select payload from relationship_insights where id = 'f4000000-0000-0000-0000-0000000000a1') = '{"safety":true}',
    'EXPECTED the withheld row to say only that support is shown';
  assert (select payload ->> 'categories' from relationship_insights where id = 'f4000000-0000-0000-0000-0000000000a2') = 'theirs',
    'EXPECTED a reflection''s own words to be left alone';
  assert (select safety_flags ->> 'severity' from relationship_insights where id = 'f4000000-0000-0000-0000-0000000000a2') = 'elevated',
    'EXPECTED the gentle pointer to keep working';
  begin
    perform 1 from insight_review_labels;
    raise exception 'EXPECTED review labels to be server-only';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS: review labels are server-only';
end $$;

do $$
declare n int; gid uuid; refused boolean := false;
begin
  set local role authenticated;
  set local "test.user_id" = 'f4000000-0000-0000-0000-000000000001';
  insert into connection_goals (connection_id, created_by, body)
    values ('f4000000-0000-0000-0000-0000000000c1', auth.uid(), 'Sunday walk') returning id into gid;
  update connection_goals set done_at = now() where id = gid;
  get diagnostics n = row_count;
  assert n = 1, 'EXPECTED a live list to take changes';

  update connections set status = 'archived' where id = 'f4000000-0000-0000-0000-0000000000c1';
  for i in 1..2 loop
    perform set_config('test.user_id', 'f4000000-0000-0000-0000-00000000000' || i, true);
    update connection_goals set body = 'changed' where id = gid;
    get diagnostics n = row_count;
    assert n = 0, 'EXPECTED no edits after leaving';
    delete from connection_goals where id = gid;
    get diagnostics n = row_count;
    assert n = 0, 'EXPECTED no removals after leaving';
    refused := false;
    begin
      insert into connection_goals (connection_id, created_by, body)
        values ('f4000000-0000-0000-0000-0000000000c1', auth.uid(), 'new');
    exception when insufficient_privilege then refused := true;
    end;
    assert refused, 'EXPECTED no additions after leaving';
    assert (select body from connection_goals where id = gid) = 'Sunday walk', 'EXPECTED the list to stay readable';
  end loop;
  raise notice 'PASS: a closed connection''s shared list takes no changes';
end $$;

-- Deleting an account still works, and the list stays with the other person.
delete from auth.users where id = 'f4000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select count(*) from connection_goals
           where connection_id = 'f4000000-0000-0000-0000-0000000000c1' and created_by is null) = 1,
    'EXPECTED the list to survive an account deletion';
end $$;
delete from auth.users where id = 'f4000000-0000-0000-0000-000000000002';
delete from connections where id = 'f4000000-0000-0000-0000-0000000000c1';
