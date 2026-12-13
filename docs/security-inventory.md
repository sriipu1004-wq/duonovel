# セキュリティの棚卸し（LT-003）

リポジトリだけを読んだ記録。本番の DB・Supabase の設定は見ていない。問題の疑いは直さず「要確認」と書く。

- 初回: 2026-11-25、origin/main `937daccc225ad952f5ff5587543f0394258364e6` を対象に全体を見た。
- 2回目: 2026-12-02、`937daccc..b0b67bb4`（origin/main `b0b67bb4ad`、2026-11-27 マージの #251）で増えた・変わった分を見た（下の「4. 2回目の差分」）。
- 次回から: 前回の基準（今は `b0b67bb4`）以降に増えた・変わった `supabase/migrations/` と `src/app/api/**/route.ts` だけを見る（`git diff --stat <基準>..origin/main -- supabase/migrations src/app/api`）。
- 読み方の限界:
  - migration に無い変更（ダッシュボードで直接入れた RLS・ポリシー・権限、元からあるテーブル `series`・`episodes`・`users`・`recordings` などの作成）は見えない。本番の状態はこの表と違いうる。
  - 抽出は正規表現の機械集計と目視の組み合わせ。`execute format(...)` で作るポリシー（例: `20261115120000_issue142_google_consent_rls.sql:140` の restrictive ポリシー）は数に入れていない。関数の `grant`/`revoke` は引数の型を見ずに関数名で集計した。
  - 既存の監査 `docs/security/child65-followup.md:125-126` は、本番の Security Advisor で「RLS 有効・ポリシー無し」27件を意図した内部用、SECURITY DEFINER の残り10件を確認済みとしている。この表はリポジトリ側から同じものを見直したもの。

## 1. RLS が有効でポリシーが無いテーブル（と、migration に RLS 有効化の文が無いテーブル）

「アプリでの参照」は `src/` で `.from("<テーブル名>")` などテーブル名を書いているファイル。`[admin]` は同じファイルで `createAdminClient`（service role）を使っているもの、`[client]` はブラウザで動くファイル。

