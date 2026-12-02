import assert from "node:assert/strict";
import {
  canonicalizeGenreLabel,
  canonicalizeGenreList,
  getKnownGenreOptions,
  localizeGenreLabel,
  localizeGenreList,
} from "../src/i18n/genreLabels";

// Characterization test: pins current behavior only (leftover common work 2).

// Canonical, any locale label and aliases map to the Japanese canonical name.
assert.equal(canonicalizeGenreLabel("恋愛"), "恋愛");
assert.equal(canonicalizeGenreLabel("Romance"), "恋愛");
assert.equal(canonicalizeGenreLabel("romance"), "恋愛"); // case-insensitive
assert.equal(canonicalizeGenreLabel("  로맨스 "), "恋愛");
assert.equal(canonicalizeGenreLabel("History"), "歴史");
assert.equal(canonicalizeGenreLabel("Children  literature"), "児童文学"); // inner spaces collapsed
assert.equal(canonicalizeGenreLabel("시"), "詩歌");
// Unknown genres are kept, only trimmed and space-collapsed (case kept).
assert.equal(canonicalizeGenreLabel("  Cyber   Punk "), "Cyber Punk");
assert.equal(canonicalizeGenreLabel(""), "");
// No "#" stripping for genres (unlike tags).
assert.equal(canonicalizeGenreLabel("#恋愛"), "#恋愛");

assert.equal(localizeGenreLabel("恋愛", "en"), "Romance");
assert.equal(localizeGenreLabel("Romance", "ko"), "로맨스");
assert.equal(localizeGenreLabel("Essay", "en"), "Essays & criticism");
assert.equal(localizeGenreLabel("Cyber Punk", "ja"), "Cyber Punk");

// Lists: canonicalized, empty dropped, duplicates (after canonicalization) removed.
assert.deepEqual(
  canonicalizeGenreList(["Romance", "恋愛", " ", "Mystery", "unknown", "UNKNOWN"]),
  ["恋愛", "ミステリー", "unknown"]
);
assert.deepEqual(localizeGenreList(["恋愛", "x"], "en"), ["Romance", "x"]);

const options = getKnownGenreOptions("en");
assert.equal(options.length, 15);
assert.deepEqual(options[0], { canonical: "文芸", label: "Literary fiction" });
assert.deepEqual(options[options.length - 1], { canonical: "その他", label: "Other" });

console.log("genre-labels: PASS");
