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
- 2 テスト追加（1本目）: 他のテストが import していない `src/`（`src/lib` の外）のモジュールに、今の挙動を固定するテストを足した。`scripts/test-content-language.ts`、`test-i18n-navigation.ts`、`test-genre-labels.ts`、`test-tag-labels.ts`、`test-ui-dictionaries-parity.ts`（辞書7つ）、`test-robots.ts`。続き（2026-12-02 18時台）：`test-bilingual-scroll.ts`、`test-translation-learning-preference.ts`（この2つは `scripts/test-bilingual-reading.tsx` が一部を呼んでいた。前回の洗い出しが `.tsx` のテストを見ていなかったため。足したのは端の場合）、`test-series-translation-glossary-shared.ts`（用語の種類と migration の check の一致）、`test-ui-locale-cookie.ts`、`test-i18n-config.ts`、`test-write-shared.ts`、`test-content-rating-helpers.ts`、`test-txt-import-sections.ts`、`test-reading-bookmark-storage.ts`。どれも PASS、`npx tsc --noEmit` PASS、eslint PASS。
  - 洗い出しの方法（次から）：`scripts/test-*`（`.ts`・`.tsx`・`.mjs` すべて）に名前の出てこない `export function` を `src/lib`・`src/i18n`・`src/features` から拾う。
  - 所見（テストに固定しなかった挙動）：`src/lib/library/parseTxtImport.ts` の `isChapterHeading` は、英・仏・独・西の見出し語（Part・Book・Section・Episode・Teil・Parte など）の後に空白があれば、続く文が何でも見出しとみなす（例：「Part of me wanted to leave.」「Teil des Plans war es.」が true）。こうした行が本文に2つ以上あると、TXT の取り込みで章が誤って分かれうる。意図かどうか未確認なので、テストでは固定していない。
  - さらに足したもの：`test-public-work-seo-helpers.ts`、`test-episode-translation-estimate.ts`、`test-nemo-text-preprocess.ts`、`test-language-registry.ts`（個人本棚の migration の言語の一覧と一致）、`test-account-signup-metadata.ts`（次の遷移先の関数は触らない）。続けて `test-bgm-favorites-order.ts`、`test-detect-book-source-language.ts`。この回の共通2は計16本、ブランチ全体で計22本。
  - 所見（固定はしたが、意図の確認が要りそうな挙動。S3）：
    - `src/lib/recording/nemoTextPreprocess.ts` の旧仮名の置き換えは「彼の」を常に「あの」と読む（「彼の手」→「あの手」。「かれの」の意味の文でも）。AI の読み上げは止まっている（KD-9）。テストのコメントに書いた。
    - 同じファイルの `normalizePauseExpressionSurface` の「――」の規則は、先に `normalizeClassicalJapanese` が2つ以上のダッシュを「、」に変えるので、今は効かない。
    - `src/lib/translation/episodeTranslationGenerateLimits.ts` の `estimateEpisodeTranslationGuardrailCostJpy` は、小数の誤差で切り上げが 0.001円 多くなることがある（例：入力 2120・出力 1300 で 1.725。テストに固定）。
    - `src/lib/auth/accountSignupConsent.ts` の `validateDisplayName` の改行の検査は、先に空白へ置き換えるので効かない（改行は空白として通る）。
  - 最後に読んだファイル: `src/lib/translation/detectSourceLanguage.ts`（その前に `src/lib/og/workOgContent.ts`。既存のテスト2本が呼んでいるので足さなかった）。残りの候補: `src/lib/recording/nemoTiming.ts`・`humanTimingShared.ts`・`humanRecordingState.ts`、`src/lib/popularityIngest.ts`、`src/lib/translation/seriesTranslationConsistency.ts`・`translationPayload.ts`、React の hook と `src/app/actions/*`（Supabase の差し替えが要る）。
  - 続き（2026-12-02 18時台・後の担当）：`test-nemo-timing.ts`、`test-human-timing-shared.ts`、`test-popularity-session-id.ts`、`test-translation-payload.ts`、`test-web-speech-preferences.ts`、`test-translation-source-normalizer.ts`、`test-nemo-auto-generation-config.ts`、`test-owned-series-settings-record.ts`、`test-author-profile-shared.tsx`、`test-effect-preview-segments.tsx`、`test-r18-content-gate.tsx`、`test-reader-mode-selector.tsx`、`test-translation-language-select.tsx`、`test-author-profile-lists.tsx`、`test-region-blocked-message.ts`、`test-bilingual-reader-height.ts` の16本を足した（ブランチ全体で計38本）。各 `npm run test:<名前>`・`npx tsc --noEmit`・eslint PASS。`.tsx` の部品は `react-dom/server` の `renderToStaticMarkup` で描いた（`UiLocaleProvider` は Next の router が要るので使えず、日本語の既定だけを見た）。
    - 所見（S3、固定はした）：`src/lib/recording/nemoTiming.ts` の読み戻しは `null` や空の文字の数を 0 として受け入れる（`Number(null) === 0`）。`src/lib/playback/webSpeechPreferences.ts` は数でない値を範囲の下限や既定（文字の大きさ 1.06）でなく 1 にする。表示の設定は書くときに範囲に収めない（読むときに収める）。`src/features/authorProfile/authorProfileShared.tsx` の `resolveAuthorName` は選んだ名前の前後の空白を取らない。`src/features/effects/EffectPreviewRenderer.tsx` の `buildSegments` は各印を最初の1か所にだけ付ける。
    - 所見（固定していない、S3）：`src/lib/rights/regionRestriction.ts:124` の `regionBlockedMessage` は `in` で調べるので、`"toString"` などの名前を渡すと文字列でなく関数を返す（呼ぶ側は検証済みの言語だけを渡すので、今は起きない）。
    - 飛ばしたもの：`humanRecordingState.ts` の残り2関数（既存の4本のテストが間接に呼ぶ）、`seriesTranslationConsistency.ts` の `glossaryCandidatePriority`（`shouldReplaceGlossaryTarget` のテストが間接に固定）、`popularityIngestGuard.ts` の残り（既存のテストあり）、`humanMultipartUploadShared.ts` の `getHumanMultipartTempPrefix`（`test-human-recording-boundaries.ts` が形を確かめている）、auth の小さな関数（既存のテストが中の関数を呼ぶ）。
  - 最後に読んだファイル: `src/features/playback/BilingualHeightHandle.tsx`（その前に `src/lib/rights/regionRestriction.ts`）。洗い出しの方法（追加）：`src/` の各ファイルの、`src/` からの相対のパス（拡張子なし）がどのテストにも出てこないものを拾う。残りは React の部品が多い（`src/components/seo/SearchLandingPage.tsx`、`src/components/works/WorkInstantTabs.tsx`、`src/features/playback/*` の hook を使うもの）。hook・router・`window` に頼る部品は SSR で描けないので後回し。
