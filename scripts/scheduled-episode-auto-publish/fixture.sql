-- Minimal Supabase-shaped fixture for the scheduled-episode auto-publish
-- migration. Disposable PostgreSQL only. Columns, constraints and the public
-- SELECT policy follow supabase/migrations on main:
--   20260401183000_add_series_publication_and_episode_posting_status.sql
--   20260401223000_add_episode_post_dates.sql
--   20260915190000_security_harden_rls_and_internal_rpcs.sql
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as
$$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant usage on schema public to anon, authenticated, service_role;

create table public.series (
  id uuid primary key,
  author_id uuid not null,
  publication_status text not null default 'private'
    check (publication_status in ('private', 'public'))
);
create table public.episodes (
  id uuid primary key,
  series_id uuid not null references public.series(id) on delete cascade,
  episode_number integer not null,
  title text not null default '',
  body text not null default '',
  -- Production default is true (checked 2026-12-10); tests set it explicitly.
  is_published boolean not null default true,
  posting_status text not null default 'draft',
  scheduled_for timestamptz null,
  posted_at timestamptz null,
  last_edited_at timestamptz null,
  constraint episodes_posting_status_check
    check (posting_status in ('draft', 'scheduled', 'posted')),
  constraint episodes_scheduled_for_consistency_check check (
    (posting_status = 'scheduled' and scheduled_for is not null)
    or (posting_status in ('draft', 'posted') and scheduled_for is null)
  ),
  unique (series_id, episode_number)
);
alter table public.series enable row level security;
alter table public.episodes enable row level security;
grant select on public.series, public.episodes to anon, authenticated;
grant all on public.series, public.episodes to service_role;
create policy series_public_or_owner_select on public.series for select to public
  using (publication_status = 'public' or author_id = auth.uid());
create policy episodes_public_or_owner_select on public.episodes for select to public
using (
  exists (
    select 1 from public.series s
    where s.id = episodes.series_id
      and (
        s.author_id = auth.uid()
        or (s.publication_status = 'public'
            and episodes.posting_status = 'posted'
            and episodes.is_published = true)
      )
  )
);
