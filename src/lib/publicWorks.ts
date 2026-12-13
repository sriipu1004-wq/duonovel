import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { createPublicServerClient } from "@/lib/supabase/serverPublic";
import {
  getEpisodeNumber,
  getEpisodePostedAtValue,
  getSeriesGenres,
  getSeriesPublicationStatus,
  getSeriesSummary,
  pickText,
  sortEpisodes,
  type EpisodeRow,
  type SeriesRow,
} from "@/features/write/writeShared";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getSeriesContentRating,
  withSystemContentRatingTag,
  type SeriesContentRating,
} from "@/lib/contentRating";
import { getCurrentR18ViewerPreference } from "@/lib/contentRatingServer";
import { DEFAULT_UI_LOCALE, isUiLocale, UI_LOCALE_HEADER } from "@/i18n/config";
import {
  CONTENT_LANGUAGE_FILTER_HEADER,
  parseContentLanguageList,
  type ContentLanguage,
} from "@/i18n/contentLanguage";
import {
  readCanonicalSeriesSourceLanguage,
  sourceLanguageToContentLanguage,
} from "@/lib/translation/seriesSourceLanguage";
import type { SupportedLanguageTag } from "@/lib/translation/languageRegistry";
import { isSeriesTranslationEligible } from "@/lib/translation/episodeTranslationServer";
import { matchesPublicWorkLanguageFilters } from "@/lib/search/publicWorkLanguageFilter";
import { getPublicSearchLanguageFilters } from "@/lib/search/publicSearchRequestContext";
import { PUBLIC_RECORDING_AGGREGATE_SELECT } from "@/lib/recording/publicRecordingSelects";
import {
  fetchRestrictedPublicEpisodes,
  fetchRestrictedPublicRecordings,
} from "@/lib/rights/restrictedWorkPublicReads.server";
import { fetchR18PublicSeriesRows } from "@/lib/rights/r18WorkPublicReads.server";
import { isPublishedHumanRecording } from "@/lib/recording/humanRecordingState";
import { readPublicDomainMetadata } from "@/lib/publicDomainMetadata";
import { readLegacyAttribution, resolveOriginalAuthorName } from "@/lib/legacyAttribution";
import { isOfficialAuthorAccountForGrant } from "@/lib/auth/officialAuthorGrant.server";
import { isSchemaCompatibilityReadFailure } from "@/lib/reliability/readOnly";

export type PublicBaseWorkCard = {
  seriesId: string;
  title: string;
  originalTitle: string | null;
  summary: string;
  authorName: string;
  authorId: string | null;
  episodeCount: number;
  firstEpisodeNumber: number | null;
  latestPostedLabel: string;
  latestPostedAtValue: number;
  earliestPublicAtValue: number;
  createdAtValue: number;
  tags: string[];
  genres: string[];
  contentRating: SeriesContentRating;
  contentLanguage: ContentLanguage;
  sourceLanguage: SupportedLanguageTag | null;
  translationEligible: boolean;
  isShortStory: boolean;
  publicEpisodeNumbers: number[];
  publicDomainRightsChecked?: boolean;
  /** authorName is an original author (Public Domain or legacy official attribution). */
  originalAuthorAttributed?: boolean;
  publicDomainSourceProvider?: string | null;
  publicDomainSourceUrl?: string | null;
  publicDomainFirstPublicationYear?: number | null;
};

type PublicEpisodeWorkSummary = {
  series_id: string;
  episode_count: number;
  first_episode_id: string;
  first_episode_number: number;
  first_posted_at: string | null;
  latest_posted_at: string | null;
  public_episode_numbers: number[];
};

export type PublicWorkVisibility = "viewer" | "general" | "all";

type PublicAuthorAccount = {
  displayName: string;
};

function formatDate(value: string | null | undefined): string {
  if (!value) return "日付未設定";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "日付未設定";
  return new Intl.DateTimeFormat("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tokyo",
  }).format(parsed);
}

function toTimeValue(value: unknown): number {
  if (typeof value !== "string" || value.trim().length === 0) return 0;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

function parseTagList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim())
      .filter((item) => item.length > 0)
      .map((item) => (item.startsWith("#") ? item : `#${item}`));
  }
  if (typeof value === "string" && value.trim().length > 0) {
    return value
      .split(/[,、\s]+/)
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .map((item) => (item.startsWith("#") ? item : `#${item}`));
  }
  return [];
}

