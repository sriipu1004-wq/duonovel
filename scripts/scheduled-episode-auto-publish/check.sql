-- Behaviour and privilege checks for
-- supabase/migrations/20261210120000_scheduled_episode_auto_publish.sql.
-- Disposable PostgreSQL only (after fixture.sql + the migration).
-- Everything runs in one transaction and is rolled back. The blocking
-- advisory lock below keeps the live pg_cron job from running the function
-- concurrently (its pg_try_advisory_xact_lock returns false and it no-ops);
-- the rows inserted here are uncommitted and invisible to it anyway.
\set ON_ERROR_STOP on
begin;
select pg_advisory_xact_lock(hashtext('libread.release_due_scheduled_episodes'));

create function pg_temp.eid(n integer) returns uuid language sql immutable as
$$ select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.sid(n integer) returns uuid language sql immutable as
$$ select ('10000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;
create function pg_temp.status(n integer) returns text language sql stable as
$$ select posting_status from public.episodes where id = pg_temp.eid(n) $$;

insert into public.series (id, author_id, publication_status)
select pg_temp.sid(n), '20000000-0000-4000-8000-000000000001'::uuid, 'public'
from generate_series(1, 12) n;

-- (episode, series, number, status, published, scheduled_for)
insert into public.episodes
  (id, series_id, episode_number, posting_status, is_published, scheduled_for, posted_at)
select pg_temp.eid(v.e), pg_temp.sid(v.s), v.n, v.st, v.pub, v.due,
       case when v.st = 'posted' then '2026-01-01T00:00:00Z'::timestamptz end
from (values
  -- S1 due, first episode (no predecessor)            -> released
  (1, 1, 1, 'scheduled', false, now() - interval '5 minutes'),
  -- S2 future                                          -> untouched
  (2, 2, 1, 'scheduled', false, now() + interval '1 day'),
  -- S3 draft                                           -> untouched
  (3, 3, 1, 'draft', false, null::timestamptz),
  -- S4 predecessor is a draft                          -> ep2 stays
  (4, 4, 1, 'draft', false, null),
  (5, 4, 2, 'scheduled', false, now() - interval '5 minutes'),
  -- S5 predecessor scheduled in the future             -> ep2 stays
  (6, 5, 1, 'scheduled', false, now() + interval '1 day'),
  (7, 5, 2, 'scheduled', false, now() - interval '5 minutes'),
  -- S6 predecessor posted                              -> ep2 released
  (8, 6, 1, 'posted', true, null),
  (9, 6, 2, 'scheduled', false, now() - interval '5 minutes'),
  -- S7 chain: ep1 and ep2 both due                     -> both, one call
  (10, 7, 1, 'scheduled', false, now() - interval '10 minutes'),
  (11, 7, 2, 'scheduled', false, now() - interval '5 minutes'),
  -- S8 number gap, nearest lower is posted             -> ep3 released
  (12, 8, 1, 'posted', true, null),
  (13, 8, 3, 'scheduled', false, now() - interval '5 minutes'),
  -- S9 number gap, nearest lower is a draft            -> ep3 stays
  (14, 9, 1, 'posted', true, null),
  (15, 9, 2, 'draft', false, null),
  (16, 9, 3, 'scheduled', false, now() - interval '5 minutes'),
  -- S10 predecessor 'posted' but not is_published     -> ep2 stays
  (17, 10, 1, 'posted', false, null),
  (18, 10, 2, 'scheduled', false, now() - interval '5 minutes'),
  -- S11 chain blocked in the middle: ep1 due, ep2 future, ep3 due
  (19, 11, 1, 'scheduled', false, now() - interval '10 minutes'),
  (20, 11, 2, 'scheduled', false, now() + interval '1 day'),
  (21, 11, 3, 'scheduled', false, now() - interval '5 minutes')
) as v(e, s, n, st, pub, due);

-- Before the release: anon cannot see the due episode (still scheduled).
set local role anon;
do $$ begin
  if exists (select 1 from public.episodes where id = pg_temp.eid(1)) then
    raise exception 'anon saw a scheduled episode before release';
  end if;
end $$;
reset role;

do $$
declare
  v_count integer;
  v_got integer[];
  v_runs integer;
begin
  v_count := libread_internal.release_due_scheduled_episodes();
  if v_count <> 6 then
    raise exception 'first run released % episodes, expected 6', v_count;
  end if;

  -- Released: S1 ep1, S6 ep2, S7 ep1+ep2 (chain), S8 ep3 (gap), S11 ep1.
  -- Not: future (2), draft (3), draft predecessor (5), future predecessor
  -- (7), draft in the gap (16), unpublished predecessor (18), S11 ep3 (21)
  -- behind its future ep2.
  select array_agg(right(episode_id::text, 12)::integer
                   order by right(episode_id::text, 12)::integer),
         count(distinct run_id)
    into v_got, v_runs
    from libread_internal.scheduled_episode_release_log;
  if v_got is distinct from array[1, 9, 10, 11, 13, 19] then
    raise exception 'released ids %', v_got;
  end if;
  if v_runs <> 1 then
    raise exception 'one call should log one run_id, got %', v_runs;
  end if;

  -- Released rows are fully posted.
  if exists (
    select 1 from public.episodes
    where right(id::text, 12)::integer in (1, 9, 10, 11, 13, 19)
      and not (posting_status = 'posted' and is_published = true
               and scheduled_for is null and posted_at is not null)
  ) then
    raise exception 'a released episode is not fully posted';
  end if;
  -- The log keeps the original schedule time.
  if exists (
    select 1 from libread_internal.scheduled_episode_release_log
    where scheduled_for is null or scheduled_for > now()
  ) then
    raise exception 'log scheduled_for is wrong';
  end if;

  -- Untouched rows keep their exact state.
  if pg_temp.status(2) <> 'scheduled' then raise exception 'future episode touched'; end if;
  if pg_temp.status(3) <> 'draft' then raise exception 'draft touched'; end if;
  if pg_temp.status(4) <> 'draft' then raise exception 'draft predecessor touched'; end if;
  if pg_temp.status(5) <> 'scheduled' then raise exception 'released past a draft predecessor'; end if;
  if pg_temp.status(6) <> 'scheduled' then raise exception 'future predecessor touched'; end if;
  if pg_temp.status(7) <> 'scheduled' then raise exception 'released past a future predecessor'; end if;
  if pg_temp.status(15) <> 'draft' then raise exception 'gap draft touched'; end if;
  if pg_temp.status(16) <> 'scheduled' then raise exception 'released past a draft in a number gap'; end if;
  if pg_temp.status(18) <> 'scheduled' then raise exception 'released past an unpublished predecessor'; end if;
  if pg_temp.status(20) <> 'scheduled' then raise exception 'S11 future ep2 touched'; end if;
  if pg_temp.status(21) <> 'scheduled' then raise exception 'S11 ep3 released past a future ep2'; end if;
  if exists (
    select 1 from public.episodes
    where right(id::text, 12)::integer in (2, 5, 6, 7, 16, 18, 20, 21)
      and (is_published or posted_at is not null or scheduled_for is null)
  ) then
    raise exception 'a still-scheduled episode changed';
  end if;

  -- Second call: nothing new is due, nothing is published twice.
  v_count := libread_internal.release_due_scheduled_episodes();
  if v_count <> 0 then
    raise exception 'second run released % episodes, expected 0', v_count;
  end if;
  if (select count(*) from libread_internal.scheduled_episode_release_log) <> 6 then
    raise exception 'second run changed the log';
  end if;
  if exists (
    select episode_id from libread_internal.scheduled_episode_release_log
    group by episode_id having count(*) > 1
  ) then
    raise exception 'an episode was logged twice';
  end if;
end $$;

-- Once the predecessor is posted (by the author), the next run advances.
update public.episodes
   set posting_status = 'posted', is_published = true, posted_at = now()
 where id = pg_temp.eid(4);
do $$
declare v_count integer;
begin
  v_count := libread_internal.release_due_scheduled_episodes();
  if v_count <> 1 or pg_temp.status(5) <> 'posted' then
    raise exception 'S4 ep2 should be released after ep1 is posted (count %)', v_count;
  end if;
end $$;

-- Batch bound: p_max_episodes caps one call; the rest goes next call.
insert into public.series (id, author_id, publication_status)
select pg_temp.sid(n), '20000000-0000-4000-8000-000000000001'::uuid, 'public'
from generate_series(100, 104) n;
insert into public.episodes (id, series_id, episode_number, posting_status, is_published, scheduled_for)
select pg_temp.eid(n), pg_temp.sid(n), 1, 'scheduled', false, now() - interval '1 minute'
from generate_series(100, 104) n;
do $$
declare v_count integer;
begin
  v_count := libread_internal.release_due_scheduled_episodes(3);
  if v_count <> 3 then raise exception 'cap 3 released %', v_count; end if;
  v_count := libread_internal.release_due_scheduled_episodes(3);
  if v_count <> 2 then raise exception 'remainder released %', v_count; end if;
end $$;

-- Invalid bound is rejected.
do $$
begin
  begin
    perform libread_internal.release_due_scheduled_episodes(0);
    raise exception 'p_max_episodes = 0 was accepted';
  exception when raise_exception then
    if sqlerrm not like 'release_due_scheduled_episodes:%' then raise; end if;
  end;
end $$;

-- After the release: anon sees the released episode of a public series,
-- still not the future one.
set local role anon;
do $$ begin
  if not exists (select 1 from public.episodes where id = pg_temp.eid(1)) then
    raise exception 'anon cannot see the released episode';
  end if;
  if exists (select 1 from public.episodes where id = pg_temp.eid(2)) then
    raise exception 'anon sees a future scheduled episode';
  end if;
end $$;
reset role;

-- Privileges: API roles cannot reach the log, the schema or the function.
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    if has_function_privilege(r,
         'libread_internal.release_due_scheduled_episodes(integer)', 'EXECUTE') then
      raise exception '% can execute the release function', r;
    end if;
    if has_table_privilege(r, 'libread_internal.scheduled_episode_release_log',
         'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') then
      raise exception '% has a privilege on the release log', r;
    end if;
    if has_sequence_privilege(r, 'libread_internal.scheduled_episode_release_log_id_seq',
         'USAGE, SELECT, UPDATE') then
      raise exception '% has a privilege on the release log sequence', r;
    end if;
  end loop;
  foreach r in array array['anon', 'authenticated'] loop
    if has_schema_privilege(r, 'libread_internal', 'USAGE') then
      raise exception '% has USAGE on libread_internal', r;
    end if;
  end loop;
  if not (select relrowsecurity from pg_class
          where oid = 'libread_internal.scheduled_episode_release_log'::regclass) then
    raise exception 'release log RLS is off';
  end if;
  if exists (select 1 from pg_policies
             where schemaname = 'libread_internal'
               and tablename = 'scheduled_episode_release_log') then
    raise exception 'release log must have no policies';
  end if;
  if (select prosecdef from pg_proc
      where oid = 'libread_internal.release_due_scheduled_episodes(integer)'::regprocedure) then
    raise exception 'release function must be SECURITY INVOKER';
  end if;
  if not exists (
    select 1 from pg_proc
    where oid = 'libread_internal.release_due_scheduled_episodes(integer)'::regprocedure
      and proconfig @> array['search_path=""']
  ) then
    raise exception 'release function search_path is not pinned';
  end if;
end $$;

-- anon calling the function directly is refused.
set local role anon;
do $$
begin
  begin
    perform libread_internal.release_due_scheduled_episodes();
    raise exception 'anon executed the release function';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- The job is installed once, every minute, calling only the function.
do $$
begin
  if (select count(*) from cron.job
      where jobname = 'libread-scheduled-episode-auto-publish') <> 1 then
    raise exception 'expected exactly one auto-publish job';
  end if;
  if not exists (
    select 1 from cron.job
    where jobname = 'libread-scheduled-episode-auto-publish'
      and schedule = '* * * * *'
      and command = 'select libread_internal.release_due_scheduled_episodes()'
      and active
  ) then
    raise exception 'auto-publish job has the wrong schedule or command';
  end if;
end $$;

rollback;
\echo 'PASS: scheduled-episode auto-publish behaviour and privileges'
