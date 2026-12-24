import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { decide, isMainDeploy, isReadOnlySql } from '../.claude/hooks/sql-guard.mjs';

const allowed = [
  'select 1',
  'select now();',
  'explain select count(*) from public.series',
  'select count(*) from public.users',
  'select count(*)::int as n, max(updated_at) as last from public.nemo_generation_queue',
  'select generation_status, count(*), min(created_at), max(attempts) from public.nemo_generation_queue group by generation_status order by 2 desc',
  "select status, count(*) filter (where created_at > now() - interval '1 day') as recent from public.recording_generation_queue group by 1",
  "select count(*) from public.series s join public.episodes e on e.series_id = s.id where s.is_published and e.status in ('a', 'b')",
  'select count(*) from public.series where not exists (select 1 from public.episodes where episodes.series_id = series.id)',
  "select table_name, column_name from information_schema.columns where table_schema = 'public' order by 1, 2",
  "select n.nspname, c.relname from pg_catalog.pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname like 'pg%'",
  "select pg_get_functiondef(p.oid) from pg_proc p where p.proname = 'it''s -- not a comment; drop table x'",
  "with t as (select oid, relname from pg_class) select t.relname from t",
  "select policyname, roles::text from pg_policies where tablename = 'users'",
  "select relname from pg_class union all select proname from pg_proc",
  "select count(*) from public.users where created_at >= '2026-12-01'::date and length(display_name) > 3",
  "select max(u.created_at)::date, sum(retry_count) filter (where status = 'x')::int from public.users u",
  "select count(*) from public.users where date_trunc('day', created_at at time zone 'Asia/Tokyo') = '2026-12-24'",
  'select s.language, s.is_r18, count(*) from public.series as s group by s.language, 2 having count(*)::int > 1',
  'select a.status, count(*) as status from (public.series a left join public.episodes b on a.id = b.series_id) group by 1',
  'select count(*) from public.series join public.episodes using (id), pg_class c where coalesce(episodes.status, language, null) is null',
  'select count(*) from (select status from public.episodes group by 1) as t',
  'with t as materialized (select oid from pg_class) select t.* from t order by 1',
  'with t as (select status, count(*) as n from public.episodes group by 1) select sum(n) from t',
];
for (const sql of allowed) assert.equal(isReadOnlySql(sql), true, `should pass: ${sql}`);

const refused = [
  undefined, '', ';', 'selec 1', "select 'open",
  // writes and statements
  'delete from public.users', 'select 1; drop table x', 'explain analyze select 1',
  'explain (analyze) select 1', 'select * into x from pg_class', 'table public.users',
  'with d as (delete from public.users returning 1) select count(*) from d',
  'select count(*) from public.users for update',
  // functions that are not known built-ins
  'select public.some_definer_rpc()', 'select cron.unschedule(1)', 'select pg_sleep(1)',
  'select "pg_terminate_backend"(1)', 'select * from some_function()', 'select public.count(1)',
  'select set_config(\'a\', \'b\', false)', 'select nextval(\'s\')',
  // text that hides code
  "select E'\\'', pg_sleep(1) --'", "select e'a'", "select '--', pg_sleep(1)",
  "select '/*', pg_sleep(1), '*/'", 'select /* /* */ */ 1', 'select 1 -- x',
  'select $a$x$a$', "select U&'\\0061'", 'select 1 \u00a0',
  // personal rows and secrets
  'select email from auth.users', 'select count(*) from auth.users',
  'select decrypted_secret from vault.decrypted_secrets', 'select * from public.users',
  'select users from public.users', 'select id, count(*) from public.users group by id',
  'select max(display_name) from public.users', 'select string_agg(id, \',\') from public.users',
  "select count(*) from public.users where email = 'a'",
  "select count(*) from public.play_logs where user_id = '123e4567-e89b-12d3-a456-426614174000'",
  'select count(*), (select id from public.users limit 1) from public.series',
  'select relname from pg_class where relname = (select title from public.series limit 1)',
  'select * from users', 'select * from pg_class, users', 'select * from pg_class c join users u on true',
  'select * from (pg_class cross join users)', 'select * from pg_authid', 'select * from pg_stat_activity',
  'select relname from pg_class union select title from public.series',
  // a CTE name only stands for the CTE after its definition, and only in its own scope
  'with a as (select * from users), users as (select 1) select * from a',
  'with users as (select * from users) select * from users',
  'select * from users where exists (with users as (select 1) select 1 from users)',
  'with recursive t as (select 1) select * from t',
  // an alias named like a permitted column: alone it means the whole row
  'select visibility from public.users visibility group by 1',
  'select provider::text from public.users as provider group by 1',
  'select status from public.series a join public.episodes b using (id) as status group by 1',
  'select status from (public.series a cross join public.episodes b) status group by 1',
  'select status from (public.series a cross join public.episodes b) as status group by 1',
  'select max(x_at) from public.users x_at', 'select status from public.status group by 1',
  // a column alias list renames any column to a permitted one
  'select status, language from public.users as lower(status, language) group by 1, 2',
  'select status from public.users lower(status) group by 1',
  'select status from public.users as filter(status) group by 1',
  'select status from public.users filter(status) group by 1',
  'select status from (public.series a cross join public.episodes b) filter(status) group by 1',
  'select status from public.users as exists(status) group by 1',
  'select status from public.users exists(status) group by 1',
  'select status from public.users as materialized(status) group by 1',
  'select max(x_at) from public.users as lower(x_at)', 'select status from public.users u(status) group by 1',
  'select status from public.users * status group by 1',
  'select status, count(*) from public.users * lower(a, b, status) group by 1',
  'select max(x_at) from public.users * lower(a, x_at)',
  'select status from public.users by(a, b, status) group by 1',
  'select status from public.users as by(a, b, status) group by 1',
  'select max(x_at) from public.users by(a, x_at)',
  'select status from (public.users a cross join public.series b) by(status) group by 1',
  'select status from only (public.users) status group by 1',
  'select status from pg_class c, public.users status group by 1',
  // "(x).name" calls a function without the usual "name("
  "select ('some_seq').nextval", "select ('app.settings.x').current_setting",
  "select (array['app.x'])[1].current_setting", 'select (1).pg_sleep', "select ('x').some_public_rpc",
  "select ('select to_tsvector(display_name) from public.users').ts_stat",
  'select count(*) from public.users where (display_name).int4 = 1',
  // keywords that are ordinary function names elsewhere
  'select by(1)', 'select filter(1)', 'select materialized(1)',
  // a failing conversion prints the value in its error text
  'select count(display_name::int) from public.users', 'select count(u::text::int) from public.users u',
  'select count(*) from public.users where display_name::date is null',
  'select count(*) from public.users where (display_name)::int = 1',
  'select count(*) from public.users where lower(display_name)::int = 1',
  "select count(*) from public.users u having string_agg(u::text, ',')::int = 1",
  'select count(*) from public.users having min(display_name)::int = 1',
  'select count(*) from public.users having max(display_name) is null',
  'select count(*) from public.users where date_trunc(display_name, now()) is null',
  'select count(*) from public.users where now() at time zone display_name is null',
  'select count(*) from public.users where cast(display_name as int) = 1',
  "select count(*) from public.users where to_char(now(), display_name) = ''",
  "select count(*) from public.users where date_trunc('day', now(), display_name) is null",
  "select count(*) from public.users where date_trunc('x' || display_name, now()) is null",
  "select count(*) from public.users where length('a', display_name) > 0",
  'select max(created_at || display_name) from public.users',
  // one value per row instead of an aggregate
  'select language, is_r18 from public.series',
  'select language from public.series union select count(*) from public.series group by 1',
  // each of these is stopped by one check only
  'select lower(display_name) from public.users', 'select 1; show all',
  'select 1; select 2', 'select 1 as a, 2from', "select 'a'::json", 'select 1 as from',
  'select count(*) from public.users group by id', 'select * from now()',
  'with a as (select 1), a as (select 2) select * from a',
  'select (with t as (select 1) select 1)',
];
for (const sql of refused) assert.equal(isReadOnlySql(sql), false, `should ask: ${sql}`);