| テーブル | RLS 有効化の根拠 | ポリシー（migration 上） | アプリでの参照 | 意図の推定 | 判定 |
|---|---|---|---|---|---|
| `libread_internal.h1_human_scope_revision` | `20261114120000_issue137_h1_human_atomic.sql:28` | 0 | なし（関数からだけ） | 内部スキーマの管理用。ブラウザからの読み書きは要らない | 意図して閉じている（推定） |
| `libread_internal.h2_human_stage_lease` | `20261114130000_issue137_h2_human_staging_lease.sql:50` | 0 | なし（関数からだけ） | 同上（人の朗読のアップロード中の lease） | 意図して閉じている（推定） |
| `libread_internal.human_media_cleanup_pending` | `20261114140000_issue137_human_media_cleanup_pending.sql:34` | 0 | なし（関数からだけ） | 同上（消し残しの Storage の記録） | 意図して閉じている（推定） |
| `public.bilingual_word_explanations` | `20260828120000_create_bilingual_word_explanations.sql:50` | 0 | `src/app/api/word-explanations/route.ts:343` [admin] | サーバーだけが読み書きするキャッシュ | 意図して閉じている（推定）。`child65-followup.md:128` も閲覧権限なしと確認 |
| `public.credit_purchase_reversals` | `20260914070000_add_public_translation_credit_runtime.sql:43` | 0 | なし（`reverse_credit_purchase_full` などの関数から） | 課金の取り消し記録。サーバーと関数だけ | 意図して閉じている（推定） |
| `public.episode_translation_logs` | `20260809170000_add_episode_translations.sql:57` | 0 | `src/app/api/episode-translations/[episodeId]/route.ts` [admin]、`src/lib/translation/executeEpisodeTranslationGeneration.ts` [admin] | AI 翻訳の生成ログ。サーバーだけ | 意図して閉じている（推定） |
| `public.episode_translations` | `20260809170000_add_episode_translations.sql:56` | 0 | `src/app/api/episode-translations/*` [admin] ほか。`src/lib/supabase/serverPublic.ts:34` は分類用の名前の一覧で、読み取りではない | 翻訳本文。権利・課金の判定の後にサーバーが読む | 意図して閉じている（推定）。`child65-followup.md:128` と一致 |
| `public.generated_story_translation_logs` | `20260810204500_add_generated_story_translations.sql:61` | 0 | なし | AI 小説生成（廃止済み）の名残 | 意図して閉じている（推定）。使っていないテーブルを残すかはオーナー判断 |
| `public.generated_story_translations` | `20260810204500_add_generated_story_translations.sql:60` | 0 | `src/app/api/word-explanations/route.ts` [admin] | 同上 | 意図して閉じている（推定） |
| `public.libread_billing_customers` | `20260829120000_add_stripe_subscriptions.sql:37` | 0 | `src/app/api/billing/webhook/route.ts` [admin]、`src/lib/billing/billing.server.ts` [admin] | Stripe の顧客の対応表。サーバーだけ | 意図して閉じている（推定） |
| `public.libread_billing_subscriptions` | `20260829120000_add_stripe_subscriptions.sql:38` | 0 | `src/lib/billing/billing.server.ts` [admin] | 購読の状態。サーバーだけ | 意図して閉じている（推定） |
| `public.libread_daily_ai_action_logs` | `20260827123000_add_ai_action_quotas_and_entitlements.sql:38` | 0 | なし（`reserve_libread_daily_ai_action` などの関数から。例 `20260827123000_add_ai_action_quotas_and_entitlements.sql:125`） | AI の利用回数の記録 | 意図して閉じている（推定） |
| `public.libread_stripe_webhook_events` | `20260829120000_add_stripe_subscriptions.sql:39` | 0 | `src/app/api/billing/webhook/route.ts` [admin] | webhook の重複防止 | 意図して閉じている（推定） |
| `public.libread_subscriber_monthly_ai_reservations` | `20260829120000_add_stripe_subscriptions.sql:69` | 0 | なし（関数から。`20260829120000_add_stripe_subscriptions.sql:154`） | 購読者の月の AI 予算 | 意図して閉じている（推定） |
| `public.libread_user_entitlements` | `20260827123000_add_ai_action_quotas_and_entitlements.sql:13` | 0 | `src/lib/aiUsage/aiUsage.server.ts`、`src/lib/auth/officialAccount.server.ts`、`src/lib/billing/billing.server.ts`（いずれも [admin]） | 利用権。サーバーだけ | 意図して閉じている（推定） |
| `public.private_library_chapter_translation_logs` | `20260826123000_add_private_library_chapter_translations.sql:65` | 0 | `src/app/api/library/translations/*` [admin] | 私用ライブラリの翻訳ログ | 意図して閉じている（推定） |
| `public.private_library_chapter_translations` | `20260826123000_add_private_library_chapter_translations.sql:64` | 0 | `src/app/api/library/translations/*` [admin]、`src/app/library/works/[workId]/page.tsx` [admin] | 私用ライブラリの翻訳本文。所有者の確認の後にサーバーが読む | 意図して閉じている（推定） |
| `public.private_library_reading_progress` | `20260827121000_add_private_library_reading_progress.sql:20` | 0 | `src/app/library/works/[workId]/page.tsx` [admin]。書き込みは `update_private_library_reading_progress`（`auth.uid()` を使う） | 読書位置。サーバーと関数だけ | 意図して閉じている（推定） |
| `public.private_library_word_explanations` | `20260827124000_add_private_library_word_explanations.sql:36` | 0 | `src/` に直接の参照なし | 単語解説の旧キャッシュ（`bilingual_word_explanations` に移った可能性） | 要確認（今も使っているか） |
| `public.recording_play_events` | `20260404113000_create_popularity_event_tables.sql:37` | 0 | `src/app/record/page.tsx` [admin]、`src/lib/popularityIngest.ts` [admin] | 再生の記録。サーバーだけ | 意図して閉じている（推定） |
| `public.series_view_events` | `20260404113000_create_popularity_event_tables.sql:36` | 0 | `src/app/api/popularity/events/route.ts` [admin]、`src/lib/popularityIngest.ts` [admin] | 閲覧の記録。サーバーだけ | 意図して閉じている（推定） |
| `public.time_fit_story_continuation_reservations` | `20260805150000_add_ai_story_continuations.sql:52` | 0 | なし | AI 小説生成（廃止済み）の名残 | 意図して閉じている（推定）。残すかはオーナー判断 |
| `public.time_fit_story_prompt_tag_usage` | `20260809070000_add_time_fit_prompt_tag_usage.sql:12` | 0 | なし | 同上 | 意図して閉じている（推定） |
| `public.author_follows` | migration に RLS 有効化の文が無い（作成は `20260422013000_add_profile_links_and_social_relations.sql:7`） | 0 | `src/features/bookmark/SavedWorkSearchClient.tsx:59` [client] がブラウザから `follower_user_id` で読む。書き込みは `src/app/api/authors/follow/route.ts` [admin] | ブラウザから自分の行を読める必要がある | 本番で RLS 有効・ポリシー0件を確認（2026-11-26）。誰も読み書きできない。ブラウザからの読み取りは空になる（機能の不具合の疑い）。migration に RLS の文が無い |
| `public.author_profile_likes` | migration に RLS 有効化の文が無い（作成は `20260422013000_add_profile_links_and_social_relations.sql:21`） | 0 | `src/app/api/authors/like/route.ts` [admin]、`src/lib/authorProfileLike.ts`、`src/app/search/SearchPageLegacy.tsx` | いいねの数・自分のいいね | 本番で RLS 有効・ポリシー0件を確認（2026-11-26）。サーバーだけ。migration に RLS の文が無い |
| `public.reader_card_likes` | migration に RLS 有効化の文が無い（作成は `20260422013000_add_profile_links_and_social_relations.sql:35`） | 0 | `src/features/bookmark/SavedWorkSearchClient.tsx:69` [client] がブラウザから `user_id` で読む。書き込みは `src/app/api/readers/like/route.ts` [admin] | ブラウザから自分の行を読める必要がある | 本番で RLS 有効・ポリシー0件を確認（2026-11-26）。誰も読み書きできない。ブラウザからの読み取りは空になる（機能の不具合の疑い）。migration に RLS の文が無い |
| `public.bgm_library_favorites` | migration に RLS 有効化の文が無い（作成は `20260331143000_add_bgm_library_favorites.sql:3`） | 0 | `src/lib/bgm/bgmLibrary.ts:160`（呼び出し側のクライアント次第） | 自分のお気に入り | 本番で RLS 有効、自分の行だけのポリシー3件を確認（2026-11-26）。migration に RLS の文が無い |
| `public.nemo_generation_queue` | migration に RLS 有効化の文が無い（作成は `20260421183000_add_nemo_generation_queue.sql:1`） | 0 | `src/lib/recording/nemoAutoGeneration.ts` [admin]、`src/lib/recording/nemoGenerationQueue.ts` [admin] | サーバーだけの作業キュー | 本番で RLS 有効・ポリシー0件を確認（2026-11-26）。サーバーだけ。migration に RLS の文が無い |

