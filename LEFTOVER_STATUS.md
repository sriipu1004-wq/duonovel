# 余り枠の進み具合（2026-12-03 の週）

一覧は main の `LEFTOVER_TASKS.md`（変えていない）。前週の状態は `claude/leftover-20261126` の `LEFTOVER_TASKS.md`。

## LT-001｜毎週・完了（2026-12-03 の週）
- 結果: `reports/health/2026-12-02.md`。tsc PASS、lint は error 13・warning 71（前週 27・64）、`test:*` 136本とも終了コード 0（前週 56本）、build は環境変数が無く実行不可（未検証）。`npm audit` は high 1・critical 1（間接の依存）。
- 次の一歩: 次週は `reports/health/2026-12-02.md` と比べて差を書く。

## LT-002｜毎週・完了（2026-12-03 の週）
- 結果: `adb72704..b0b67bb4` で main に増えた `src/lib/` のモジュール7件は、すべて同じ PR のテストが関数を呼んでいた。足す候補なし（`scripts/tests/COVERAGE_PLAN.md` に記録）。
- 次の一歩: 次週は基準 `b0b67bb4` 以降に増えたモジュールを洗い直す。

## LT-003｜毎週・完了（2026-12-03 の週）
- 結果: `docs/security-inventory.md` の「4. 2回目の差分」に migration 2件・route 7件を足した。新しい要確認の件は無い。
- 次の一歩: 次回は基準 `b0b67bb4` 以降に増えた・変わった migration と route だけを見る。

## LT-004｜完了（2026-11-26 の週）
- 1回だけの作業。前週に完了したので選ばない。

## 尽きた後（`LEFTOVER_TASKS.md` の「尽きたら」）
- 選んだ項目: なし。この回で作業を終えた。
- 見た項目と飛ばした理由:
  - KD-now・KD-later（Owner addition 2026-11-26）: 残りの項目（KD-4 の残り、KD-5 の実機確認、KD-7、KD-8 の残り13件、KD-12 のテーブル削除）は、どれも直近7日に push のあるブランチ（2026-11-26 の `fix/kd*`）がある。加えて KD-4・KD-7 は権利・国別の非公開、KD-5 は実機、KD-12 は本番の DB に関わる。
  - P9 の中の P6 の項目（Owner addition 2026-11-15 の (3)、Search の全件取得と1000件を超える検索）: 同じ日の Owner reorder で「後ろに回した P6 の残り」にも挙がっており、「尽きたら」の「触らないもの」に当たるかが文面から決められない。親の判断が要るので選ばなかった。
  - P9 の (4) 作品の取り込み、(5) 以前の P9 の一覧: 取り込み・公開・外部への発信を含むので対象外。

## 共通の続く作業（`policies/leftover/02-delivery.md`）
- 1 読み取りレビュー: `docs/leftover/review-20261203.md`（所見 R-1〜R-5）。1本目はこの回の途中まで。最後に読んだファイル: `src/lib/translation/translationLearningPreference.ts`（読んだ範囲は同じファイルの「読んだが所見なし」）。続きは2本目 `claude/leftover-20261203-x` が受け持つ。
- 2 テスト追加（1本目）: 他のテストが import していない `src/`（`src/lib` の外）のモジュールに、今の挙動を固定するテストを足した。`scripts/test-content-language.ts`、`test-i18n-navigation.ts`、`test-genre-labels.ts`、`test-tag-labels.ts`、`test-ui-dictionaries-parity.ts`（辞書7つ）、`test-robots.ts`。どれも PASS、`npx tsc --noEmit` PASS、eslint PASS。最後に読んだファイル: `src/app/robots.ts`。残りの候補は React の hook（`src/features/**/use*.ts`、`src/hooks/usePlayLogPersistence.ts`）と、`src/app/actions/*`（Supabase を差し替えるテストが要る）。
- 3 文書と実装の食い違い（1本目）: `docs/leftover/doc-drift-20261203.md`（D-1〜D-10）。点検した文書は同じファイルの各項目と「点検したが食い違いなし」。最後に読んだファイル: `scripts/public-domain/plan-chapters.ts`（その前に `docs/child84-search-bookmarked-works-correctness.md`）。まだ見ていない主な文書: `docs/project-state.md`、`docs/roadmap.md`、`docs/public-read-reliability-performance.md`、`docs/indexing-webmaster-state.md`、`docs/external-information-inventory.md`、`docs/shared-translations-unlocks-credits-foundation.md`、`docs/public-domain-ingestion.md`、`docs/child84-*`（読んだ2つを除く）、`docs/rights/`、`docs/security/`。
