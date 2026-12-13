import "server-only";

import { getSeriesContentRating } from "@/lib/contentRating";
import { createAdminPublicReadClient } from "@/lib/supabase/admin";
import { isSeriesPublic } from "@/lib/rights/rlsVisibility";

// Public catalog reads for R18 works (R18-GATE, Issue #259).
//
// The public catalog (src/lib/publicWorks.ts) is read with the anon client and
// cached once for every viewer; each request then drops R18 cards unless the
// viewer enabled R18 (getCurrentR18ViewerPreference). The R18-GATE migration
// makes R18 series, and through them their episodes and recordings, invisible
// to anon. These helpers read ONLY the public R18 works through the service
// role so the shared cache keeps them, exactly as anon returned them before
// the gate. The per-viewer filter stays the only thing that shows them.
//
// R18 = content_rating = 'r18' or content_warnings has 'sexual_r18' (the
// migration's rule and src/lib/contentRating.ts). Rows are re-checked in code
// with getSeriesContentRating and isSeriesPublic, so this never returns a
// general or non-public work.
//
// Every read shares the anon catalog read deadline
// (createAdminPublicReadClient). A failure returns no supplement, logged, so
// R18 works are left out (fail closed) instead of failing the catalog.

type RawRow = Record<string, unknown>;

const ID_CHUNK = 100;
const PAGE_SIZE = 1000;
const R18_FILTER = "content_rating.eq.r18,content_warnings.cs.{sexual_r18}";

function lower(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

const RECHECK_COLUMNS = ["publication_status", "content_rating", "content_warnings"];

/** Adds the re-check columns the caller did not select (never twice). */
export function withRecheckColumns(selectClause: string): string {
  const columns = selectClause
    .split(",")
    .map((column) => column.trim())
    .filter(Boolean);
  if (columns.includes("*")) return "*";
  for (const column of RECHECK_COLUMNS) {
    if (!columns.includes(column)) columns.push(column);
  }
  return columns.join(", ");
}

function isPublicR18Series(row: RawRow): boolean {
  return isSeriesPublic(row) && getSeriesContentRating(row) === "r18";
}

async function readR18PublicSeriesRows(
  selectClause: string,
  seriesIds: string[] | null
): Promise<RawRow[]> {
  const admin = createAdminPublicReadClient();
  // The re-check needs these columns whatever the caller selected.
  const select = withRecheckColumns(selectClause);
  const idChunks: Array<string[] | null> = [];
  if (seriesIds) {
    const ids = Array.from(new Set(seriesIds.map(lower).filter(Boolean))).sort();
    for (let i = 0; i < ids.length; i += ID_CHUNK) idChunks.push(ids.slice(i, i + ID_CHUNK));
    if (idChunks.length === 0) return [];
  } else {
    idChunks.push(null);
  }

  const rows: RawRow[] = [];
  for (const ids of idChunks) {
    for (let start = 0; ; start += PAGE_SIZE) {
      let query = admin
        .from("series")
        .select(select)
        .eq("publication_status", "public")
        .or(R18_FILTER);
      if (ids) query = query.in("id", ids);
      const { data, error } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(start, start + PAGE_SIZE - 1);
      if (error) throw new Error(`r18 series の取得に失敗: ${error.message}`);
      const page = (data ?? []) as unknown as RawRow[];
      for (const row of page) {
        if (isPublicR18Series(row)) rows.push(row);
      }
      if (page.length < PAGE_SIZE) break;
    }
  }
  return rows;
}

function logSupplementFailure(kind: "series" | "ids", error: unknown): void {
  // A fixed label and the error class only; no ids, URLs or messages.
  console.warn("[r18-work-public-reads] supplement skipped", {
    kind,
    error: error instanceof Error ? error.name : "unknown",
  });
}

/**
 * Public R18 series rows (all of them when `seriesIds` is null), read through
 * the service role and re-checked in code. Never throws: a failure returns []
 * and is logged.
 */
export async function fetchR18PublicSeriesRows(
  selectClause: string,
  seriesIds: string[] | null = null
): Promise<RawRow[]> {
  try {
    return await readR18PublicSeriesRows(selectClause, seriesIds);
  } catch (error) {
    logSupplementFailure("series", error);
    return [];
  }
}

/**
 * Lowercase ids of the public R18 works, limited to `wanted` when given.
 * Never throws: a failure returns [] and is logged.
 */
export async function listR18PublicSeriesIds(wanted?: Iterable<string> | null): Promise<string[]> {
  try {
    // One paged read of every public R18 id, then filter in memory (like
    // listRestrictedSeriesIds), so a long `wanted` list (the whole catalog)
    // never turns into one sequential request per id chunk.
    const wantedSet = wanted ? new Set(Array.from(wanted, lower).filter(Boolean)) : null;
    if (wantedSet && wantedSet.size === 0) return [];
    const rows = await readR18PublicSeriesRows("id", null);
    const ids = rows
      .map((row) => lower(row.id))
      .filter((id) => id && (!wantedSet || wantedSet.has(id)));
    return Array.from(new Set(ids)).sort();
  } catch (error) {
    logSupplementFailure("ids", error);
    return [];
  }
}
