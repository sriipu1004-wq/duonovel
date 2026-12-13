-- R0-2 #138: read-only drift check of what the browser roles (anon, authenticated)
-- can reach. SELECT only; safe to run against hosted. Every returned row is a
-- difference from the reviewed state in docs/security-inventory.md section 5.
-- Zero rows = no drift. When a row appears, review the object, then either fix
-- it or update the allowlist below together with an inventory row.
with
-- Keyed by full signature (overloads are separate rows) and pinned to md5(prosrc)
-- so a CREATE OR REPLACE that changes the body shows up for review.
definer_allow(fn, anon_ok, src_md5) as (values
  -- RLS restrictive policies call it, so anon needs EXECUTE (returns only the caller's own boolean).
  ('public.account_google_consent_satisfied()', true, '9f1e4e9f21425854a0bf3c5df038ea67'),
  -- authenticated RPCs limited to auth.uid() (A/B/anon tests: scripts/issue138-definer-rpc-isolation).
  ('public.abort_private_library_import(uuid)', false, '6bfb82d7f87ec8e4ea267d78dbadbc53'),
  ('public.append_private_library_import_units(uuid, integer, jsonb)', false, '5bed33bac6bb8c95f6d2e4f3006f00de'),
  ('public.begin_private_library_import(text, text, text, text, text, integer, integer, integer)', false, '2940f4ba9acd55a7ec418cd8ff7dd59d'),
  ('public.complete_private_library_import(uuid)', false, 'add1504e4b9a98e4d50ab342ed08b114'),
  ('public.get_credit_balance()', false, '1cc4c0c5732b68ad46814da9f2896678'),
  ('public.has_public_episode_translation_unlock(uuid, text)', false, 'c81ca95ad9b8b36f9d93129a6fe9b973'),
  ('public.import_private_library_txt(text, text, text, text, jsonb)', false, '5d52632ffdea142300b885cbc2eeaf26'),
  ('public.is_ai_narration_official_writer()', false, 'a74b0922aa66e03e487ff604ff144ed3'),
  ('public.list_private_library_sections(uuid, integer, integer)', false, 'd45a2ceb18e65e6121ffcff7a997aad4'),
  ('public.update_private_library_reading_progress(uuid, numeric, integer)', false, '7f0cfaaad932992e44d5042016ebc908')
),
-- Schemas the browser roles may hold USAGE on (Supabase defaults plus public).
usage_allow(s) as (values ('public'), ('graphql_public'), ('storage'), ('auth'),
                          ('extensions'), ('graphql'), ('realtime')),
-- Platform-owned objects are excluded by owner, not by schema, so objects this
-- project creates in storage (or elsewhere) are still checked.
platform_owner(r) as (values ('supabase_admin'), ('supabase_storage_admin'),
                             ('supabase_auth_admin'), ('supabase_realtime_admin')),
definer as (
  select n.nspname || '.' || p.proname || '(' || oidvectortypes(p.proargtypes) || ')' as fn,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_x,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_x,
         coalesce(array_to_string(p.proconfig, ','), '') as cfg,
         md5(p.prosrc) as src_md5
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef
    and n.nspname not in ('pg_catalog', 'information_schema')
    and pg_get_userbyid(p.proowner) not in (select r from platform_owner)
)
-- 1. SECURITY DEFINER callable by a browser role but not reviewed (incl. new overloads).
select 'definer_not_allowlisted' as kind, d.fn as object,
       format('anon=%s authenticated=%s', d.anon_x, d.auth_x) as detail
from definer d left join definer_allow a on a.fn = d.fn
where (d.anon_x or d.auth_x) and a.fn is null
union all
-- 2. Reviewed function gained anon EXECUTE it should not have.
select 'definer_anon_widened', d.fn, 'anon=true'
from definer d join definer_allow a on a.fn = d.fn
where d.anon_x and not a.anon_ok
union all
-- 2b. Reviewed function body changed since review.
select 'definer_body_changed', d.fn, 'md5=' || d.src_md5
from definer d join definer_allow a on a.fn = d.fn
where d.src_md5 <> a.src_md5
union all
-- 3. Browser-callable definer without a pinned search_path.
select 'definer_no_search_path', d.fn, d.cfg
from definer d
where (d.anon_x or d.auth_x) and d.cfg not like '%search_path=%'
union all
-- 4. Table with RLS off in a schema the browser roles can use.
select 'table_rls_off', n.nspname || '.' || c.relname, 'relrowsecurity=false'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and not c.relrowsecurity
  and (has_schema_privilege('anon', n.oid, 'USAGE') or has_schema_privilege('authenticated', n.oid, 'USAGE'))
  and n.nspname not in ('pg_catalog', 'information_schema')
  and pg_get_userbyid(c.relowner) not in (select r from platform_owner)
union all
-- 5. View in public readable by a browser role but not security_invoker.
select 'view_not_invoker', n.nspname || '.' || c.relname, coalesce(array_to_string(c.reloptions, ','), '')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('v', 'm') and n.nspname = 'public'
  and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('authenticated', c.oid, 'SELECT'))
  and not coalesce(c.reloptions && array['security_invoker=true', 'security_invoker=on',
                                         'security_invoker=1', 'security_invoker=yes'], false)
union all
-- 6. Schema usable by a browser role that is not on the reviewed list
--    (covers libread_internal and any newly exposed schema).
select 'schema_usage_not_allowlisted', n.nspname,
       format('anon=%s authenticated=%s',
              has_schema_privilege('anon', n.oid, 'USAGE'),
              has_schema_privilege('authenticated', n.oid, 'USAGE'))
from pg_namespace n
where n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
  and n.nspname not in (select s from usage_allow)
  and (has_schema_privilege('anon', n.oid, 'USAGE') or has_schema_privilege('authenticated', n.oid, 'USAGE'))
order by 1, 2;