- 3 文書と実装の食い違い（1本目）: `docs/leftover/doc-drift-20261203.md`（D-1〜D-10）。点検した文書は同じファイルの各項目と「点検したが食い違いなし」。最後に読んだファイル: `scripts/public-domain/plan-chapters.ts`（その前に `docs/child84-search-bookmarked-works-correctness.md`）。まだ見ていない主な文書: `docs/project-state.md`、`docs/roadmap.md`、`docs/public-read-reliability-performance.md`、`docs/indexing-webmaster-state.md`、`docs/external-information-inventory.md`、`docs/shared-translations-unlocks-credits-foundation.md`、`docs/public-domain-ingestion.md`、`docs/child84-*`（読んだ2つを除く）、`docs/rights/`、`docs/security/`。
  - 続き（2026-12-02 18時台）: D-11〜D-15 を足した。点検した文書: `docs/project-state.md`（全体）、`docs/roadmap.md`（全体）、`docs/public-domain-ingestion.md`（§7〜§14）、`docs/public-read-reliability-performance.md`（キャッシュ・期限・削除の記述だけ。全体は読んでいない）、`docs/child84-account-deletion-safety-design.md`・`child84-search-sql-eligible-parity.md`・`child84-operational-closure.md`。その後 `docs/decisions.md`（全体）と `docs/indexing-webmaster-state.md` の sitemap の節を見て D-16 を足した。最後に読んだファイル: `src/app/sitemap.ts`（`docs/indexing-webmaster-state.md:66-80` と照らした）。まだ見ていない主な文書: `docs/indexing-webmaster-state.md` の残り（GSC・Bing・Naver の節。外部の状態で、コードと照らす所は少ない）、`docs/external-information-inventory.md`（外部の記述で、コードと照らす所は少ない）、`docs/child84-` の残り（manual-intake・backup・cron・timeout-phase）、`docs/rights/`。`docs/security/` は公開リポジトリのため読まない。
  - 続き（後の担当）: D-17〜D-23 を足した。点検した文書: `docs/issue140-aozora-notation-fidelity.md`（D-17）、`docs/child85-public-domain-rights-review-queue.md`（D-18）、`docs/child84-backup-and-storage-recovery.md`（D-19）、`docs/child84-public-db-timeout-phase-evidence.md`（D-20）、`docs/rights/` の6つ（D-21 のほかは manifest と一致）、`scripts/test-child85-source-card-lineage.mjs`（D-22、どこからも呼ばれず今は落ちる）、`docs/ai-data-flow.md`（D-23、Human の朗読の音声の文字起こしが一覧・ポリシーに無い）。食い違いなし：`child84-cron-isolated-supabase-evidence.md`・`issue137-production-cache-abort-triage-2026-10-21.md`・`child84-account-deletion-manual-intake.md`・`child85-public-domain-pilot-preflight.md`・`issue141-db-storage-restore-verification-runbook.md`・`external-information-inventory.md`・`indexing-webmaster-state.md` の残り・`scripts/tests/COVERAGE_PLAN.md`・`scripts/*/README.md` のファイルの参照・コードの中の D/KD の番号と `docs/*.md` のパス・画面の文言の料金と上限の数。最後に読んだファイル: `src/features/playback/usePremiumBackgroundNarration.ts`（その前に `docs/ai-data-flow.md` と `src/app/privacy/page.tsx:156-192`）。まだ見ていないもの: 運用の文書（`governance-audit-*`・`parent-*`・`single-window-*`・`chatgpt-project-instructions.md`。コードと照らす所は少ない）、`scripts/public-domain/*.ts` などの頭のコメントと中身（D-10・D-21 の形の食い違いがまだありうる）、`docs/archive/`。`docs/security*` は読まない。

