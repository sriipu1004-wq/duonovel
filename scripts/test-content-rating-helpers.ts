import assert from "node:assert/strict";
import {
  getSeriesContentRating,
  getSeriesContentWarningLocks,
  getSeriesContentWarnings,
  hasSeriesContentWarning,
  isR18Series,
  normalizeSeriesContentRating,
  normalizeSeriesContentWarnings,
  withSystemContentRatingTag,
  withSystemContentWarningTags,
} from "../src/lib/contentRating";

// Characterization test: pins current behavior only (leftover common work 2).
// isR18Series / getSeriesContentRating are used by other tests; this one calls
// the remaining helpers by name.

// normalizeSeriesContentRating: only the exact "r18" is R18.
assert.equal(normalizeSeriesContentRating("r18"), "r18");
for (const value of ["R18", " r18", "general", null, undefined, 18]) {
  assert.equal(normalizeSeriesContentRating(value), "general");
}

// normalizeSeriesContentWarnings: known values only, deduplicated, order kept.
assert.deepEqual(normalizeSeriesContentWarnings(["violence", " sexual_r18 ", "violence", "gore"]), [
  "violence",
  "sexual_r18",
]);
assert.deepEqual(normalizeSeriesContentWarnings("sexual_r18、violence\nviolence"), ["sexual_r18", "violence"]);
assert.deepEqual(normalizeSeriesContentWarnings("Violence"), []);
assert.deepEqual(normalizeSeriesContentWarnings(null), []);
assert.deepEqual(normalizeSeriesContentWarnings({ violence: true }), []);

// getSeriesContentWarnings: an R18 rating adds sexual_r18 at the front.
assert.deepEqual(getSeriesContentWarnings(null), []);
assert.deepEqual(getSeriesContentWarnings("r18"), []);
assert.deepEqual(getSeriesContentWarnings({ content_rating: "r18", content_warnings: ["violence"] }), [
  "sexual_r18",
  "violence",
]);
assert.deepEqual(getSeriesContentWarnings({ contentRating: "r18" }), ["sexual_r18"]);
assert.deepEqual(getSeriesContentWarnings({ content_rating: "r18", content_warnings: ["violence", "sexual_r18"] }), [
  "violence",
  "sexual_r18",
]);
// snake_case wins over camelCase when present.
assert.deepEqual(getSeriesContentWarnings({ content_warnings: [], contentWarnings: ["violence"] }), []);
assert.deepEqual(getSeriesContentWarnings({ contentWarnings: ["violence"] }), ["violence"]);

// A sexual_r18 warning alone makes the series R18 even with a general rating.
assert.equal(getSeriesContentRating({ content_rating: "general", content_warnings: ["sexual_r18"] }), "r18");
assert.equal(isR18Series({ content_warnings: "violence" }), false);
assert.equal(hasSeriesContentWarning({ content_rating: "r18" }, "sexual_r18"), true);
assert.equal(hasSeriesContentWarning({ content_rating: "r18" }, "violence"), false);

// getSeriesContentWarningLocks: locks only count for warnings that are set.
assert.deepEqual(getSeriesContentWarningLocks(null), []);
assert.deepEqual(
  getSeriesContentWarningLocks({ content_warnings: ["violence"], content_warning_locks: ["violence", "sexual_r18"] }),
  ["violence"],
);
assert.deepEqual(
  getSeriesContentWarningLocks({ content_rating: "r18", contentWarningLocks: "sexual_r18" }),
  ["sexual_r18"],
);

// withSystemContentWarningTags: system tags first; old system tags removed in any spelling.
assert.deepEqual(
  withSystemContentWarningTags(["ファンタジー", "#R18", " r 18 ", "##暴力描写あり", "R-18"], ["violence"]),
  ["#暴力描写あり", "ファンタジー", "R-18"],
);
assert.deepEqual(withSystemContentWarningTags(["a"], ["sexual_r18", "violence"]), ["#R18", "#暴力描写あり", "a"]);
assert.deepEqual(withSystemContentWarningTags(["a"], [], "r18"), ["#R18", "a"]);
assert.deepEqual(withSystemContentWarningTags(["#r18"], []), []);
// The input array is not changed.
const tags = ["#R18", "b"];
withSystemContentWarningTags(tags, []);
assert.deepEqual(tags, ["#R18", "b"]);

// withSystemContentRatingTag: an R18 rating implies the sexual_r18 tag.
assert.deepEqual(withSystemContentRatingTag(["a"], "r18"), ["#R18", "a"]);
assert.deepEqual(withSystemContentRatingTag(["a", "#R18"], "general"), ["a"]);
assert.deepEqual(withSystemContentRatingTag(["a"], "general", ["violence"]), ["#暴力描写あり", "a"]);
// A general rating with a sexual_r18 warning still gets #R18.
assert.deepEqual(withSystemContentRatingTag([], "general", ["sexual_r18"]), ["#R18"]);

console.log("content-rating-helpers: PASS");
