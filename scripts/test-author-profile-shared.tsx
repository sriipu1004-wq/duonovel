import assert from "node:assert/strict";
import {
  buildAuthorPageHref,
  buildReadHref,
  buildWorksHref,
  getProfileSeriesSummary,
  resolveAuthorBio,
  resolveAuthorName,
  resolveAuthorNoteUrl,
  resolveAuthorXUrl,
  type SeriesRow,
  type UserRow,
} from "../src/features/authorProfile/authorProfileShared";

// Characterization test: pins current behavior only (leftover common work 2).
// The Supabase fetch helpers and the React components are not covered here.

// --- hrefs: only the author id is URL-encoded ---
assert.equal(buildAuthorPageHref("a b/c"), "/authors/a%20b%2Fc");
assert.equal(buildWorksHref("s-1"), "/works/s-1");
assert.equal(buildWorksHref("a b"), "/works/a b");
assert.equal(buildReadHref("s-1", 3), "/read/s-1/3");

// --- resolveAuthorName: first non-empty, non-email name in a fixed order ---
const user = (fields: Record<string, unknown>) => fields as UserRow;
assert.equal(resolveAuthorName(null), "作者名未設定");
assert.equal(resolveAuthorName(undefined, "  "), "作者名未設定");
assert.equal(
  resolveAuthorName(user({ display_name: "表示", pen_name: "筆名", username: "u", name: "n" })),
  "表示"
);
assert.equal(resolveAuthorName(user({ display_name: "  ", pen_name: "筆名" })), "筆名");
assert.equal(resolveAuthorName(user({ username: "u", name: "n" })), "u");
// E-mail-like values are skipped, also as the fallback.
assert.equal(
  resolveAuthorName(user({ display_name: "someone@example.com", name: "名前" })),
  "名前"
);
assert.equal(resolveAuthorName(user({ display_name: " a@b.co " }), "x@y.jp"), "作者名未設定");
assert.equal(resolveAuthorName(user({}), "代わり"), "代わり");
// Text that only looks partly like an address is kept.
assert.equal(resolveAuthorName(user({ display_name: "@handle" })), "@handle");
// The chosen value is returned untrimmed.
assert.equal(resolveAuthorName(user({ display_name: " 名前 " })), " 名前 ");
// Non-string values are ignored.
assert.equal(resolveAuthorName(user({ display_name: 5, pen_name: "筆名" })), "筆名");

// --- resolveAuthorBio ---
assert.equal(resolveAuthorBio(null), "自己紹介未記入");
assert.equal(resolveAuthorBio(user({ bio: "", profile: "プロフ", description: "説明" })), "プロフ");
assert.equal(resolveAuthorBio(user({ description: "説明" })), "説明");

// --- external URLs: http(s) only, normalized by URL ---
assert.equal(resolveAuthorXUrl(null), "");
assert.equal(resolveAuthorXUrl(user({ x_url: " https://x.com/abc " })), "https://x.com/abc");
assert.equal(resolveAuthorXUrl(user({ x_url: "", xUrl: "https://X.com" })), "https://x.com/");
assert.equal(resolveAuthorXUrl(user({ x_url: "javascript:alert(1)" })), "");
assert.equal(resolveAuthorXUrl(user({ x_url: "x.com/abc" })), "");
assert.equal(resolveAuthorXUrl(user({ x_url: "ftp://x.com/abc" })), "");
assert.equal(resolveAuthorNoteUrl(user({ note_url: "http://note.com/a b" })), "http://note.com/a%20b");
assert.equal(resolveAuthorNoteUrl(user({ noteUrl: "https://note.com/x" })), "https://note.com/x");
assert.equal(resolveAuthorNoteUrl(user({ x_url: "https://x.com" })), "");

// --- getProfileSeriesSummary ---
const series = (fields: Record<string, unknown>) => fields as SeriesRow;
assert.equal(getProfileSeriesSummary(series({})), "あらすじはまだ登録されていない。");
assert.equal(
  getProfileSeriesSummary(series({ summary: " ", description: "説明", catch_copy: "惹句" })),
  "説明"
);
assert.equal(getProfileSeriesSummary(series({ synopsis: "粗筋", catch_copy: "惹句" })), "粗筋");
assert.equal(getProfileSeriesSummary(series({ body: "本文", catch_copy: "惹句" })), "本文");
assert.equal(getProfileSeriesSummary(series({ catch_copy: "惹句" })), "惹句");

console.log("author profile shared tests passed");
