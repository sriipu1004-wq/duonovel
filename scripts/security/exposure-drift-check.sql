-- R0-2 #138: read-only drift check of what the browser roles (anon, authenticated)
-- can reach. SELECT only; safe to run against hosted. Every returned row is a
-- difference from the reviewed state in docs/security-inventory.md section 5.
-- Zero rows = no drift. When a row appears, review the object, then either fix
-- it or add it to the allowlist below together with an inventory row.
with
definer_allow(fn, anon_ok) as (values
  -- RLS restrictive policies call it, so anon needs EXECUTE (returns only the caller's own boolean).
  ('public.account_google_consent_satisfied', true),
  -- authenticated RPCs limited to auth.uid() (A/B/anon tests: scripts/issue138-definer-rpc-isolation).
  ('public.abort_private_library_import', false),
  ('public.append_private_library_import_units', false),
  ('public.begin_private_library_import', false),
  ('public.complete_private_library_import', false),
  ('public.get_credit_balance', false),
  ('public.has_public_episode_translation_unlock', false),
  ('public.import_private_library_txt', false),
  ('public.is_ai_narration_official_writer', false),
  ('public.list_private_library_sections', false),
  ('public.update_private_library_reading_progress', false)
),
exposed_schemas(s) as (values ('public'), ('storage'), ('graphql_public')),
definer as (
  select n.nspname || '.' || p.proname as fn,
         has_function_privilege('anon', p.oid, 'EXECUTE') as anon_x,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_x,
         coalesce(array_to_string(p.proconfig, ','), '') as cfg
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef
    and n.nspname not in ('pg_catalog', 'information_schema', 'auth', 'extensions',
                          'graphql', 'realtime', 'supabase_functions', 'vault',
                          'pgsodium', 'net', 'cron', 'storage', 'pgbouncer')
)
-- 1. SECURITY DEFINER callable by a browser role but not reviewed.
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
-- 3. Browser-callable definer without a pinned search_path.
select 'definer_no_search_path', d.fn, d.cfg
from definer d
where (d.anon_x or d.auth_x) and d.cfg not like '%search_path=%'
union all
-- 4. Table in an exposed schema with RLS off.
select 'table_rls_off', n.nspname || '.' || c.relname, 'relrowsecurity=false'
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p') and not c.relrowsecurity
  and n.nspname in (select s from exposed_schemas)
  and n.nspname <> 'storage'
union all
-- 5. View in public readable by a browser role but not security_invoker.
select 'view_not_invoker', n.nspname || '.' || c.relname, coalesce(array_to_string(c.reloptions, ','), '')
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('v', 'm') and n.nspname = 'public'
  and (has_table_privilege('anon', c.oid, 'SELECT') or has_table_privilege('authenticated', c.oid, 'SELECT'))
  and not coalesce('security_invoker=true' = any (c.reloptions), false)
union all
-- 6. Internal schema reachable by a browser role.
select 'internal_schema_usage', 'libread_internal',
       format('anon=%s authenticated=%s',
              has_schema_privilege('anon', 'libread_internal', 'USAGE'),
              has_schema_privilege('authenticated', 'libread_internal', 'USAGE'))
where exists (select 1 from pg_namespace where nspname = 'libread_internal')
  and (has_schema_privilege('anon', 'libread_internal', 'USAGE')
       or has_schema_privilege('authenticated', 'libread_internal', 'USAGE'))
order by 1, 2;
