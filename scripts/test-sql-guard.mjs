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
];
for (const sql of refused) assert.equal(isReadOnlySql(sql), false, `should ask: ${sql}`);

const gitSource = { type: 'github', org: 'sriipu1004-wq', repo: 'duonovel', ref: 'main' };
const deploy = { name: 'nextjs', target: 'production', gitSource };
assert.equal(isMainDeploy(deploy), true);
assert.equal(isMainDeploy({ teamId: 't', requestBody: deploy }), true);
for (const input of [
  null, {}, { requestBody: null }, { ...deploy, target: undefined }, { ...deploy, name: 'other' },
  { ...deploy, project: 'other' }, { ...deploy, projectSettings: { buildCommand: 'x' } },
  { ...deploy, env: {} }, { ...deploy, deploymentId: 'd' }, { ...deploy, requestBody: deploy },
  ...[{ org: 'other' }, { org: undefined }, { repo: 'other' }, { ref: 'x' }, { sha: 'abc' }, { type: 'gitlab' }]
    .map((change) => ({ ...deploy, gitSource: { ...gitSource, ...change } })),
]) assert.equal(isMainDeploy(input), false, `should ask: ${JSON.stringify(input)}`);

const sqlTool = 'mcp__supabase__execute_sql';
assert.equal(decide({ tool_name: sqlTool, tool_input: { query: 'select 1' } }), 'read-only SQL');
assert.equal(decide({ tool_name: 'mcp__supabase__apply_migration', tool_input: { query: 'select 1' } }), null);
for (const event of [null, {}, { tool_name: sqlTool }, { tool_name: 1, tool_input: {} }]) assert.equal(decide(event), null);

// The hook itself: prints "allow" or nothing, and never fails.
const run = (input) => spawnSync(process.execPath, ['.claude/hooks/auto-approve.mjs'], { input, encoding: 'utf8' });
const event = (query) => JSON.stringify({ tool_name: sqlTool, tool_input: { query } });
assert.equal(JSON.parse(run(event('select 1')).stdout).hookSpecificOutput.permissionDecision, 'allow');
for (const input of [event('select email from auth.users'), 'not json', '']) {
  const result = run(input);
  assert.equal(result.stdout, '');
  assert.equal(result.status, 0);
}
console.log(`sql-guard: ${allowed.length} allowed, ${refused.length} refused, deploy and hook checks passed`);
