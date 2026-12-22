#!/usr/bin/env node
// The one local check for this repository (ai-operator-policy
// policies/development/04-common-practice.md §2): every `test:*` script in
// package.json, then a scan of the branch diff for secret-shaped strings.
//
//   npm run verify                 # all tests + secret scan
//   npm run verify -- --no-tests   # secret scan only
//   npm run verify -- --jobs=2     # fewer parallel tests
//
// CI is an extra layer on top of this, never a replacement for it.
// `lint` and `build` stay separate (`npm run lint`, `npm run build`): build
// needs ~12 GB of heap and is not part of the quick check.

import { spawn, execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const args = process.argv.slice(2);
const runTests = !args.includes("--no-tests");
const runSecrets = !args.includes("--no-secrets");
const jobsArg = args.find((a) => a.startsWith("--jobs="));
const jobs = Math.max(1, Number(jobsArg?.slice("--jobs=".length)) || 4);

function git(...a) {
  return execFileSync("git", a, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}

function runOne(name) {
  return new Promise((resolve) => {
    const started = Date.now();
    // Names come from package.json; refuse anything that is not a plain script name.
    if (!/^test:[\w.:-]+$/.test(name)) {
      resolve({ name, code: 1, out: `refused script name: ${name}`, ms: 0 });
      return;
    }
    const child = spawn("npm", ["run", "-s", name], { shell: true, env: process.env });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (out += d));
    child.on("close", (code) => resolve({ name, code, out, ms: Date.now() - started }));
  });
}

async function testsStep() {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const names = Object.keys(pkg.scripts).filter((k) => k.startsWith("test:")).sort();
  const queue = [...names];
  const results = [];
  await Promise.all(
    Array.from({ length: Math.min(jobs, queue.length) }, async () => {
      while (queue.length) {
        const r = await runOne(queue.shift());
        results.push(r);
        process.stdout.write(`${r.code === 0 ? "PASS" : "FAIL"} ${r.name} (${(r.ms / 1000).toFixed(1)}s)\n`);
      }
    }),
  );
  const failed = results.filter((r) => r.code !== 0).sort((a, b) => a.name.localeCompare(b.name));
  for (const f of failed) {
    process.stdout.write(`\n----- ${f.name} (exit ${f.code}) -----\n${f.out.slice(-4000)}\n`);
  }
  return { total: names.length, failed: failed.map((f) => f.name) };
}

// Secret-shaped strings. Built so this file does not match itself.
const PEM = "-----BEGIN " + "[A-Z ]*PRIVATE KEY-----";
const SECRET_PATTERNS = [
  ["private key", new RegExp(PEM)],
  ["JWT (e.g. Supabase service_role)", /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{10,}/],
  ["Stripe key", /\b[rs]k_(live|test)_[A-Za-z0-9]{16,}/],
  ["Stripe webhook secret", /\bwhsec_[A-Za-z0-9]{16,}/],
  ["OpenAI key", /\bsk-(proj-)?[A-Za-z0-9_-]{20,}/],
  ["Anthropic key", /\bsk-ant-[A-Za-z0-9_-]{20,}/],
  ["GitHub token", /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}|\bgithub_pat_[A-Za-z0-9_]{30,}/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["Vercel token", /\bvercel_[A-Za-z0-9]{20,}/i],
  ["Supabase personal token", /\bsbp_[A-Za-z0-9]{30,}/],
  ["DB URL with password", /\bpostgres(ql)?:\/\/[^:\s/@]+:[^@\s]{6,}@(?!(127\.0\.0\.1|localhost)[:/])/],
  ["unquoted assigned secret", /\b[A-Z0-9_]*(SECRET|SERVICE_ROLE|PASSWORD|API_KEY|TOKEN)[A-Z0-9_]*=[^\s"'$<{]{16,}/],
  [
    "assigned secret",
    /\b[A-Z0-9_]*(SECRET|SERVICE_ROLE|PASSWORD|API_KEY|TOKEN)[A-Z0-9_]*\s*[:=]\s*["'][^"'\s$<{]{16,}["']/,
  ],
];
// A line may opt out with this marker (fake fixtures only; say why next to it).
const ALLOW_MARKER = "verify-secret-allow";

function baseRef() {
  for (const ref of ["origin/main", "main"]) {
    try {
      return git("merge-base", "HEAD", ref).trim();
    } catch {
      /* try next */
    }
  }
  return null;
}

function secretsStep() {
  const base = baseRef();
  if (!base) return { error: "no origin/main or main to diff against" };
  const findings = [];
  const scanLine = (file, line, text) => {
    if (text.includes(ALLOW_MARKER)) return;
    for (const [label, re] of SECRET_PATTERNS) {
      if (re.test(text)) findings.push({ file, line, label });
    }
  };
  // Working tree vs the merge base, and the index vs the merge base (a secret
  // that was staged and then removed only from the working tree still counts).
  const scanDiff = (diff) => {
    let file = null;
    let lineNo = 0;
    let prev = "";
    for (const raw of diff.split("\n")) {
      // A file header is "+++ " right after "--- "; an added line starting
      // with "++" also looks like "+++ ", so only trust the pair.
      if (raw.startsWith("+++ ") && prev.startsWith("--- ")) {
        file = raw.slice(4).replace(/^b\//, "");
      } else if (raw.startsWith("@@")) {
        lineNo = Number(/\+(\d+)/.exec(raw)?.[1] ?? 0);
      } else if (raw.startsWith("+") && file) {
        scanLine(file, lineNo++, raw.slice(1));
      }
      prev = raw;
    }
  };
  const diffArgs = ["-c", "core.quotePath=false", "diff", "--unified=0", "--no-color", "--no-ext-diff"];
  scanDiff(git(...diffArgs, base));
  scanDiff(git(...diffArgs, "--cached", base));
  // New files git does not know about yet (ignored files such as .env* are skipped).
  for (const f of git("ls-files", "-z", "--others", "--exclude-standard").split("\0").filter(Boolean)) {
    if (!existsSync(f)) continue;
    const text = readFileSync(f, "utf8");
    if (text.includes("\0")) continue;
    text.split("\n").forEach((t, i) => scanLine(f, i + 1, t));
  }
  const seen = new Set();
  const unique = findings.filter((f) => {
    const k = `${f.file}:${f.line}:${f.label}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { base, findings: unique };
}

const head = git("rev-parse", "--short", "HEAD").trim();
let ok = true;
const summary = [];

if (runTests) {
  const t = await testsStep();
  ok &&= t.failed.length === 0;
  summary.push(`tests ${t.total - t.failed.length}/${t.total} pass` + (t.failed.length ? ` (FAIL: ${t.failed.join(", ")})` : ""));
}
if (runSecrets) {
  const s = secretsStep();
  if (s.error) {
    ok = false;
    summary.push(`secret scan ERROR: ${s.error}`);
  } else {
    for (const f of s.findings) process.stdout.write(`SECRET? ${f.file}:${f.line} ${f.label}\n`);
    ok &&= s.findings.length === 0;
    summary.push(`secret scan ${s.findings.length === 0 ? "clean" : `${s.findings.length} finding(s)`} (diff from ${s.base.slice(0, 7)})`);
  }
}

process.stdout.write(`\nverify @ ${head}: ${ok ? "PASS" : "FAIL"} — ${summary.join("; ")}\n`);
process.exit(ok ? 0 : 1);
