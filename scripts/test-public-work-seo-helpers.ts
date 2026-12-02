import assert from "node:assert/strict";
import {
  buildReaderHeadline,
  localeRelativePath,
  localizedLanguageName,
  readerBasePath,
} from "../src/lib/seo/publicWorkSeo";

// Characterization test: pins current behavior only (leftover common work 2).
// Other tests cover buildReaderMetadataTitle and the canonical paths; this one
// calls the four helpers they are built from by name.

// buildReaderHeadline
assert.equal(buildReaderHeadline("作品", "第1話"), "作品 第1話");
assert.equal(buildReaderHeadline("  作品  ", "  第1話  "), "作品 第1話");
assert.equal(buildReaderHeadline("", "第1話"), "第1話");
assert.equal(buildReaderHeadline("作品", ""), "作品");
assert.equal(buildReaderHeadline("作品", "作品"), "作品");
// The episode already starts with the work title.
assert.equal(buildReaderHeadline("修道院の秋・南部修太郎", "修道院の秋・南部修太郎 — Part 1"), "修道院の秋・南部修太郎 — Part 1");
// ... or with the work title without its author suffix (needs the author).
assert.equal(
  buildReaderHeadline("The Wind in the Willows・Kenneth Grahame", "The Wind in the Willows — Part 1", "Kenneth Grahame"),
  "The Wind in the Willows — Part 1",
);
assert.equal(
  buildReaderHeadline("The Wind in the Willows・Kenneth Grahame", "The Wind in the Willows — Part 1"),
  "The Wind in the Willows・Kenneth Grahame The Wind in the Willows — Part 1",
);
// A repeated part marker is collapsed for metadata.
assert.equal(buildReaderHeadline("", "Book — Part 1 — Part 1/4"), "Book — Part 1/4");
assert.equal(buildReaderHeadline("X", "Book - Part 2 - Part 2 / 5"), "X Book — Part 2/5");
// Different part numbers are left alone.
assert.equal(buildReaderHeadline("", "Book — Part 1 — Part 2/4"), "Book — Part 1 — Part 2/4");

// localizedLanguageName
assert.equal(localizedLanguageName("ko", "ja"), "韓国語");
assert.equal(localizedLanguageName(" zh-Hant ", "en"), "Traditional Chinese");
assert.equal(localizedLanguageName("de", "ko"), "독일어");
assert.equal(localizedLanguageName("it", "ja"), "it");
assert.equal(localizedLanguageName("ZH-HANS", "ja"), "ZH-HANS");
assert.equal(localizedLanguageName(null, "ja"), "");
assert.equal(localizedLanguageName("  ", "en"), "");

// readerBasePath: both parts are URI-encoded.
assert.equal(readerBasePath("abc", 3), "/read/abc/3");
assert.equal(readerBasePath("a/b c", 12), "/read/a%2Fb%20c/12");

// localeRelativePath
assert.equal(localeRelativePath("/works/1", "ja"), "/works/1");
assert.equal(localeRelativePath("", "ja"), "/");
assert.equal(localeRelativePath("/", "en"), "/en");
assert.equal(localeRelativePath("/works/1", "ko"), "/ko/works/1");
assert.equal(localeRelativePath("", "en"), "/en");

console.log("public-work-seo-helpers: PASS");
