-- R18-GATE (a): Data API allow/deny for R18 works. Disposable PostgreSQL 17 only.
-- Table shapes are minimal (referenced columns only). The permissive and
-- region-restrictive SELECT policies are copied from hosted pg_policy
-- (read-only, 2026-12-13); then the real migration file is applied with \i.
\set ON_ERROR_STOP on
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as
$$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
  (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;

create table public.users(id uuid primary key, show_r18_content boolean not null default false,
  r18_confirmed_at timestamptz);
create table public.series(id uuid primary key, author_id uuid not null,
  publication_status text not null, content_rating text not null default 'general',
  content_warnings text[] not null default '{}');
create table public.series_region_restrictions(series_id uuid not null);
create table public.episodes(id uuid primary key, series_id uuid not null,
  posting_status text not null, is_published boolean not null);
create table public.recordings(id uuid primary key, episode_id uuid not null, series_id uuid,
  is_public boolean);
create table public.episode_human_translations(id uuid primary key, series_id uuid not null,
  episode_id uuid not null, translator_user_id uuid not null, status text not null);

alter table public.users enable row level security;
alter table public.series enable row level security;
alter table public.series_region_restrictions enable row level security;
alter table public.episodes enable row level security;
alter table public.recordings enable row level security;
alter table public.episode_human_translations enable row level security;
-- Hosted grants (2026-12-13): anon and authenticated SELECT on these four;
-- episode_human_translations and series_region_restrictions have no grant to
-- them (series_region_restrictions has a series_id column grant). The test grants episode_human_translations so its policies are
-- exercised (deny must come from RLS, not from a missing grant).
grant select on public.users, public.series, public.episodes, public.recordings,
  public.episode_human_translations to anon, authenticated;

grant select (series_id) on public.series_region_restrictions to anon, authenticated;
create policy series_region_restrictions_select_all on public.series_region_restrictions for select to authenticated, anon using (true);
create policy users_select_own on public.users for select to authenticated using (id = auth.uid());
create policy series_select_public_or_owner on public.series for select
  using ((author_id = auth.uid()) or (publication_status = 'public'));
create policy episodes_public_or_owner_select on public.episodes for select
  using (exists (select 1 from series s where s.id = episodes.series_id and ((s.author_id = auth.uid())
    or (s.publication_status = 'public' and episodes.posting_status = 'posted' and episodes.is_published = true))));
create policy episodes_select_own_series on public.episodes for select to authenticated
  using (exists (select 1 from series where series.id = episodes.series_id and series.author_id = auth.uid()));
create policy episodes_region_restricted_select on public.episodes as restrictive for select to authenticated, anon
  using ((not exists (select 1 from series_region_restrictions r where r.series_id = episodes.series_id))
    or exists (select 1 from series s where s.id = episodes.series_id and s.author_id = (select auth.uid())));
create policy recordings_select_public_visible on public.recordings for select to authenticated, anon
  using ((is_public = true) and exists (select 1 from (episodes e join series s on s.id = e.series_id)
    where e.id = recordings.episode_id and s.id = recordings.series_id and s.publication_status = 'public'
      and e.posting_status = 'posted' and e.is_published = true));
create policy recordings_region_restricted_select on public.recordings as restrictive for select to authenticated, anon
  using ((not exists (select 1 from series_region_restrictions r where r.series_id = recordings.series_id))
    or exists (select 1 from series s where s.id = recordings.series_id and s.author_id = (select auth.uid())));
create policy episode_human_translations_select on public.episode_human_translations for select
  using (((auth.uid() is not null) and (translator_user_id = auth.uid())) or ((status = 'published')
    and exists (select 1 from series s where s.id = episode_human_translations.series_id and s.publication_status = 'public')
    and exists (select 1 from episodes e where e.id = episode_human_translations.episode_id
      and e.series_id = episode_human_translations.series_id and e.posting_status = 'posted' and e.is_published = true)));
create policy episode_human_translations_region_restricted_select on public.episode_human_translations
  as restrictive for select to authenticated, anon
  using ((not exists (select 1 from series_region_restrictions r where r.series_id = episode_human_translations.series_id))
    or exists (select 1 from series s where s.id = episode_human_translations.series_id and s.author_id = (select auth.uid())));

-- People: A author, B signed in (R18 off), C R18 on + confirmed, D R18 on but
-- not confirmed, T translator of an R18 work (R18 off).
insert into public.users values
  ('00000000-0000-0000-0000-00000000000a', false, null),
  ('00000000-0000-0000-0000-00000000000b', false, null),
  ('00000000-0000-0000-0000-00000000000c', true, now()),
  ('00000000-0000-0000-0000-00000000000d', true, null),
  ('00000000-0000-0000-0000-0000000000ee', false, null);
-- Works by A: g general, r rating r18, w warning sexual_r18, p private r18.
insert into public.series values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'public', 'general', '{}'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'public', 'r18', '{}'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'public', 'general', '{violence,sexual_r18}'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'private', 'r18', '{}');
insert into public.episodes select ('20000000-0000-0000-0000-00000000000' || n)::uuid,
  ('10000000-0000-0000-0000-00000000000' || n)::uuid, 'posted', true from generate_series(1, 4) n;
insert into public.recordings select ('30000000-0000-0000-0000-00000000000' || n)::uuid,
  ('20000000-0000-0000-0000-00000000000' || n)::uuid, ('10000000-0000-0000-0000-00000000000' || n)::uuid, true
  from generate_series(1, 4) n;