## 2. SECURITY DEFINER 関数

migration の最後の定義で SECURITY DEFINER のまま残っている関数（36件、削除済みは除く）。「実行可」は migration 上の最後の `grant`/`revoke execute`。

| 関数 | 最後の定義 | search_path | `auth.uid()` | 実行できる役割 | 呼ぶ側 | 判定 |
|---|---|---|---|---|---|---|
| `libread_internal.h2_guard_human_temp_storage` | `20261114130000_issue137_h2_human_staging_lease.sql:196` | `''`（空） | なし | 実行可: 明示の grant なし（revoke: public, anon, authenticated。根拠 `20261114130000_issue137_h2_human_staging_lease.sql:255`） | トリガー用。直接呼ぶ必要はない | 問題の疑いなし（ブラウザの役割から外している） |
| `libread_internal.h2_source_is_staging_eligible` | `20261114130000_issue137_h2_human_staging_lease.sql:60` | `''`（空） | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20261114130000_issue137_h2_human_staging_lease.sql:109`, `20261114130000_issue137_h2_human_staging_lease.sql:111`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している） |
| `public.abort_private_library_import` | `20260827120000_expand_private_library_long_form_import.sql:382` | public | あり | 実行可: authenticated, service_role（revoke: public, anon。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:116`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:117`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.account_google_consent_satisfied` | `20261115180000_issue142_pr3b_identity_bound_consent.sql:52` | `''`（空） | あり | 実行可: anon, authenticated, service_role（revoke: public。根拠 `20261115180000_issue142_pr3b_identity_bound_consent.sql:97`, `20261115180000_issue142_pr3b_identity_bound_consent.sql:98`） | RLS の restrictive ポリシーの中で呼ぶ（`20261115120000_issue142_google_consent_rls.sql:140`）。未ログインの読み取りでも評価されるので anon の実行権が要る | 問題の疑いなし（返すのは真偽だけで、auth.uid() の本人分だけを見る。中身の分岐までは見ていない） |
| `public.append_private_library_import_units` | `20260915203000_enforce_private_library_import_actual_size.sql:7` | public | あり | 実行可: authenticated, service_role（revoke: public, anon。根拠 `20260915203000_enforce_private_library_import_actual_size.sql:127`, `20260915203000_enforce_private_library_import_actual_size.sql:128`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.begin_private_library_import` | `20260827120000_expand_private_library_long_form_import.sql:125` | public | あり | 実行可: authenticated, service_role（revoke: public, anon。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:122`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:123`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.complete_private_library_import` | `20260911120000_count_private_library_import_usage.sql:56` | public | あり | 実行可: authenticated, service_role（revoke: public, anon。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:125`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:126`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.complete_time_fit_story_continuation` | `20260805150000_add_ai_story_continuations.sql:307` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:67`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:68`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.count_private_library_import_usage` | `20260925183000_retire_story_generation_quota.sql:239` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:128`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:129`） | トリガー用。直接呼ぶ必要はない | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.delete_private_library_word_cache_for_chapter` | `20260829120000_add_stripe_subscriptions.sql:197` | public | なし | 実行可: 明示の grant なし（revoke: public, anon, authenticated。根拠 `20260829120000_add_stripe_subscriptions.sql:217`） | トリガー用。直接呼ぶ必要はない | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.enforce_private_library_work_limit` | `20260829130000_limit_free_private_library_works.sql:5` | public | なし | 実行可: 明示の grant なし（revoke: public, anon, authenticated。根拠 `20260829130000_limit_free_private_library_works.sql:58`） | トリガー用。直接呼ぶ必要はない | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.fail_time_fit_story_continuation` | `20260805150000_add_ai_story_continuations.sql:456` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:70`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:71`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.get_credit_balance` | `20260912100000_add_public_translation_unlocks_credit_ledger.sql:131` | public | あり | 実行可: authenticated（revoke: public, anon。根拠 `20260912103000_harden_translation_credit_rpc_privileges.sql:11`, `20260912103000_harden_translation_credit_rpc_privileges.sql:13`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.get_libread_daily_ai_usage` | `20260925183000_retire_story_generation_quota.sql:150` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:82`, `20260925183000_retire_story_generation_quota.sql:278`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.grant_credit_purchase` | `20260914073000_reconcile_credit_purchase_debt.sql:5` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260914073000_reconcile_credit_purchase_debt.sql:95`, `20260914073000_reconcile_credit_purchase_debt.sql:97`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.has_public_episode_translation_unlock` | `20260912100000_add_public_translation_unlocks_credit_ledger.sql:148` | public | あり | 実行可: authenticated（revoke: public, anon。根拠 `20260912103000_harden_translation_credit_rpc_privileges.sql:16`, `20260912103000_harden_translation_credit_rpc_privileges.sql:18`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.import_private_library_txt` | `20260824123000_create_private_library_txt_import.sql:153` | public | あり | 実行可: authenticated, service_role（revoke: public, anon。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:131`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:132`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.increment_time_fit_story_prompt_tag_usage` | `20260809070000_add_time_fit_prompt_tag_usage.sql:56` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260809070000_add_time_fit_prompt_tag_usage.sql:86`, `20260809070000_add_time_fit_prompt_tag_usage.sql:88`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.list_private_library_sections` | `20260827121000_add_private_library_reading_progress.sql:111` | public | あり | 実行可: authenticated, service_role（revoke: public, anon。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:134`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:135`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.refresh_credit_expirations` | `20260914071000_enforce_credit_purchase_expiration.sql:24` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260914071000_enforce_credit_purchase_expiration.sql:374`, `20260914071000_enforce_credit_purchase_expiration.sql:375`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.release_libread_daily_ai_action` | `20260827123000_add_ai_action_quotas_and_entitlements.sql:138` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:79`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:80`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.release_libread_subscriber_monthly_ai_budget` | `20260829120000_add_stripe_subscriptions.sql:170` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:88`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:89`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_episode_translation` | `20260821120000_generalize_translation_languages.sql:581` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:91`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:92`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_episode_translation_v2` | `20260821120000_generalize_translation_languages.sql:104` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:94`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:95`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_generated_story_translation` | `20260821120000_generalize_translation_languages.sql:623` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:97`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:98`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_generated_story_translation_v2` | `20260821120000_generalize_translation_languages.sql:336` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:100`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:101`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_libread_daily_ai_action` | `20260925183000_retire_story_generation_quota.sql:26` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:76`, `20260925183000_retire_story_generation_quota.sql:277`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_libread_subscriber_monthly_ai_budget` | `20260829120000_add_stripe_subscriptions.sql:76` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:85`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:86`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_private_library_chapter_translation` | `20260826123000_add_private_library_chapter_translations.sql:130` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:103`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:104`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_time_fit_story_continuation` | `20260805150000_add_ai_story_continuations.sql:60` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:64`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:65`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reserve_time_fit_story_generation` | `20260707143000_add_time_fit_global_generation_limits.sql:10` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:73`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:74`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.reverse_credit_purchase_full` | `20260914071000_enforce_credit_purchase_expiration.sql:292` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260914071000_enforce_credit_purchase_expiration.sql:380`, `20260914071000_enforce_credit_purchase_expiration.sql:381`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.translation_budget_snapshot` | `20260826123000_add_private_library_chapter_translations.sql:74` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:106`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:107`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.unlock_public_episode_translation` | `20260914072000_fix_credit_unlock_append_only.sql:5` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260914072000_fix_credit_unlock_append_only.sql:140`, `20260914072000_fix_credit_unlock_append_only.sql:142`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.unlock_public_episode_translation_included` | `20260914070000_add_public_translation_credit_runtime.sql:59` | public | なし | 実行可: service_role（revoke: public, anon, authenticated。根拠 `20260914070000_add_public_translation_credit_runtime.sql:357`, `20260914070000_add_public_translation_credit_runtime.sql:358`） | サーバー（service role）からだけ | 問題の疑いなし（ブラウザの役割から外している）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |
| `public.update_private_library_reading_progress` | `20260827121000_add_private_library_reading_progress.sql:24` | public | あり | 実行可: authenticated, service_role（revoke: public, anon。根拠 `20260915190000_security_harden_rls_and_internal_rpcs.sql:137`, `20260915190000_security_harden_rls_and_internal_rpcs.sql:138`） | ブラウザ（ログイン利用者）から呼ぶ RPC | 問題の疑いなし（auth.uid() で本人に限る。中身の分岐までは見ていない）。search_path は public（`child65-followup.md:126` の見立てでは今の CREATE 権限の下で安全） |

## 3. `src/app/api` の route（59件）

「認証」は最初の利用者確認・判定の行、「所有者」は本人・作者の照合の行（自動抽出の後、要確認の行は目で読んだ）。行番号はその route のファイルの中。

| route | メソッド | 認証 | 所有者 | service role | 判定 |
|---|---|---|---|---|---|
| `src/app/api/account/content-preferences/route.ts` | GET,POST | `:17` | 自動抽出で見つからず | admin あり | `requireUser()`（`:17`）で本人。本人の設定だけ |
| `src/app/api/account/delete/route.ts` | POST | `:20` | 自動抽出で見つからず | admin なし | ログイン必須。本人のアカウントだけ（所有者の比較はなく、getUser の本人が対象） |
| `src/app/api/account/display-name/check/route.ts` | POST | `:54` | 自動抽出で見つからず | admin あり | ログインの状態を見る。名前の重複確認 |
| `src/app/api/account/email/check/route.ts` | POST | 見つからず | 自動抽出で見つからず | admin なし | 未認証で使える形式チェックだけ。メールアドレスの有無は返さない（コメント `:57-60`）。問題の疑いなし |
| `src/app/api/account/email/prepare-signup/route.ts` | POST | 見つからず | 自動抽出で見つからず | admin なし | 未認証。登録前の準備。コメント `:57` 付近で第三者に存在を漏らさない方針を書いている。中身の admin API の呼び方は細かく見ていない。軽い要確認の件あり（非公開で扱う） |
| `src/app/api/account/google-consent/route.ts` | POST | `:59` | `:92` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/account/profile/route.ts` | POST | `:38` | 自動抽出で見つからず | admin あり | ログイン必須。本人のプロフィール |
| `src/app/api/ai-usage/route.ts` | GET | `:10` | 自動抽出で見つからず | admin なし | `getAiUsageSnapshot(request)` の中で利用者を決める（`src/lib/aiUsage/aiUsage.server.ts`）。中身は見ていない。要確認（軽） |
| `src/app/api/authors/follow/route.ts` | POST,DELETE | `:15` | `:172` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/authors/like/route.ts` | POST,DELETE | `:15` | `:47`, `:109` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/billing/checkout/route.ts` | POST | `:59` | 自動抽出で見つからず | admin なし | ログイン必須。本人の購入 |
| `src/app/api/billing/credits/checkout/route.ts` | POST | `:51` | 自動抽出で見つからず | admin なし | ログイン必須。本人の購入 |
| `src/app/api/billing/portal/route.ts` | POST | `:35` | 自動抽出で見つからず | admin なし | ログイン必須。本人の Stripe 顧客 |
| `src/app/api/billing/webhook/route.ts` | POST | `:221` | `:40`, `:60` | admin あり | 利用者の認証ではなく Stripe の署名の検証（`constructEventAsync`）。所有者は Stripe のメタデータから決める。問題の疑いなし（署名検証の前に本文を使っていないかまでは見ていない） |
| `src/app/api/bookmarks/series/route.ts` | GET,POST,DELETE | `:37` | `:70`, `:245` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/episode-translations/[episodeId]/route.ts` | GET | `:62` | 自動抽出で見つからず | admin あり | `resolveEpisodeTranslationAccess` で公開・権利・解放を判定してから admin で読む。判定の中身は見ていない |
| `src/app/api/episode-translations/generate/route.ts` | POST | `:27` | 自動抽出で見つからず | admin なし | `prepareEpisodeTranslationGeneration(request)` の中で利用者と権限を決める。中身は見ていない |
| `src/app/api/episode-translations/unlock/route.ts` | POST | `:58` | 自動抽出で見つからず | admin あり | 同上の判定の後、関数で解放する |
| `src/app/api/human-translations/[translationId]/publish/route.ts` | POST | `:27` | `:31` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/human-translations/[translationId]/route.ts` | GET,PATCH | `:28` | `:88` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/human-translations/[translationId]/withdraw/route.ts` | POST | `:14` | `:25` | admin あり | ログイン必須。`translator_user_id` が本人の行だけを更新する。問題の疑いなし |
| `src/app/api/human-translations/draft/route.ts` | POST | `:19` | 自動抽出で見つからず | admin あり | `resolveHumanTranslationContext` と登録の確認（`registrationBlocked`）。下書きの所有者は context の利用者 |
| `src/app/api/human-translations/episode/[episodeId]/route.ts` | GET | `:16` | 自動抽出で見つからず | admin あり | `resolveHumanTranslationContext` で閲覧の可否を決める。中身は見ていない |
| `src/app/api/library/import-txt/route.ts` | POST | `:116` | `:125` | admin なし | ログイン必須。RPC（`auth.uid()` で本人に限る SECURITY DEFINER 関数、2節）を利用者の権限で呼ぶ。問題の疑いなし |
| `src/app/api/library/import/[workId]/complete/route.ts` | POST | `:14` | `:23` | admin なし | ログイン必須。RPC（`auth.uid()` で本人に限る SECURITY DEFINER 関数、2節）を利用者の権限で呼ぶ。問題の疑いなし |
| `src/app/api/library/import/[workId]/route.ts` | DELETE | `:13` | `:22` | admin なし | ログイン必須。RPC（`auth.uid()` で本人に限る SECURITY DEFINER 関数、2節）を利用者の権限で呼ぶ。問題の疑いなし |
| `src/app/api/library/import/[workId]/units/route.ts` | POST | `:43` | `:52` | admin なし | ログイン必須。RPC（`auth.uid()` で本人に限る SECURITY DEFINER 関数、2節）を利用者の権限で呼ぶ。問題の疑いなし |
| `src/app/api/library/import/start/route.ts` | POST | `:74` | `:87` | admin なし | ログイン必須。RPC（`auth.uid()` で本人に限る SECURITY DEFINER 関数、2節）を利用者の権限で呼ぶ。問題の疑いなし |
| `src/app/api/library/progress/route.ts` | POST | `:42` | `:51` | admin なし | ログイン必須。RPC（`auth.uid()` で本人に限る SECURITY DEFINER 関数、2節）を利用者の権限で呼ぶ。問題の疑いなし |
| `src/app/api/library/translations/[chapterId]/route.ts` | GET | `:20` | 自動抽出で見つからず | admin あり | `resolvePrivateLibraryTranslationAccess` で所有者を判定してから admin で読む |
| `src/app/api/library/translations/generate/route.ts` | POST | `:193` | `:264` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/library/works/[workId]/glossary/[termId]/route.ts` | DELETE | `:13` | `:26` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/library/works/[workId]/glossary/route.ts` | POST | `:45` | `:57` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/library/works/[workId]/route.ts` | PATCH,DELETE | `:33` | `:49`, `:79` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/pdf-assets/[kind]/[name]/route.ts` | GET | 見つからず | 自動抽出で見つからず | admin なし | 未認証の静的ファイル（pdfjs の cmaps・fonts）。名前は `^[A-Za-z0-9._-]+$` で `/` を通さない。軽い要確認の件あり（非公開で扱う） |
| `src/app/api/popularity/events/route.ts` | POST | `:18` | 自動抽出で見つからず | admin あり | ログインは任意（閲覧の記録）。admin で書く。軽い要確認の件あり（非公開で扱う） |
| `src/app/api/public/work-language-counts/route.ts` | GET | 見つからず | 自動抽出で見つからず | admin なし | 未認証の公開集計。公開作品のキャッシュ（`getCachedPublicBaseWorkCards`）だけを数える。問題の疑いなし（公開判定は `src/lib/publicWorks.ts` 側） |
| `src/app/api/readers/like/route.ts` | POST,DELETE | `:15` | `:82`, `:163` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/recordings/ai-audio/[recordingId]/route.ts` | GET | `:59` | 自動抽出で見つからず | admin あり | `loadPrivateMediaSourceContext` と `canServePrivateAiNarration`、地域制限（`regionBlockedApiResponse`）の後に配信。テスト `test:private-media-playback-proxy` PASS |
| `src/app/api/recordings/aivis-autogen-run-pending/route.ts` | POST | `:21` | 自動抽出で見つからず | admin なし | ログイン必須、公式朗読アカウントだけ（`isOfficialNarrationAccountUser` `:33`）。AI 朗読の生成は停止中の応答あり（`ai_narration_generation_suspended`）。問題の疑いなし |
| `src/app/api/recordings/aivis-generate/route.ts` | POST | `:254` | 自動抽出で見つからず | admin あり | ログイン必須、公式朗読アカウントだけ（`isOfficialNarrationAccountUser` `:266`）。AI 朗読の生成は停止中の応答あり（`ai_narration_generation_suspended`）。問題の疑いなし |
| `src/app/api/recordings/human-audio/[recordingId]/route.ts` | GET | `:98` | `:102` | admin あり | 同上（`canServeHumanRecordingAudio`） |
| `src/app/api/recordings/human-delete/route.ts` | POST | `:120` | `:138`, `:162` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/recordings/human-publish/route.ts` | POST | `:358` | `:502` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/recordings/human-upload-abort/route.ts` | POST | `:30` | `:71` | admin あり | ログイン必須。本人の `user.id` を入れたセッションを組み立て、その lease だけを閉じる。問題の疑いなし（lease 側の照合までは見ていない） |
| `src/app/api/recordings/human-upload-finalize/route.ts` | POST | `:74` | `:188` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/recordings/human-upload-session/route.ts` | POST | `:145` | `:206` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/recordings/human-visibility/route.ts` | POST | `:130` | `:158`, `:198` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/recordings/nemo-autogen-backfill/route.ts` | POST | `:21` | 自動抽出で見つからず | admin なし | ログイン必須、公式朗読アカウントだけ（`isOfficialNarrationAccountUser` `:33`）。AI 朗読の生成は停止中の応答あり（`ai_narration_generation_suspended`）。問題の疑いなし |
| `src/app/api/recordings/nemo-autogen-run-pending/route.ts` | POST | `:21` | 自動抽出で見つからず | admin なし | ログイン必須、公式朗読アカウントだけ（`isOfficialNarrationAccountUser` `:33`）。AI 朗読の生成は停止中の応答あり（`ai_narration_generation_suspended`）。問題の疑いなし |
| `src/app/api/recordings/nemo-autogen/route.ts` | POST | `:22` | 自動抽出で見つからず | admin なし | ログイン必須、公式朗読アカウントだけ（`isOfficialNarrationAccountUser` `:34`）。AI 朗読の生成は停止中の応答あり（`ai_narration_generation_suspended`）。問題の疑いなし |
| `src/app/api/recordings/nemo-generate/route.ts` | POST | `:259` | 自動抽出で見つからず | admin あり | ログイン必須、公式朗読アカウントだけ（`isOfficialNarrationAccountUser` `:271`）。AI 朗読の生成は停止中の応答あり（`ai_narration_generation_suspended`）。問題の疑いなし |
| `src/app/api/recordings/upload-check/route.ts` | POST | `:16` | 自動抽出で見つからず | admin なし | ログイン必須。中身は音声の検査だけで DB の所有物を触らない（見た範囲）。問題の疑いなし |
| `src/app/api/series/[seriesId]/content-rating/route.ts` | POST | `:100` | `:127`, `:180` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/series/[seriesId]/human-translation-permission/route.ts` | POST | `:20` | `:33`, `:40` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/series/[seriesId]/source-language/route.ts` | POST | `:44` | `:63`, `:81` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/series/[seriesId]/translation-permission/route.ts` | POST | `:68` | `:95`, `:116` | admin なし | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/series/reaction/route.ts` | POST,DELETE | `:18` | `:107`, `:194` | admin あり | ログイン必須。本人・作者の確認あり（左の行）。問題の疑いなし（分岐の全部は見ていない） |
| `src/app/api/word-explanations/route.ts` | POST | `:180` | `:180`、`:200` | admin あり | ログイン必須の部分あり。私用ライブラリは `resolvePrivateLibraryTranslationAccess`、作品は `resolveEpisodeTranslationAccess` で判定してから admin で読む。問題の疑いなし（判定関数の中身は見ていない） |

## 要確認のまとめ（2026-11-25）
1. migration に RLS 有効化の文が無いテーブル5件（`author_follows`、`author_profile_likes`、`reader_card_likes`、`bgm_library_favorites`、`nemo_generation_queue`）。うち2件はブラウザから直接読んでいる。本番の RLS・ポリシー・権限を読み取りで確かめ、migration に残すかを決める必要がある（本番の確認はこの作業の範囲外）。
   - **本番で確認済み（2026-11-26、親がカタログを読み取りで確認）：5件とも本番で RLS は有効。** `bgm_library_favorites` には、自分の行だけを対象にする SELECT・INSERT・DELETE のポリシーがある。残る4件はポリシーが0件で、anon も authenticated も行を読み書きできない。外から読める穴は無い。残るのは次の2点。
     - migration と本番の食い違い（RLS の有効化が migration に無い）。
     - ブラウザから直接読む2件（`author_follows`・`reader_card_likes`）は、ポリシーが無いため結果が空になる。機能の不具合の疑いで、安全の問題ではない。
2. `private_library_word_explanations` を今も使っているか。
3. 軽い要確認の件が数件ある。公開のリポジトリなので場所は書かず、非公開で扱う。
- 廃止済みの AI 小説生成のテーブル（`generated_story_*`、`time_fit_*`）が残っている。閉じてはいるので危険ではないが、残すかはオーナー判断。

## 4. 2回目の差分（2026-12-02、`937daccc..b0b67bb4`）

対象は migration 2件と route 7件（うち新規 1件）。読んだのはリポジトリだけで、本番は見ていない。

### migration

| migration | 中身 | 1〜3 の表への影響 | 判定 |
|---|---|---|---|
| `20261126120000_kd2_enable_rls_social_tables.sql` | `author_follows`・`author_profile_likes`・`reader_card_likes`・`bgm_library_favorites`・`nemo_generation_queue` の RLS 有効化（`:24-28`）。ポリシーと権限は足さない（コメント `:9-13`） | 1 の表の最後の5行は「migration に RLS 有効化の文が無い」だったが、この migration で文ができた。`bgm_library_favorites` の自分の行だけのポリシー3件は、まだ migration に無い（同じファイル `:12-13` が範囲外と明記） | 問題の疑いなし。要確認のまとめ 1 の「migration と本番の食い違い」は、RLS の有効化については解消。ポリシーの食い違い（`bgm_library_favorites`）は残る |
| `20261126121000_issue221_guard_series_operator_effect_settings.sql` | `series.effect_settings` の運営用のキー2つ（`publicDomain`・`legacyAttribution`）を、anon・authenticated が足す・変える・消すのを止めるトリガー（関数 `:15-80`、トリガー `:82-86`） | SECURITY DEFINER ではない（`:29-31`）ので 2 の表には足さない。`search_path = ''`（`:18`）。関数の EXECUTE は public・anon・authenticated から revoke（`:95`） | 問題の疑いなし（本番に入っているかは見ていない。ファイルの冒頭 `:1-2` は本番への適用に別の承認が要ると書いている） |

### route

| route | メソッド | 認証 | 所有者・公開範囲 | service role | 判定 |
|---|---|---|---|---|---|
| `src/app/api/me/social-targets/route.ts`（新規） | GET | `readViewerSocialTargets`（`:22`）の中の `auth.getUser()`（`src/lib/social/viewerSocialRows.server.ts:37`）。未ログインは 401（`:23-25`） | 利用者はセッションからだけ取り、要求の中の利用者 ID は使わない（`:6-8`、`viewerSocialRows.server.ts:40-47`）。`filter` は決まった種類だけ（`:16`、`src/lib/social/viewerSocialRows.ts:49-51`） | あり（`viewerSocialRows.server.ts:47`。本人の ID で絞る） | 問題の疑いなし。応答は `private, no-store`（`:12`）。1 の表の「ブラウザから直接読む2件」はこの route に置き換わった（コミット `9ced0a3c`） |
| `src/app/api/pdf-assets/[kind]/[name]/route.ts` | GET | なし（静的ファイル） | `kind` は `src/lib/pdfAssets.ts:2-5` の2つだけ（`Object.hasOwn`、`:11-15`）。`name` は `^[A-Za-z0-9._-]+$` で `.`・`..` を除く（`:7`、`:17-19`） | なし | 問題の疑いなし（`kind` の入力の確かめが足された。コミット `f79d8382`） |
| `src/app/api/recordings/aivis-generate/route.ts` | POST | `:256` | 公式朗読アカウントだけ（`:268`）。国の確認（`:296`）の後、対象話を `loadRecordingTargetForViewer`（`:306`）で確かめる | あり（`:305`。生成の読み書きも service role になった） | 問題の疑いなし（下の注）。生成の関数の中は細かく見ていない |
| `src/app/api/recordings/nemo-generate/route.ts` | POST | `:261` | 公式朗読アカウントだけ（`:273`）。国の確認（`:301`）、対象話の確認（`:311`） | あり（`:310`、`:335`） | 同上 |
| `src/app/api/recordings/human-publish/route.ts` | POST | `:361` | 国の確認（`:432`）、対象話の確認（`:461`）。録音は本人の行だけ（`:512`） | あり（`:461`。前回は「admin なし」） | 問題の疑いなし（下の注。分岐の全部は見ていない） |
| `src/app/api/recordings/human-upload-finalize/route.ts` | POST | `:76` | 国の確認（`:142`）、対象話の確認（`:155`）、本人の行（`:203`） | あり（`:154`） | 同上 |
| `src/app/api/recordings/human-upload-session/route.ts` | POST | `:147` | 国の確認（`:169`）、対象話の確認（`:177`）、本人の行（`:204`） | あり（`:176`） | 同上 |

注（録音の route 5件、コミット `3c9072da`、#216・KD-4）：対象の作品・話を、セッションの RLS ではなく service role で読むようになった。国ごとの非公開（RESTRICTIVE のポリシー、`20261116090000_region_restrictions.sql:79`・`:97`・`:115`）が、許された国の読者からも行を隠すため。代わりに `src/lib/recording/recordingTargetAccess.server.ts:48-77` が、select の RLS と同じ条件（作者は全部、ほかは公開の作品の投稿済み・公開の話だけ）を問い合わせとコード（`src/lib/rights/rlsVisibility.ts:69-87`）の両方でかけ、国は各 route の `regionBlockedApiResponse` が先に確かめる。条件は migration の `series_select_public_or_owner`（`20260915190000_security_harden_rls_and_internal_rpcs.sql:24`）と `episodes_public_or_owner_select`（`20260915190000_security_harden_rls_and_internal_rpcs.sql:37`）と読み比べて一致した。本番の RLS がこの migration どおりかは見ていない（未検証）。

### 要確認のまとめ（2026-12-02）
- 新しい要確認の件は無い。
- 前回のまとめ 1：RLS の有効化は migration に入った（上）。`bgm_library_favorites` のポリシーが migration に無いことは残る。ブラウザから直接読む2件は、サーバーの route（`/api/me/social-targets`）に置き換わった。
- 前回のまとめ 2・3 は、この回の差分の範囲外で、変わっていない（3 のうち route の件が今回の変更で解消したかは、非公開の記録と照らして親が確かめる）。

## 5. 本番のカタログとの照合（2026-12-13、R0-2 #138）

本番の DB を読み取りだけで照合した（SELECT のみ）。1〜4 は migration を読んだ記録で、本番とずれうる。ここは本番の今の状態。

### ブラウザの役割（anon・authenticated）が届くもの
- SECURITY DEFINER 関数（public・libread_internal、37個）のうち、anon が呼べるのは `public.account_google_consent_satisfied` の1つだけ（2 の表のとおり、RLS の restrictive ポリシーの評価に要る）。authenticated が呼べるのは11個で、その1つと、`auth.uid()` の本人に限る RPC 10個（`abort_private_library_import`、`append_private_library_import_units`、`begin_private_library_import`、`complete_private_library_import`、`import_private_library_txt`、`list_private_library_sections`、`update_private_library_reading_progress`、`get_credit_balance`、`has_public_episode_translation_unlock`、`is_ai_narration_official_writer`）。残る26個はブラウザの役割から外れている。
- `public.is_ai_narration_official_writer` は 2 の表に無かった。`supabase/migrations` には無く、`scripts/issue137-private-ai/policy-candidate.sql` で入れたもの。本番の定義は SQL・STABLE・DEFINER・`search_path=''` で、`auth.uid()` の本人が公式朗読の書き手かの真偽だけを返す。問題の疑いなし。
- ブラウザの役割が呼べる DEFINER 関数は、どれも search_path を固定している（`''` か public）。
- `libread_internal` スキーマに anon・authenticated の USAGE は無い。
- public で RLS が無いのは view の `public_episode_work_summaries` だけで、`security_invoker=true`。
- Security Advisor（2026-12-13）：lint 0028 は上の1件、0029 は上の11件で、どちらも意図したもの。漏えいしたパスワードの WARN は無い（2026-11-14 に有効化済み）。「RLS 有効・ポリシー無し」は全部拒否と同じ扱いで、穴ではない。

### ずれの検査
`scripts/security/exposure-drift-check.sql` は、上の状態からのずれを1行ずつ返す読み取りだけの SQL。0行ならずれ無し。2026-12-13 に本番で0行だった。許可リストから1件抜く・本体の md5 を変える・anon の許可を偽にする・許可するスキーマから1つ抜くと、それぞれ `definer_not_allowlisted`・`definer_body_changed`・`definer_anon_widened`・`schema_usage_not_allowlisted` で出ることも本番の読み取りで確かめた。
- 調べるもの：許可リストに無い DEFINER 関数（同じ名前で引数の違う関数も別に数える）をブラウザの役割が呼べる／許可リストの関数に anon の実行権が増えた／許可リストの関数の本体が変わった（`md5(prosrc)`）／ブラウザの役割が呼べる DEFINER 関数の search_path が未固定／ブラウザの役割が使えるスキーマの表で RLS が無効／public の view が security_invoker でないのに読める／許可したスキーマ（public・graphql_public・storage・auth・extensions・graphql・realtime）の外に anon・authenticated の USAGE が付いた（`libread_internal` や新しく公開したスキーマ）。
- Supabase が持つもの（持ち主が `supabase_admin`・`supabase_storage_admin`・`supabase_auth_admin`・`supabase_realtime_admin`）は、スキーマでなく持ち主で外す。このプロジェクトが storage などに作った関数や表は調べる。
- 許可リストは関数の型の並びと本体の md5 を持つ。許可リストの関数を migration で変えたら、変えた後の本体を確かめてから md5 を書き換える。
- 使い方：migration を本番に適用した後と、棚卸しの回ごとに、Supabase の SQL の読み取りで流す。行が出たら、その対象を確かめ、直すか、この章と 2 の表に足してから許可リストに足す。
- CI では動かさない（本番の接続が要るため）。使い捨ての DB での A/B/anon の分離は、別の検査 `scripts/issue138-definer-rpc-isolation/check.sql` が受け持つ。
- 残り（S3・後回し）：`is_ai_narration_official_writer` は本番にあるが `supabase/migrations` に無い（`scripts/issue137-private-ai/policy-candidate.sql` で入れた）。migration への後追いは別に行う。