## 2本目 `claude/leftover-20261203-x`（PR #253 から取り込み）

一覧（LT-001〜004）の状態は本線 `claude/leftover-20261203` の `LEFTOVER_STATUS.md` を正とする。このブランチは「共通の続く作業」の種類1だけを進める。

### 共通の続く作業
- 種類1（コードの読み取りレビュー）: 進行中。記録は `docs/leftover/review-20261203.md`（R-101 から）。
  - 最後に読んだファイル: `src/app/search/SearchPageLegacy.tsx`（1010-1200行）（この回で読んだ範囲は `docs/leftover/review-20261203.md` の「読んだファイル」の後ろの方。`src/app/record/page.tsx` は 1-1060行・1060-1230行・1380-1500行、`src/app/works/[seriesId]/page.tsx` は 316-800行・918-930行・1055-1342行・1531-1545行、`src/lib/billing/billing.server.ts` は 89-300行だけ）
  - 所見: R-101〜R-150（S2 は R-113・R-123・R-128・R-130・R-138・R-141・R-142・R-143）。要確認の件 21件（場所は書かない。親へ非公開で渡した）。
  - 次の一歩: `src/app/record/page.tsx` の 1230-1380行・1500行以降、`src/app/works/[seriesId]/page.tsx` の 1-316行・800-918行・930-1055行・1342-1531行・1545行以降、`src/app/search/SearchPageLegacy.tsx` の 1200行以降（表示の部分。言語は `searchLocaleCopy.ts` の置き換えで直している）、`src/lib/billing/billing.server.ts` の 1-89行、`src/lib/billing/billingConfig.ts`・`creditPackCatalog.ts`・`billingLocale.ts`、`src/lib/auth/googleConsent.ts`・`registrationGate.server.ts`、`src/lib/recording/` の `humanRecordingStorage.ts`・`humanMediaCleanup.ts`・`privateMedia*.ts`・`recordingConsent.ts`・`recordingEntry.ts`。AI 朗読の生成（`nemoGeneration*`・`aivis*`）は止まっているので後回し。
