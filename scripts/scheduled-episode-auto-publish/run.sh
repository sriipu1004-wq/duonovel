#!/usr/bin/env bash
# Scheduled-episode auto-publish: run the real migration on a throwaway
# PostgreSQL 17 + pg_cron container. NEVER point this at hosted Supabase.
#   1. fixture + migration (applied twice: replay must keep one job)
#   2. check.sql: due / future / draft / predecessor / gap / chain / cap /
#      idempotence / privileges (one transaction, rolled back)
#   3. real pg_cron run publishes a committed due fixture within ~2 minutes
#   4. rollback: unschedule the job, drop the function; posted rows and the
#      log stay
set -euo pipefail

cd "$(dirname "$0")/../.."
D=scripts/scheduled-episode-auto-publish
MIGRATION=supabase/migrations/20261210120000_scheduled_episode_auto_publish.sql
UPKEEP=supabase/migrations/20261210130000_scheduled_episode_auto_publish_upkeep.sql
name="libread-autopublish-${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}"
cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT

docker build --quiet --tag libread-autopublish-pgcron --file "$D/Dockerfile" "$D"
docker run --detach --name "$name" \
  -e POSTGRES_PASSWORD=ci-only-not-a-secret \
  libread-autopublish-pgcron \
  postgres -c shared_preload_libraries=pg_cron \
           -c cron.database_name=postgres \
           -c cron.use_background_workers=on >/dev/null

# TCP on purpose: the image's init-time temporary server listens only on the
# unix socket, so a TCP connection reaches the final server only.
psql_ci() {
  docker exec -i -e PGPASSWORD=ci-only-not-a-secret "$name" \
    psql -X -h 127.0.0.1 -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"
}

for i in $(seq 1 60); do
  if psql_ci -Atc "show shared_preload_libraries" 2>/dev/null | grep -q pg_cron; then break; fi
  if [[ "$i" = "60" ]]; then echo "Postgres did not start" >&2; docker logs "$name" >&2; exit 1; fi
  sleep 1
done

psql_ci -q < "$D/fixture.sql"
psql_ci -q < "$MIGRATION"
psql_ci -q < "$MIGRATION"
psql_ci -q < "$UPKEEP"
psql_ci -q < "$UPKEEP"
echo "migrations applied twice"

psql_ci -q < "$D/check.sql"

# Real scheduler run on committed fixtures.
psql_ci -q <<'SQL'
insert into public.series (id, author_id, publication_status) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'public');
insert into public.episodes (id, series_id, episode_number, posting_status, is_published, scheduled_for) values
  ('30000000-0000-4000-8000-0000000000e1', '30000000-0000-4000-8000-000000000001', 1, 'scheduled', false, now() - interval '1 minute'),
  ('30000000-0000-4000-8000-0000000000e2', '30000000-0000-4000-8000-000000000001', 2, 'draft', false, null),
  ('30000000-0000-4000-8000-0000000000e3', '30000000-0000-4000-8000-000000000001', 3, 'scheduled', false, now() + interval '1 day');
SQL

published=0
for i in $(seq 1 150); do
  published="$(psql_ci -Atc "select count(*) from public.episodes where id = '30000000-0000-4000-8000-0000000000e1' and posting_status = 'posted' and is_published and scheduled_for is null and posted_at is not null")"
  if [[ "$published" = "1" ]]; then break; fi
  sleep 1
done
if [[ "$published" != "1" ]]; then
  echo "FAIL: pg_cron did not publish the due fixture" >&2
  psql_ci -c "select jobname, active, schedule, command from cron.job" || true
  psql_ci -c "select status, return_message from cron.job_run_details order by start_time desc limit 5" || true
  docker logs "$name" 2>&1 | tail -50 >&2
  exit 1
fi
echo "pg_cron published the due fixture"

psql_ci -q <<'SQL'
do $$
begin
  if (select count(*) from libread_internal.scheduled_episode_release_log
      where episode_id = '30000000-0000-4000-8000-0000000000e1') <> 1 then
    raise exception 'expected exactly one log row for the cron release';
  end if;
  if (select count(*) from libread_internal.scheduled_episode_release_log) <> 1 then
    raise exception 'check.sql rows leaked into the committed log';
  end if;
  if not exists (
    select 1 from cron.job_run_details d join cron.job j using (jobid)
    where j.jobname = 'libread-scheduled-episode-auto-publish' and d.status = 'succeeded'
  ) then
    raise exception 'no succeeded cron run recorded';
  end if;
  if (select posting_status from public.episodes
      where id = '30000000-0000-4000-8000-0000000000e2') <> 'draft' then
    raise exception 'cron touched the draft';
  end if;
  if (select posting_status from public.episodes
      where id = '30000000-0000-4000-8000-0000000000e3') <> 'scheduled' then
    raise exception 'cron published the future episode';
  end if;