insert into public.episode_human_translations select ('40000000-0000-0000-0000-00000000000' || n)::uuid,
  ('10000000-0000-0000-0000-00000000000' || n)::uuid, ('20000000-0000-0000-0000-00000000000' || n)::uuid,
  '00000000-0000-0000-0000-0000000000ee', 'published' from generate_series(1, 4) n;

create schema t;
grant usage on schema t to anon, authenticated;
-- visible(): which works' rows a caller sees, per table, as 'g,r,w,p' letters.
create function t.visible(p_table text) returns text language plpgsql as $$
declare v text;
begin
  execute format('select coalesce(string_agg(case right(series_id::text, 1)
      when ''1'' then ''g'' when ''2'' then ''r'' when ''3'' then ''w'' else ''p'' end, '','' order by series_id), '''')
    from public.%I', p_table) into v;
  return v;
end $$;
-- Dynamic SQL on purpose: a LANGUAGE sql body is rewritten once per call site,
-- with row security of the role at that moment, and would be reused for the
-- next role in the same transaction.
create function t.visible_series() returns text language plpgsql as $$
declare v text;
begin
  execute $q$select coalesce(string_agg(case right(id::text, 1) when '1' then 'g' when '2' then 'r'
    when '3' then 'w' else 'p' end, ',' order by id), '') from public.series$q$ into v;
  return v;
end $$;
grant execute on function t.visible(text), t.visible_series() to anon, authenticated;

create function t.expect(p_who text, p_role text, p_sub text, p_table text, p_expected text)
returns void language plpgsql as $$
declare got text; uid uuid; own_rows bigint;
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claim.sub', coalesce(p_sub, ''), true);
  if p_table = 'series' then got := t.visible_series(); else got := t.visible(p_table); end if;
  uid := auth.uid();
  select count(*) into own_rows from public.users;
  reset role;
  if got is distinct from p_expected then
    raise exception 'FAIL % %: expected [%] got [%] (role %, uid %, users rows visible %)',
      p_who, p_table, p_expected, got, p_role, uid, own_rows;
  end if;
  raise notice 'ok % % [%]', p_who, p_table, got;
end $$;

-- Baseline: without the gate, anon reads R18 works. Proves the test can fail.
begin;
select t.expect('anon(before)', 'anon', null, 'series', 'g,r,w');
select t.expect('anon(before)', 'anon', null, 'episodes', 'g,r,w');
commit;

\i supabase/migrations/20261213120000_r18_gate_db_boundary.sql

begin;
-- anon: general only.
select t.expect('anon', 'anon', null, 'series', 'g');
select t.expect('anon', 'anon', null, 'episodes', 'g');
select t.expect('anon', 'anon', null, 'recordings', 'g');
select t.expect('anon', 'anon', null, 'episode_human_translations', 'g');
-- B (signed in, R18 off): general only.
select t.expect('B', 'authenticated', '00000000-0000-0000-0000-00000000000b', 'series', 'g');
select t.expect('B', 'authenticated', '00000000-0000-0000-0000-00000000000b', 'episodes', 'g');
select t.expect('B', 'authenticated', '00000000-0000-0000-0000-00000000000b', 'recordings', 'g');
select t.expect('B', 'authenticated', '00000000-0000-0000-0000-00000000000b', 'episode_human_translations', 'g');
-- D (R18 on, age not confirmed): general only.
select t.expect('D', 'authenticated', '00000000-0000-0000-0000-00000000000d', 'series', 'g');
select t.expect('D', 'authenticated', '00000000-0000-0000-0000-00000000000d', 'episodes', 'g');
-- C (R18 on and confirmed): public works incl. R18, not A's private one.
select t.expect('C', 'authenticated', '00000000-0000-0000-0000-00000000000c', 'series', 'g,r,w');
select t.expect('C', 'authenticated', '00000000-0000-0000-0000-00000000000c', 'episodes', 'g,r,w');
select t.expect('C', 'authenticated', '00000000-0000-0000-0000-00000000000c', 'recordings', 'g,r,w');
select t.expect('C', 'authenticated', '00000000-0000-0000-0000-00000000000c', 'episode_human_translations', 'g,r,w');
-- A (author, R18 off): all own works incl. private.
select t.expect('A', 'authenticated', '00000000-0000-0000-0000-00000000000a', 'series', 'g,r,w,p');
select t.expect('A', 'authenticated', '00000000-0000-0000-0000-00000000000a', 'episodes', 'g,r,w,p');
-- T (translator, R18 off): own translations on every work; other tables general only.
select t.expect('T', 'authenticated', '00000000-0000-0000-0000-0000000000ee', 'episode_human_translations', 'g,r,w,p');
select t.expect('T', 'authenticated', '00000000-0000-0000-0000-0000000000ee', 'series', 'g');
-- B cannot widen by reading someone else's users row (users_select_own).
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', true);
do $$ begin
  if (select count(*) from public.users) <> 1 then raise exception 'FAIL B reads other users rows'; end if;
end $$;
reset role;
commit;

-- Turning R18 off again hides R18 works for C.
update public.users set show_r18_content = false where id = '00000000-0000-0000-0000-00000000000c';
begin;
select t.expect('C(off)', 'authenticated', '00000000-0000-0000-0000-00000000000c', 'series', 'g');
commit;
\echo 'R18-GATE (a) boundary: all checks passed'
