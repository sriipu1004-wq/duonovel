// Offline source contract for the scheduled-episode auto-publish migration.
// The behaviour itself is exercised on real PostgreSQL + pg_cron by
// scripts/scheduled-episode-auto-publish/run.sh (CI workflow
// scheduled-episode-auto-publish.yml).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migrationPath = "supabase/migrations/20261210120000_scheduled_episode_auto_publish.sql";
const raw = readFileSync(migrationPath, "utf8");
// Strip -- comments so prose cannot satisfy or break a check.
const sql = raw
  .split(/\r?\n/)
  .map((line) => line.replace(/--.*$/, ""))
  .join("\n")
  .toLowerCase();

// Function: invoker, pinned search_path, no API role can execute.
assert.match(sql, /create or replace function libread_internal\.release_due_scheduled_episodes\(/);
assert.match(sql, /security invoker/);
assert.doesNotMatch(sql, /security definer/, "must not be SECURITY DEFINER");
assert.match(sql, /set search_path = ''/);
assert.match(
  sql,
  /revoke all on function libread_internal\.release_due_scheduled_episodes\(integer\)\s+from public, anon, authenticated, service_role;/
);

// Private log: RLS on, no policy, no grant, revoked from API roles.
assert.match(sql, /alter table libread_internal\.scheduled_episode_release_log enable row level security;/);
assert.match(
  sql,
  /revoke all on table libread_internal\.scheduled_episode_release_log\s+from public, anon, authenticated, service_role;/
);
assert.match(
  sql,
  /revoke all on sequence libread_internal\.scheduled_episode_release_log_id_seq\s+from public, anon, authenticated, service_role;/
);
assert.match(sql, /revoke all on schema libread_internal from public, anon, authenticated;/);
assert.doesNotMatch(sql, /\bgrant\b/, "the migration must not grant anything");
assert.doesNotMatch(sql, /create policy|alter policy|drop policy/, "no RLS policy changes");

// Release rule: only due scheduled rows, predecessor must be posted+published.
assert.match(sql, /e\.posting_status = 'scheduled'/);
assert.match(sql, /e\.scheduled_for <= now\(\)/);
assert.match(sql, /prior\.episode_number < e\.episode_number/);
assert.match(sql, /previous\.posting_status is distinct from 'posted'/);
assert.match(sql, /previous\.is_published is distinct from true/);
assert.match(sql, /for update of e skip locked/);
assert.match(sql, /pg_try_advisory_xact_lock/);
// The UPDATE re-checks the state after locking.
assert.match(sql, /where e\.id = ready\.id\s+and e\.posting_status = 'scheduled'/);
// Only these episode columns change.
const setClause = sql.match(/update public\.episodes e\s+set([\s\S]*?)\s+from ready/);
assert.ok(setClause, "update statement not found");
const columns = [...setClause[1].matchAll(/(\w+)\s*=/g)].map((m) => m[1]).sort();
assert.deepEqual(columns, ["is_published", "posted_at", "posting_status", "scheduled_for"]);

// Job: one named job, every minute, calling only the function.
const schedules = sql.match(/cron\.schedule\(/g) ?? [];
assert.equal(schedules.length, 1);
assert.match(
  sql,
  /cron\.schedule\(\s*'libread-scheduled-episode-auto-publish',\s*'\* \* \* \* \*',\s*'select libread_internal\.release_due_scheduled_episodes\(\)'\s*\)/
);

// Rollback instructions stay in the migration header.
assert.match(raw, /cron\.unschedule\('libread-scheduled-episode-auto-publish'\)/);
assert.match(raw, /drop function if exists libread_internal\.release_due_scheduled_episodes\(integer\)/);

// Author workspace stays consistent: a due-but-unreleased row is shown as
// waiting, and public visibility needs a committed posted + published row.
const writeShared = readFileSync("src/features/write/writeShared.ts", "utf8");
assert.match(writeShared, /if \(kind === "scheduled_live"\) return "予約時刻経過・公開待ち";/);
assert.match(
  writeShared,
  /getEpisodePostingStatus\(episode\) === "posted" &&\s+getEpisodePublishedValue\(episode\) === true/
);

// The SQL checks cover the required cases.
const check = readFileSync("scripts/scheduled-episode-auto-publish/check.sql", "utf8");
for (const needle of [
  "future episode touched",
  "draft touched",
  "released past a draft predecessor",
  "released past a future predecessor",
  "released past an unpublished predecessor",
  "second run released",
  "an episode was logged twice",
]) {
  assert.ok(check.includes(needle), `check.sql lacks: ${needle}`);
}

// Upkeep migration: partial index + cleanup job scoped to the libread jobs.
const upkeepRaw = readFileSync(
  "supabase/migrations/20261210130000_scheduled_episode_auto_publish_upkeep.sql",
  "utf8"
);
const upkeep = upkeepRaw
  .split(/\r?\n/)
  .map((line) => line.replace(/--.*$/, ""))
  .join("\n")
  .toLowerCase();
assert.match(upkeep, /create index if not exists episodes_scheduled_due_idx\s+on public\.episodes \(scheduled_for\)\s+where posting_status = 'scheduled'/);
assert.equal((upkeep.match(/cron\.schedule\(/g) ?? []).length, 1);
assert.match(upkeep, /'libread-scheduled-episode-run-log-cleanup',\s*'17 3 \* \* \*'/);
assert.match(upkeep, /delete from cron\.job_run_details/);
assert.match(upkeep, /interval '7 days'/);
assert.match(upkeep, /and jobid in \(/);
assert.match(upkeep, /and username = current_user/);
assert.doesNotMatch(upkeep, /\bgrant\b|create policy|alter policy|drop policy|update public\.episodes/);
assert.match(upkeepRaw, /cron\.unschedule\('libread-scheduled-episode-run-log-cleanup'\)/);
assert.match(upkeepRaw, /drop index if exists public\.episodes_scheduled_due_idx/);

console.log("PASS: scheduled-episode auto-publish source contract");