const gitSource = { type: 'github', org: 'sriipu1004-wq', repo: 'duonovel', ref: 'main' };
const deploy = { name: 'nextjs', target: 'production', gitSource };
assert.equal(isMainDeploy(deploy), true);
assert.equal(isMainDeploy({ teamId: 't', requestBody: deploy }), true);
for (const input of [
  null, {}, { requestBody: null }, { ...deploy, target: undefined }, { ...deploy, name: 'other' },
  { ...deploy, project: 'other' }, { ...deploy, projectSettings: { buildCommand: 'x' } },
  { requestBody: deploy, gitSource }, { requestBody: deploy, target: 'production' },
  { ...deploy, env: {} }, { ...deploy, deploymentId: 'd' }, { ...deploy, requestBody: deploy },
  ...[{ org: 'other' }, { org: undefined }, { repo: 'other' }, { ref: 'x' }, { sha: 'abc' }, { type: 'gitlab' }]
    .map((change) => ({ ...deploy, gitSource: { ...gitSource, ...change } })),
]) assert.equal(isMainDeploy(input), false, `should ask: ${JSON.stringify(input)}`);

const sqlTool = 'mcp__supabase__execute_sql';
const project_id = 'nyxbnccuvmlzffgtdadi';
assert.equal(decide({ tool_name: sqlTool, tool_input: { project_id, query: 'select 1' } }), 'read-only SQL');
for (const tool_input of [
  { query: 'select 1' }, { project_id: 'aaaaaaaaaaaaaaaaaaaa', query: 'select 1' },
  { project_id, query: 'select 1', other: 1 }, { project_id: [project_id], query: 'select 1' },
]) assert.equal(decide({ tool_name: sqlTool, tool_input }), null, `should ask: ${JSON.stringify(tool_input)}`);
assert.equal(decide({ tool_name: 'mcp__supabase__apply_migration', tool_input: { project_id, query: 'select 1' } }), null);
for (const event of [null, {}, { tool_name: sqlTool }, { tool_name: 1, tool_input: {} }]) assert.equal(decide(event), null);

// The hook itself: prints "allow" or nothing, and never fails.
const run = (input) => spawnSync(process.execPath, ['.claude/hooks/auto-approve.mjs'], { input, encoding: 'utf8' });
const event = (query) => JSON.stringify({ tool_name: sqlTool, tool_input: { project_id, query } });
assert.equal(JSON.parse(run(event('select 1')).stdout).hookSpecificOutput.permissionDecision, 'allow');
for (const input of [event('select email from auth.users'), 'not json', '']) {
  const result = run(input);
  assert.equal(result.stdout, '');
  assert.equal(result.status, 0);
}
console.log(`sql-guard: ${allowed.length} allowed, ${refused.length} refused, deploy and hook checks passed`);