function getSeriesTags(series: SeriesRow): string[] {
  const candidates = [series["tags"], series["tag_list"], series["tagList"]];
  for (const candidate of candidates) {
    const parsed = parseTagList(candidate);
    if (parsed.length > 0) return parsed;
  }
  return [];
}

function getEpisodeSeriesId(episode: EpisodeRow): string {
  const row = episode as Record<string, unknown>;
  return pickText(row["series_id"], row["seriesId"]);
}

function readEffectSettings(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object") return value as Record<string, unknown>;
  if (typeof value !== "string" || value.trim().length === 0) return null;
  try {
    const parsed = JSON.parse(value);
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  return null;
}

function isShortStorySeriesForSitemap(series: SeriesRow): boolean {
  const effectSettings = series["effect_settings"] ?? series["effectSettings"];
  if (readPublicDomainMetadata(effectSettings)) return false;
  const settings = readEffectSettings(effectSettings);
  return settings?.storyFormat === "short";
}

const PUBLIC_WORK_SERIES_SELECT = `
  id,
  author_id,
  title,
  description,
  created_at,
  tags,
  effect_settings,
  publication_status,
  genres,
  content_rating,
  content_warnings,
  source_language,
  translation_permission_mode
`;

async function fetchPublicSeriesRows(): Promise<SeriesRow[]> {
  const supabase = createPublicServerClient();
  const PAGE_SIZE = 1000;
  const rows: SeriesRow[] = [];

  async function fetchPage(start: number, selectClause: string) {
    return supabase
      .from("series")
      .select(selectClause)
      .eq("publication_status", "public")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(start, start + PAGE_SIZE - 1);
  }

  for (let start = 0; ; start += PAGE_SIZE) {
    let result = await fetchPage(start, PUBLIC_WORK_SERIES_SELECT);
    if (result.error && isSchemaCompatibilityReadFailure(result.error)) {
      result = await fetchPage(start, "*");
    }
    if (result.error) {
      throw new Error(`series の取得に失敗: ${result.error.message}`);
    }

    const pageRows = (result.data ?? []) as unknown as SeriesRow[];
    rows.push(...pageRows);

    if (pageRows.length < PAGE_SIZE) {
      break;
    }
  }

  // R18-GATE (#259): anon RLS hides public R18 works. Read them through the
  // service role for this shared, viewer-independent list; the per-viewer R18
  // filter (getCachedPublicBaseWorkCards) still decides who sees them. A
  // failed supplement returns [] and leaves R18 works out (fail closed).
  const seenIds = new Set(rows.map((series) => String(series.id ?? "").toLowerCase()));
  const r18Rows = (await fetchR18PublicSeriesRows(PUBLIC_WORK_SERIES_SELECT)) as unknown as SeriesRow[];
  let added = false;
  for (const series of r18Rows) {
    const id = String(series.id ?? "").toLowerCase();
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    rows.push(series);
    added = true;
  }
  if (added) rows.sort(compareSeriesCatalogOrder);

  return rows.filter(
    (series) => getSeriesPublicationStatus(series) === "public"
  );
}

/** created_at descending, then id ascending (the anon query's order). */
function compareSeriesCatalogOrder(a: SeriesRow, b: SeriesRow): number {
  const aTime = Date.parse(String(a.created_at ?? "")) || 0;
  const bTime = Date.parse(String(b.created_at ?? "")) || 0;
  if (aTime !== bTime) return bTime - aTime;
  const aId = String(a.id ?? "");
  const bId = String(b.id ?? "");
  return aId < bId ? -1 : aId > bId ? 1 : 0;
}

async function fetchEpisodesBySeriesIds(seriesIds: string[]): Promise<Map<string, EpisodeRow[]>> {
  const supabase = createPublicServerClient();
  if (seriesIds.length === 0) return new Map();

  const PAGE_SIZE = 1000;

  async function fetchPaged(selectClause: string) {
    const rows: EpisodeRow[] = [];

    for (let start = 0; ; start += PAGE_SIZE) {
      const result = await supabase
        .from("episodes")
        .select(selectClause)
        .in("series_id", seriesIds)
        .eq("posting_status", "posted")
        .eq("is_published", true)
        .order("series_id", { ascending: true })
        .order("episode_number", { ascending: true })
        .order("id", { ascending: true })
        .range(start, start + PAGE_SIZE - 1);

      if (result.error) {
        return { rows: [] as EpisodeRow[], error: result.error };
      }

      const pageRows = (result.data ?? []) as unknown as EpisodeRow[];
      rows.push(...pageRows);

      if (pageRows.length < PAGE_SIZE) {
        break;
      }
    }

    return { rows, error: null };
  }

  let fetched = await fetchPaged(PUBLIC_WORK_EPISODE_SELECT);
  if (fetched.error && isSchemaCompatibilityReadFailure(fetched.error)) {
    fetched = await fetchPaged("*");
  }
  if (fetched.error) {
    throw new Error(`episodes の取得に失敗: ${fetched.error.message}`);
  }

  // #216 (KD-4): anon RLS hides per-country restricted works' episodes
  // (D030), yet those works stay public. Add their posted, published episodes
  // read through the service role with the same conditions (see
  // restrictedWorkPublicReads.server.ts). Anon never returns these rows, so
  // nothing is counted twice; ids are de-duplicated anyway.
  const episodes = [...fetched.rows];
  const seenEpisodeIds = new Set(episodes.map((episode) => String(episode.id)));
  for (const row of await fetchRestrictedPublicEpisodes(seriesIds, PUBLIC_WORK_EPISODE_SELECT)) {
    const episode = row as unknown as EpisodeRow;
    if (seenEpisodeIds.has(String(episode.id))) continue;
    seenEpisodeIds.add(String(episode.id));
    episodes.push(episode);
  }
  const grouped = new Map<string, EpisodeRow[]>();
  for (const episode of episodes) {
    const seriesId = getEpisodeSeriesId(episode);
    if (!seriesId) continue;
    const current = grouped.get(seriesId) ?? [];
    current.push(episode);
    grouped.set(seriesId, current);
  }
  for (const [seriesId, list] of grouped.entries()) {
    grouped.set(seriesId, sortEpisodes(list));
  }
  return grouped;
}

function isMissingEpisodeSummaryView(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as Record<string, unknown>;
  const code = typeof record.code === "string" ? record.code : "";
  const message = typeof record.message === "string" ? record.message : "";
  return (
    (code === "PGRST205" || code === "42P01") &&
    message.includes("public_episode_work_summaries")
  );
}

function summarizeLegacyEpisodes(
  episodesBySeriesId: Map<string, EpisodeRow[]>
): Map<string, PublicEpisodeWorkSummary> {
  const summaries = new Map<string, PublicEpisodeWorkSummary>();
  for (const [seriesId, episodes] of episodesBySeriesId) {
    if (episodes.length === 0) continue;
    const first = episodes[0];
    const latest = episodes[episodes.length - 1];
    summaries.set(seriesId, {
      series_id: seriesId,
      episode_count: episodes.length,
      first_episode_id: first.id,
      first_episode_number: getEpisodeNumber(first),
      first_posted_at: getEpisodePostedAtValue(first) || null,
      latest_posted_at: getEpisodePostedAtValue(latest) || null,
      public_episode_numbers: episodes.map(getEpisodeNumber).filter((n) => n > 0),
    });
  }
  return summaries;
}

const SUMMARY_ID_FILTER_LIMIT = 100;

async function fetchPublicEpisodeSummariesBySeriesIds(
  seriesIds: string[]
): Promise<Map<string, PublicEpisodeWorkSummary>> {
  if (seriesIds.length === 0) return new Map();
  // Service role: per-country restricted works (D030) hide their episode rows
  // from anon through RLS, but they stay public and must keep their catalog
  // card. The view itself returns only posted, published episodes of public
  // series and no body text. No `.in(series_id)` filter: the view is already
  // limited to public works, and a long id list would hit the URL length
  // limit as the catalog grows (#141); ids are intersected below. Small sets
  // still use `.in()` (see SUMMARY_ID_FILTER_LIMIT).
  const supabase = createAdminClient();
  const wanted = new Set(seriesIds);
  const PAGE_SIZE = 1000;
  const summaries = new Map<string, PublicEpisodeWorkSummary>();

  // A small id set (a single Work page, an author's shelf) keeps the id
  // filter so it does not aggregate the whole catalog.
  const filterByIds = seriesIds.length <= SUMMARY_ID_FILTER_LIMIT;

  for (let start = 0; ; start += PAGE_SIZE) {
    let query = supabase
      .from("public_episode_work_summaries")
      .select(
        "series_id, episode_count, first_episode_id, first_episode_number, first_posted_at, latest_posted_at, public_episode_numbers"
      );
    if (filterByIds) query = query.in("series_id", seriesIds);
    const { data, error } = await query
      .order("series_id", { ascending: true })
      .range(start, start + PAGE_SIZE - 1);

    if (error) {
      // Preview / rollout environments may not have the approved migration yet.
      // Do not fall back on transient DB timeouts or permission failures.
      if (start === 0 && isMissingEpisodeSummaryView(error)) {
        return summarizeLegacyEpisodes(await fetchEpisodesBySeriesIds(seriesIds));
      }
      throw new Error(`public episode summaries の取得に失敗: ${error.message}`);
    }

    const rows = (data ?? []) as PublicEpisodeWorkSummary[];
    for (const summary of rows) {
      if (wanted.has(summary.series_id)) {
        summaries.set(summary.series_id, summary);
      }
    }
    if (rows.length < PAGE_SIZE) break;
  }

  return summaries;
}

async function fetchAuthorAccountMap(authorIds: string[]): Promise<Map<string, PublicAuthorAccount>> {
  if (authorIds.length === 0) return new Map();

  const adminSupabase = createAdminClient();
  const { data, error } = await adminSupabase
    .from("users")
    .select("id, display_name")
    .in("id", authorIds);

  if (error) {
    console.warn("[public-works] author profiles unavailable", error.message);
    return new Map();
  }

  return new Map(
    ((data ?? []) as Array<{ id: string; display_name?: string | null }>)
      .map((row) => [
        row.id,
        { displayName: pickPublicAuthorName(row.display_name) },
      ] as const)
  );
}

function makePublicBaseWorkCard(
  series: SeriesRow,
  episodeSummary: PublicEpisodeWorkSummary | undefined,
  authorAccountMap: Map<string, PublicAuthorAccount>,
  legacyAttributionAuthorIds: ReadonlySet<string>
): PublicBaseWorkCard | null {

  if (!episodeSummary || episodeSummary.episode_count === 0) return null;
  // The public catalog uses canonical source language only. Never infer
  // a new public work's language from its title, summary or episode body.
  const canonicalSourceLanguage = readCanonicalSeriesSourceLanguage(series);
  if (!canonicalSourceLanguage) return null;
  const authorId = pickText(series.author_id, series["user_id"], series["userId"]) || null;
  const authorAccount = authorId ? authorAccountMap.get(authorId) : undefined;
  const publicDomain = readPublicDomainMetadata(
    series["effect_settings"] ?? series["effectSettings"]
  );
  // Legacy official works: recorded original author without a rights check
  // (owner decision 2026-11-15 「原作者だけ先に表示」). Only for authors the
  // caller confirmed as the official account. Rights fields below stay
  // Public Domain only.
  const originalAuthorName = resolveOriginalAuthorName({
    publicDomainOriginalAuthor: publicDomain?.originalAuthor,
    legacyAttribution:
      !publicDomain && authorId && legacyAttributionAuthorIds.has(authorId)
        ? readLegacyAttribution(series["effect_settings"] ?? series["effectSettings"])
        : null,
  });
  const latestPostedRaw = episodeSummary.latest_posted_at;
  const firstPostedRaw = episodeSummary.first_posted_at;
  const latestPostedAtValue = latestPostedRaw ? new Date(latestPostedRaw).getTime() : 0;
  const firstPostedAtValue = firstPostedRaw ? new Date(firstPostedRaw).getTime() : 0;
  const createdAtValue = toTimeValue(series["created_at"]);
  const contentRating = getSeriesContentRating(series);
  const title = pickText(series.title) || "無題";
  const summary = getSeriesSummary(series) || "あらすじはまだ登録されていません。";

  return {
    seriesId: series.id,
    title,
    originalTitle: publicDomain?.originalTitle ?? null,
    summary,
    authorName: originalAuthorName || authorAccount?.displayName || "作者名未設定",
    authorId: originalAuthorName ? null : authorId,
    episodeCount: episodeSummary.episode_count,
    firstEpisodeNumber: episodeSummary.first_episode_number,
    latestPostedLabel: formatDate(latestPostedRaw),
    latestPostedAtValue,
    earliestPublicAtValue: firstPostedAtValue > 0 ? firstPostedAtValue : createdAtValue,
    createdAtValue,
    contentRating,
    contentLanguage: sourceLanguageToContentLanguage(canonicalSourceLanguage),
    sourceLanguage: canonicalSourceLanguage,
    translationEligible: isSeriesTranslationEligible(series),
    isShortStory: isShortStorySeriesForSitemap(series),
    publicEpisodeNumbers: episodeSummary.public_episode_numbers,
    publicDomainRightsChecked: publicDomain?.rightsChecked === true,
    originalAuthorAttributed: Boolean(originalAuthorName),
    publicDomainSourceProvider: publicDomain?.sourceProvider ?? null,
    publicDomainSourceUrl: publicDomain?.sourceUrl ?? null,
    publicDomainFirstPublicationYear: publicDomain?.firstPublicationYear ?? null,
    tags: withSystemContentRatingTag(getSeriesTags(series), contentRating),
    genres: getSeriesGenres(series),
  } satisfies PublicBaseWorkCard;
}

/**
 * Author ids whose legacy attribution may be shown: authors of series that
 * carry an effect_settings.legacyAttribution record AND are the official
 * account (grant-side check, fails closed). Usually zero or one lookup.
 */
async function fetchLegacyAttributionAuthorIds(seriesRows: SeriesRow[]): Promise<Set<string>> {
  const candidates = new Set<string>();
  for (const series of seriesRows) {
    if (readPublicDomainMetadata(series["effect_settings"] ?? series["effectSettings"])) continue;
    if (!readLegacyAttribution(series["effect_settings"] ?? series["effectSettings"])) continue;
    const authorId = pickText(series.author_id, series["user_id"], series["userId"]);
    if (authorId) candidates.add(authorId);
  }
  const granted = new Set<string>();
  await Promise.all(
    Array.from(candidates).map(async (authorId) => {
      if (await isOfficialAuthorAccountForGrant(authorId)) granted.add(authorId);
    })
  );
  return granted;
}

async function buildPublicBaseWorkCards(): Promise<PublicBaseWorkCard[]> {
  const publicSeries = await fetchPublicSeriesRows();
  if (publicSeries.length === 0) return [];

  const authorIds = Array.from(
    new Set(
      publicSeries
        .map((series) => pickText(series.author_id, series["user_id"], series["userId"]))
        .filter((value): value is string => !!value)
    )
  );

  const [authorAccountMap, summariesBySeriesId, legacyAttributionAuthorIds] = await Promise.all([
    fetchAuthorAccountMap(authorIds),
    fetchPublicEpisodeSummariesBySeriesIds(publicSeries.map((series) => series.id)),
    fetchLegacyAttributionAuthorIds(publicSeries),
  ]);

  return publicSeries
    .map((series) => makePublicBaseWorkCard(series, summariesBySeriesId.get(series.id), authorAccountMap, legacyAttributionAuthorIds))
    .filter((card): card is NonNullable<typeof card> => card !== null)
    .sort((a, b) => {
      if (b.latestPostedAtValue !== a.latestPostedAtValue) return b.latestPostedAtValue - a.latestPostedAtValue;
      return b.createdAtValue - a.createdAtValue;
    });
}


/**
 * A single-work metadata lookup. Unlike the list/Search catalog, this
 * must not revalidate every public work just to render a localized Work
 * title. It is intentionally UNcached: withdrawals must fail closed
 * immediately and no stale card may identify an unpublished work.
 *
 * Keep the same canonical card mapping and viewer R18/source-language
 * decisions as getCachedPublicBaseWorkCards({ ignoreContentLanguageFilter: true,
 * prioritizeForUiLocale: false }).
 */
export async function getPublicWorkMetadataCardById(seriesId: string): Promise<PublicBaseWorkCard | null> {
  const supabase = createPublicServerClient();
  const fetchSeries = (selectClause: string) =>
    supabase
      .from("series")
      .select(selectClause)
      .eq("id", seriesId)
      .eq("publication_status", "public")
      .maybeSingle();

  let result = await fetchSeries(PUBLIC_WORK_SERIES_SELECT);
  if (result.error && isSchemaCompatibilityReadFailure(result.error)) {
    result = await fetchSeries("*");
  }
  if (result.error) {
    throw new Error(`public work metadata lookup failed: ${result.error.message}`);
  }
  let seriesData = result.data as unknown;
  if (!seriesData) {
    // R18-GATE (#259): anon cannot read a public R18 work. Look it up through
    // the service role (public R18 rows only); the viewer's R18 preference
    // below still decides whether it is shown.
    const [r18Series] = await fetchR18PublicSeriesRows(PUBLIC_WORK_SERIES_SELECT, [seriesId]);
    seriesData = r18Series ?? null;
  }
  if (!seriesData) return null;

  const series = seriesData as unknown as SeriesRow;
  if (getSeriesPublicationStatus(series) !== "public") return null;
  if (!readCanonicalSeriesSourceLanguage(series)) return null;

  const viewer = await getCurrentR18ViewerPreference();
  if (!viewer.showR18Content && getSeriesContentRating(series) === "r18") return null;

  const authorId = pickText(series.author_id, series["user_id"], series["userId"]);
  const [summaries, authors, legacyAttributionAuthorIds] = await Promise.all([
    fetchPublicEpisodeSummariesBySeriesIds([seriesId]),
    fetchAuthorAccountMap(authorId ? [authorId] : []),
    fetchLegacyAttributionAuthorIds([series]),
  ]);
  if (!summaries.has(seriesId)) return null;
  const work = makePublicBaseWorkCard(series, summaries.get(seriesId), authors, legacyAttributionAuthorIds);
  if (!work) return null;

  const searchFilters = getPublicSearchLanguageFilters();
  if (
    searchFilters?.sourceLanguages.length &&
    !matchesPublicWorkLanguageFilters({
      work,
      sourceLanguages: searchFilters.sourceLanguages,
    })
  ) {
    return null;
  }

  return work;
}

const getCachedPublicBaseWorkCardsInternal = unstable_cache(
  buildPublicBaseWorkCards,
  ["public-base-work-cards-v12-canonical-source-language"],
  { revalidate: 60, tags: ["public-base-work-cards"] }
);

function prioritizeForLocale(cards: PublicBaseWorkCard[], locale: "ja" | "en" | "ko"): PublicBaseWorkCard[] {
  return cards
    .map((card, index) => ({ card, index }))
    .sort((a, b) => {
      const aPriority = a.card.contentLanguage === locale ? 0 : 1;
      const bPriority = b.card.contentLanguage === locale ? 0 : 1;
      if (aPriority !== bPriority) return aPriority - bPriority;
      return a.index - b.index;
    })
    .map(({ card }) => card);
}

export async function getCachedPublicBaseWorkCards(options?: {
  visibility?: PublicWorkVisibility;
  ignoreContentLanguageFilter?: boolean;
  ignorePublicSearchLanguageFilter?: boolean;
  prioritizeForUiLocale?: boolean;
}): Promise<PublicBaseWorkCard[]> {
  const cards = await getCachedPublicBaseWorkCardsInternal();
  const visibility = options?.visibility ?? "viewer";

  if (visibility === "all") return cards;
  if (visibility === "general") return cards.filter((card) => card.contentRating !== "r18");

  const preference = await getCurrentR18ViewerPreference();
  let visibleCards = preference.showR18Content
    ? cards
    : cards.filter((card) => card.contentRating !== "r18");

  const requestHeaders = await headers();
  const headerLocale = requestHeaders.get(UI_LOCALE_HEADER);
  const locale = isUiLocale(headerLocale) ? headerLocale : DEFAULT_UI_LOCALE;

  if (!options?.ignoreContentLanguageFilter) {
    const selectedLanguages = parseContentLanguageList(
      requestHeaders.get(CONTENT_LANGUAGE_FILTER_HEADER)
    );
    if (selectedLanguages.length > 0) {
      const selectedSet = new Set(selectedLanguages);
      visibleCards = visibleCards.filter((card) => selectedSet.has(card.contentLanguage));
    }
  }

  const searchLanguageFilters = getPublicSearchLanguageFilters();
  if (
    !options?.ignorePublicSearchLanguageFilter &&
    searchLanguageFilters?.sourceLanguages.length
  ) {
    visibleCards = visibleCards.filter((work) =>
      matchesPublicWorkLanguageFilters({
        work,
        sourceLanguages: searchLanguageFilters.sourceLanguages,
      })
    );
  }

  return options?.prioritizeForUiLocale === false
    ? visibleCards
    : prioritizeForLocale(visibleCards, locale);
}

type RecordingAggregateRow = Record<string, unknown> & {
  id?: string | null;
  series_id?: string | null;
  seriesId?: string | null;
  like_count?: number | null;
  likes_count?: number | null;
  play_count?: number | null;
  plays_count?: number | null;
  is_public?: boolean | null;
  public?: boolean | null;
  reader_id?: string | null;
  reader_user_id?: string | null;
  reader_name?: string | null;
  audio_storage_path?: string | null;
  voice_model_id?: string | null;
};

export type PublicRecordingAggregate = {
  seriesId: string;
  totalRecordingLikes: number;
  totalRecordingPlays: number;
  totalRecordingCount: number;
};

const PUBLIC_WORK_EPISODE_SELECT = `
  id,
  series_id,
  episode_number,
  posted_at
`;


function isEmailLike(value: unknown): boolean {
  if (typeof value !== "string") return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

function pickPublicAuthorName(...values: unknown[]): string {
  for (const value of values) {
    const text = pickText(value);
    if (!text) continue;
    if (isEmailLike(text)) continue;
    return text;
  }
  return "";
}

function getRecordingLikes(recording: RecordingAggregateRow): number {
  const raw = recording.like_count ?? recording.likes_count ?? 0;
  if (typeof raw === "number") return raw;
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getRecordingPlays(recording: RecordingAggregateRow): number {
  const raw = recording.play_count ?? recording.plays_count ?? 0;
  if (typeof raw === "number") return raw;
  const parsed = Number(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function getRecordingSeriesId(recording: RecordingAggregateRow): string {
  return pickText(recording.series_id, recording.seriesId);
}

function normalizeSeriesIds(seriesIds?: string[]): string[] {
  return Array.from(
    new Set((seriesIds ?? []).map((value) => value.trim()).filter((value) => value.length > 0))
  ).sort((left, right) => left.localeCompare(right));
}

const PUBLIC_HUMAN_RECORDING_PAGE_SIZE = 1000;

const RESTRICTED_RECORDING_AGGREGATE_SELECT = `${PUBLIC_RECORDING_AGGREGATE_SELECT.trimEnd()},
  episode_id
`;

/**
 * #216 (KD-4): public recordings of per-country restricted works (D030),
 * which anon RLS hides although the works stay public. Read through the
 * service role ONLY for those works, with recordings_select_public_visible
 * written out in the query and re-checked in code, under the same read
 * deadline as the anon read. A failure leaves them out (the previous
 * behaviour) instead of failing the catalog.
 */
async function fetchRestrictedRecordingAggregateRows(
  normalizedSeriesIds: string[]
): Promise<RecordingAggregateRow[]> {
  // Never throws: a failure returns no supplement (logged there).
  const rows = await fetchRestrictedPublicRecordings(
    normalizedSeriesIds.length > 0 ? normalizedSeriesIds : null,
    RESTRICTED_RECORDING_AGGREGATE_SELECT,
    { humanOnly: true }
  );
  return rows as unknown as RecordingAggregateRow[];
}

async function buildPublicRecordingAggregates(seriesIds?: string[]): Promise<PublicRecordingAggregate[]> {
  // Public aggregates are read with the anon client (#137): RLS
  // `recordings_select_public_visible` returns only public recordings on
  // posted, published episodes of public series, so this fails closed and
  // shares the public read deadline. The service role is used only for the
  // per-country restricted works anon cannot see (#216), with the same
  // conditions written out (fetchRestrictedRecordingAggregateRows).
  const supabase = createPublicServerClient();
  const normalizedSeriesIds = normalizeSeriesIds(seriesIds);
  const wantedSeriesIds =
    normalizedSeriesIds.length > 0 ? new Set(normalizedSeriesIds) : null;
  const data: RecordingAggregateRow[] = [];

  // isPublishedHumanRecording requires is_public=true and no voice_model_id.
  // Push both *necessary* conditions into SQL, but retain the complete
  // audio-path/reader provenance check below. Production has UUID
  // voice_model_id, so NULL cannot conceal an empty-string model ID.
  async function fetchPage(start: number, selectClause: string) {
    let query = supabase
      .from("recordings")
      .select(selectClause)
      .eq("is_public", true)
      .is("voice_model_id", null);
    // A long id list would hit the URL length limit as the catalog grows
    // (#141, >1000 works). Small sets keep the filter; large sets read the
    // RLS-limited public rows and are intersected below.
    if (normalizedSeriesIds.length > 0 && normalizedSeriesIds.length <= SUMMARY_ID_FILTER_LIMIT) {
      query = query.in("series_id", normalizedSeriesIds);
    }
    return query
      .order("id", { ascending: true })
      .range(start, start + PUBLIC_HUMAN_RECORDING_PAGE_SIZE - 1);
  }

  for (let start = 0; ; start += PUBLIC_HUMAN_RECORDING_PAGE_SIZE) {
    let result = await fetchPage(start, PUBLIC_RECORDING_AGGREGATE_SELECT);
    if (result.error && isSchemaCompatibilityReadFailure(result.error)) {
      result = await fetchPage(start, "*");
    }
    if (result.error) {
      throw new Error(`recordings の取得に失敗: ${result.error.message}`);
    }

    const pageRows = (result.data ?? []) as unknown as RecordingAggregateRow[];
    data.push(...pageRows);
    if (pageRows.length < PUBLIC_HUMAN_RECORDING_PAGE_SIZE) {
      break;
    }
  }

  const seenRecordingIds = new Set(data.map((row) => String(row.id ?? "")));
  for (const row of await fetchRestrictedRecordingAggregateRows(normalizedSeriesIds)) {
    const id = String(row.id ?? "");
    if (!id || seenRecordingIds.has(id)) continue;
    seenRecordingIds.add(id);
    data.push(row);
  }

  const aggregateMap = new Map<
    string,
    { totalRecordingLikes: number; totalRecordingPlays: number; totalRecordingCount: number }
  >();

  for (const rawRecording of data) {
    if (!isPublishedHumanRecording(rawRecording)) continue;
    const seriesId = getRecordingSeriesId(rawRecording);
    if (!seriesId) continue;
    if (wantedSeriesIds && !wantedSeriesIds.has(seriesId)) continue;

    const current = aggregateMap.get(seriesId) ?? {
      totalRecordingLikes: 0,
      totalRecordingPlays: 0,
      totalRecordingCount: 0,
    };
    current.totalRecordingLikes += getRecordingLikes(rawRecording);
    current.totalRecordingPlays += getRecordingPlays(rawRecording);
    current.totalRecordingCount += 1;
    aggregateMap.set(seriesId, current);
  }

  return Array.from(aggregateMap.entries()).map(([seriesId, aggregate]) => ({
    seriesId,
    totalRecordingLikes: aggregate.totalRecordingLikes,
    totalRecordingPlays: aggregate.totalRecordingPlays,
    totalRecordingCount: aggregate.totalRecordingCount,
  }));
}

const getCachedPublicRecordingAggregatesInternal = unstable_cache(
  async (seriesIdsKey: string) => {
    const seriesIds = seriesIdsKey.trim().length > 0
      ? seriesIdsKey.split(",").map((value) => value.trim()).filter((value) => value.length > 0)
      : [];
    return buildPublicRecordingAggregates(seriesIds);
  },
  ["public-recording-aggregates-human-filtered-paged-v2"],
  { revalidate: 60 }
);

export async function getCachedPublicRecordingAggregates(
  seriesIds?: string[]
): Promise<PublicRecordingAggregate[]> {
  const normalizedSeriesIds = normalizeSeriesIds(seriesIds);
  return getCachedPublicRecordingAggregatesInternal(normalizedSeriesIds.join(","));
}
