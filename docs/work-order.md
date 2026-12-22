# LIB read — current work order (canonical)

This file holds the range of work the owner has handed over right now, in the six items of ai-operator-policy `policies/development/04-common-practice.md` §1. It is tracked in Git so a new session or another PC sees the same range.

`.claude/work-order.local.md` (git-ignored) is a **copy** made from this file and the short table in [roadmap.md](roadmap.md) by `npm run work-order:sync`. A local hook shows that copy at every prompt. Never edit the copy by hand: change this file, merge, then run the command again in the main checkout.

This repository is public. Do not write private details here (addresses, account names, keys, personal records).

## Current range

1. **Original words and date:** owner, relayed 2026-12-22: until Thursday 2026-12-24 07:00 JST, keep working without stopping inside work that is already approved. No new batch approval is active.
2. **Button that started it:** none for the range itself. Each piece of work has its own button; the latest is 「作って、merge は聞く (推奨)」 (2026-12-23) for aligning this repository with the common development practice (one PR; merge is asked again by button).
3. **Items in the range:** the common-practice alignment PR (roadmap common-form table, this file and its sync command, one entrypoint, `npm run verify`, PR rules in `docs/development-workflow.md`); tidying worktrees of merged or closed PRs.
4. **Not included:** new CI workflows (A2: each needs an owner button); Production DB/Storage/Auth/RLS/rights/publication changes; owner work in P7/P8/P9; the rest of P6, P10, P11.
5. **Ends when:** the alignment PR is merged or closed after the owner's merge button, and finished worktrees are tidied; or at 2026-12-24 07:00 JST, whichever comes first.
6. **Where it is recorded:** the PR and this file. Results go into the "Past ranges" list below when the range ends.

## Rules that apply to every range

- When showing the priority order, re-read the table at the top of `docs/roadmap.md` and list every item by name. Hide finished items behind one line, 「完了 N 件は非表示」. An item counts as finished only when its status column says 完了; keep anything unclear.
- Merge only on an owner button, or inside a batch approval as `policies/batch-approval.md` allows. Before any merge: independent review on a fixed SHA, `gh pr checks` all pass, `gh pr merge --match-head-commit`.
- Production DB, Storage, Auth, RLS, rights and publication changes, Google/Supabase settings, secrets and spending each need their own approval unless a batch approval names them.
- Independent review goes to the `independent-reviewer` agent on a fixed SHA.
- Before asking the owner for keys or settings, first try what is already in place (without reading secret values). Ask the owner only for approvals.
- For choices between fixes, mark only lasting fixes (推奨); label stop-gaps as such.

## Past ranges (results are in the linked records)

- 2026-11-15 「1は全部、2は審査まで、3は全部でやる。」 and its follow-ups (P7 code, P9, per-country withholding, rights-cleared imports): roadmap owner-addition lines dated 2026-11-15〜11-20.
- 2026-11-26 batch approval 「kdnowからkdlaterまで着手して」: roadmap section "KD — known defects (2026-11-26)".
- 2026-12-13 batch approval: roadmap section "Batch approval record — 2026-12-13".