end $$;
SQL

# Upkeep: partial index exists, one cleanup job, and its command deletes only
# old run details of the libread scheduled-episode jobs.
psql_ci -q <<'SQL'
do $$
declare
  v_cmd text;
  v_pub bigint;
  v_cleanup bigint;
  v_other bigint;
begin
  if to_regclass('public.episodes_scheduled_due_idx') is null then
    raise exception 'partial index missing';
  end if;
  if (select count(*) from cron.job where jobname = 'libread-scheduled-episode-run-log-cleanup') <> 1 then
    raise exception 'expected exactly one cleanup job';
  end if;
  select command into v_cmd from cron.job where jobname = 'libread-scheduled-episode-run-log-cleanup';
  select jobid into v_pub from cron.job where jobname = 'libread-scheduled-episode-auto-publish';
  select jobid into v_cleanup from cron.job where jobname = 'libread-scheduled-episode-run-log-cleanup';
  v_other := (select cron.schedule('unrelated-test-job', '0 0 1 1 *', 'select 1'));
  insert into cron.job_run_details (jobid, runid, job_pid, database, username, command, status, return_message, start_time, end_time) values
    (v_pub, 900001, 0, 'postgres', 'postgres', 'x', 'succeeded', 'old', now() - interval '8 days', now() - interval '8 days'),
    (v_pub, 900002, 0, 'postgres', 'postgres', 'x', 'succeeded', 'recent', now() - interval '1 day', now() - interval '1 day'),
    (v_other, 900003, 0, 'postgres', 'postgres', 'x', 'succeeded', 'other-old', now() - interval '30 days', now() - interval '30 days'),
    (v_pub, 900004, 0, 'postgres', 'postgres', 'x', 'running', 'in-flight', now() - interval '1 hour', null),
    (v_cleanup, 900005, 0, 'postgres', 'postgres', 'x', 'succeeded', 'cleanup-old', now() - interval '8 days', now() - interval '8 days');
  execute v_cmd;
  if exists (select 1 from cron.job_run_details where runid = 900001) then
    raise exception 'cleanup kept an old run of the publish job';
  end if;
  if not exists (select 1 from cron.job_run_details where runid = 900002) then
    raise exception 'cleanup deleted a recent run';
  end if;
  if not exists (select 1 from cron.job_run_details where runid = 900003) then
    raise exception 'cleanup deleted another job''s run';
  end if;
  if not exists (select 1 from cron.job_run_details where runid = 900004) then
    raise exception 'cleanup deleted an in-flight run';
  end if;
  if exists (select 1 from cron.job_run_details where runid = 900005) then
    raise exception 'cleanup kept its own old run';
  end if;
  perform cron.unschedule('unrelated-test-job');
  delete from cron.job_run_details where runid in (900002, 900003, 900004);
end $$;
SQL
echo "upkeep index and cleanup job checked"

# Rollback procedure from the PR body (upkeep first, then the publish job).
psql_ci -q <<'SQL'
select cron.unschedule('libread-scheduled-episode-run-log-cleanup');
drop index if exists public.episodes_scheduled_due_idx;
select cron.unschedule('libread-scheduled-episode-auto-publish');
drop function if exists libread_internal.release_due_scheduled_episodes(integer);
do $$
begin
  if exists (select 1 from cron.job where jobname in
      ('libread-scheduled-episode-auto-publish', 'libread-scheduled-episode-run-log-cleanup')) then
    raise exception 'job still scheduled after rollback';
  end if;
  if to_regclass('public.episodes_scheduled_due_idx') is not null then
    raise exception 'index still exists after rollback';
  end if;
  if to_regprocedure('libread_internal.release_due_scheduled_episodes(integer)') is not null then
    raise exception 'function still exists after rollback';
  end if;
  if (select posting_status from public.episodes
      where id = '30000000-0000-4000-8000-0000000000e1') <> 'posted' then
    raise exception 'rollback must not unpublish released episodes';
  end if;
  if (select count(*) from libread_internal.scheduled_episode_release_log) <> 1 then
    raise exception 'rollback must keep the release log';
  end if;
end $$;
SQL
echo "PASS: migration replay, behaviour checks, real pg_cron run and rollback"
