-- Scheduled episode auto-publish (rebuild of closed PR #108 on current main).
--
-- An author can save an episode as posting_status = 'scheduled' with
-- scheduled_for in the future. Until now nothing moved it to 'posted' once
-- the time passed; the author workspace only showed 「予約時刻経過・公開待ち」.
-- This migration adds:
--   1. libread_internal.scheduled_episode_release_log: private, per-episode
--      record of every automatic release (never exposed to API roles).
--   2. libread_internal.release_due_scheduled_episodes(): publishes due
--      scheduled episodes, only when the preceding existing episode of the
--      same series is already posted + published (no gaps in reading order).
--      Drafts and future schedules are never touched.
--   3. pg_cron job 'libread-scheduled-episode-auto-publish' (every minute).
--
-- Visibility is unchanged: public reads still require series
-- publication_status = 'public' AND posting_status = 'posted' AND
-- is_published = true (episodes_public_or_owner_select). Nothing here widens
-- an RLS policy or grant.
--
-- Production application (this migration and the job) requires a separate,
-- explicit owner approval. Rollback (in this order, see the PR body):
--   select cron.unschedule('libread-scheduled-episode-auto-publish');
--   drop function if exists libread_internal.release_due_scheduled_episodes(integer);
-- Released episodes stay posted; the release log is kept as history.
begin;

create extension if not exists pg_cron;

create schema if not exists libread_internal;
revoke all on schema libread_internal from public, anon, authenticated;

-- One row per released episode. run_id groups the rows of one call.
create table if not exists libread_internal.scheduled_episode_release_log (
  id bigint generated always as identity primary key,
  run_id uuid not null,
  released_at timestamptz not null default now(),
  episode_id uuid not null,
  series_id uuid not null,
  episode_number integer not null,
  scheduled_for timestamptz not null,
  constraint scheduled_episode_release_log_run_episode_key
    unique (run_id, episode_id)
);
create index if not exists scheduled_episode_release_log_episode_idx
  on libread_internal.scheduled_episode_release_log (episode_id);
alter table libread_internal.scheduled_episode_release_log enable row level security;
-- No policies: API roles see nothing even if a grant is added by mistake.
revoke all on table libread_internal.scheduled_episode_release_log
  from public, anon, authenticated, service_role;
revoke all on sequence libread_internal.scheduled_episode_release_log_id_seq
  from public, anon, authenticated, service_role;

-- SECURITY INVOKER on purpose: the only caller is the pg_cron job, which runs
-- as the migration owner. No API role can execute it (revoked below) and none
-- has USAGE on libread_internal.
create or replace function libread_internal.release_due_scheduled_episodes(
  p_max_episodes integer default 200
) returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_run_id uuid := gen_random_uuid();
  v_total integer := 0;
  v_rows integer;
  v_pass integer := 0;
begin
  if p_max_episodes is null or p_max_episodes < 1 or p_max_episodes > 1000 then
    raise exception 'release_due_scheduled_episodes: p_max_episodes must be 1..1000';
  end if;

  -- Single runner: an overlapping call (manual run while the job runs) is a
  -- no-op instead of racing. Transaction-scoped, released on commit/rollback.
  if not pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtext('libread.release_due_scheduled_episodes')
  ) then
    return 0;
  end if;

  -- Each pass is a separate statement, so a pass sees the episodes released
  -- by the previous one. A chain (ep1 and ep2 both due) is released in one
  -- call; a draft / future / unpublished predecessor stops the chain.
  loop
    v_pass := v_pass + 1;

    with ready as (
      select e.id, e.series_id, e.episode_number, e.scheduled_for
      from public.episodes e
      where e.posting_status = 'scheduled'
        and e.is_published is distinct from true
        and e.scheduled_for is not null
        and e.scheduled_for <= now()
        -- Episode numbers can have gaps: the predecessor is the nearest
        -- EXISTING lower episode_number of the same series, if any.
        and not exists (
          select 1
          from (
            select prior.posting_status, prior.is_published
            from public.episodes prior
            where prior.series_id = e.series_id
              and prior.episode_number < e.episode_number
            order by prior.episode_number desc, prior.id desc
            limit 1
          ) previous
          where previous.posting_status is distinct from 'posted'
             or previous.is_published is distinct from true
        )
      order by e.scheduled_for asc, e.id asc
      limit (p_max_episodes - v_total)
      for update of e skip locked
    ),
    released as (
      update public.episodes e
      set posting_status = 'posted',
          is_published = true,
          posted_at = coalesce(e.posted_at, now()),
          scheduled_for = null
      from ready
      where e.id = ready.id
        and e.posting_status = 'scheduled'
      returning e.id, ready.series_id, ready.episode_number, ready.scheduled_for
    )
    insert into libread_internal.scheduled_episode_release_log
      (run_id, episode_id, series_id, episode_number, scheduled_for)
    select v_run_id, r.id, r.series_id, r.episode_number, r.scheduled_for
    from released r;

    get diagnostics v_rows = row_count;
    v_total := v_total + v_rows;

    exit when v_rows = 0 or v_total >= p_max_episodes or v_pass >= 50;
  end loop;

  return v_total;
end;
$$;

revoke all on function libread_internal.release_due_scheduled_episodes(integer)
  from public, anon, authenticated, service_role;

comment on function libread_internal.release_due_scheduled_episodes(integer) is
  'Publishes due scheduled episodes whose preceding episode is posted. '
  'Called by pg_cron job libread-scheduled-episode-auto-publish only.';
comment on table libread_internal.scheduled_episode_release_log is
  'Private record of automatic scheduled-episode releases. Not exposed to API roles.';

-- cron.schedule upserts by job name, so a replay updates the same job.
select cron.schedule(
  'libread-scheduled-episode-auto-publish',
  '* * * * *',
  'select libread_internal.release_due_scheduled_episodes()'
);

commit;
