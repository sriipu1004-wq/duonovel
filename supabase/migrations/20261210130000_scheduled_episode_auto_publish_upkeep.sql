-- Upkeep for the scheduled-episode auto-publish job (PR #255 follow-up, S3).
--
--   1. Partial index on episodes.scheduled_for for the rows the every-minute
--      job scans (posting_status = 'scheduled'). Small table today; keeps the
--      job's scan proportional to the number of scheduled rows.
--   2. pg_cron job 'libread-scheduled-episode-run-log-cleanup' (daily 03:17
--      UTC): deletes cron.job_run_details rows older than 7 days, ONLY for
--      the two libread scheduled-episode jobs. Without it the every-minute
--      job adds ~525k run-detail rows a year.
--
-- Nothing here touches RLS, grants, episodes data or the release function.
-- Rollback (in this order):
--   select cron.unschedule('libread-scheduled-episode-run-log-cleanup');
--   drop index if exists public.episodes_scheduled_due_idx;
begin;

create index if not exists episodes_scheduled_due_idx
  on public.episodes (scheduled_for)
  where posting_status = 'scheduled';

-- cron.schedule upserts by job name, so a replay updates the same job.
select cron.schedule(
  'libread-scheduled-episode-run-log-cleanup',
  '17 3 * * *',
  $job$delete from cron.job_run_details
where coalesce(end_time, start_time) < now() - interval '7 days'
  and jobid in (
    select jobid from cron.job
    where jobname in (
      'libread-scheduled-episode-auto-publish',
      'libread-scheduled-episode-run-log-cleanup'
    )
  )$job$
);

commit;
