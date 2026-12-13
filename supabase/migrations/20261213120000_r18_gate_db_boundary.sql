-- R18-GATE (a): the database enforces the R18 boundary for Data API reads.
--
-- These restrictive SELECT policies make the R18 rule hold for direct Data API
-- reads by anon / authenticated.
--
-- Apply only after a production deployment that includes the app change in
-- this PR (#259, service_role reads of public R18 rows) is READY and smoke-tested.
-- The public catalog (src/lib/publicWorks.ts) reads series with the anon key
-- into a shared cache and filters per viewer afterwards. With this migration
-- applied anon cannot see R18 series, so the app supplements public R18 works
-- through src/lib/rights/r18WorkPublicReads.server.ts (service_role, public +
-- R18 only, re-checked in code) and the episode / recording supplements in
-- restrictedWorkPublicReads.server.ts (#216). Viewers who did not enable R18
-- are still filtered after the cache, as before.
--
-- A work is R18 when content_rating = 'r18' or content_warnings has
-- 'sexual_r18' (same rule as src/lib/contentRating.ts). Its rows are readable
-- only by
--   * the author of the work, or
--   * a signed-in user whose own users row has show_r18_content = true and a
--     non-null r18_confirmed_at (same rule as src/lib/contentRatingServer.ts).
--
-- No SECURITY DEFINER helper: users_select_own already lets a signed-in user
-- read only their own row, and anon has no users policy, so the subquery is
-- false for anon. The child tables check the parent through the RLS-filtered
-- series table, so a hidden R18 series hides its episodes, recordings and
-- human translations as well. Restrictive policies only narrow what the
-- existing permissive policies allow; nothing becomes newly readable.
-- service_role bypasses RLS and is unaffected.

create policy series_r18_gate_select on public.series
  as restrictive for select to anon, authenticated
  using (
    author_id = (select auth.uid())
    or (content_rating <> 'r18' and not ('sexual_r18' = any (content_warnings)))
    or exists (
      select 1 from public.users u
      where u.id = (select auth.uid())
        and u.show_r18_content = true
        and u.r18_confirmed_at is not null
    )
  );

-- episodes / recordings are readable only through a visible series already
-- (permissive policies require author or public series), so requiring the
-- series row to be visible adds only the R18 rule.
create policy episodes_r18_gate_select on public.episodes
  as restrictive for select to anon, authenticated
  using (exists (select 1 from public.series s where s.id = episodes.series_id));

create policy recordings_r18_gate_select on public.recordings
  as restrictive for select to anon, authenticated
  using (exists (
    select 1 from public.episodes e
    where e.id = recordings.episode_id
  ));

-- A translator keeps reading their own translation even when the series is
-- not visible to them (the permissive policy allows that today).
create policy episode_human_translations_r18_gate_select on public.episode_human_translations
  as restrictive for select to anon, authenticated
  using (
    translator_user_id = (select auth.uid())
    or exists (select 1 from public.series s where s.id = episode_human_translations.series_id)
  );
