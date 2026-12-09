import assert from "node:assert/strict";
import { isReaderPath, localizePath } from "../src/i18n/navigation";

// Characterization test: pins current behavior only (leftover common work 2).

// ja: locale prefix removed, query and hash kept.
assert.equal(localizePath("/search?q=a#top", "ja"), "/search?q=a#top");
assert.equal(localizePath("/en/search?q=a", "ja"), "/search?q=a");
assert.equal(localizePath("/ko", "ja"), "/");
assert.equal(localizePath("/en", "ja"), "/");

// en / ko: prefix added, an existing prefix is replaced.
assert.equal(localizePath("/", "en"), "/en");
assert.equal(localizePath("/search", "en"), "/en/search");
assert.equal(localizePath("/ko/search", "en"), "/en/search");
assert.equal(localizePath("/en/read/x/1", "ko"), "/ko/read/x/1");
assert.equal(localizePath("/?q=1", "ko"), "/ko?q=1");
// A path that is only a query or hash is treated as "/".
assert.equal(localizePath("/#a", "en"), "/en#a");
// Hash before query: split at whichever comes first.
assert.equal(localizePath("/a#b?c", "en"), "/en/a#b?c");

// Not a site-relative path: returned unchanged.
assert.equal(localizePath("https://example.com/a", "en"), "https://example.com/a");
assert.equal(localizePath("//example.com/a", "en"), "//example.com/a");
assert.equal(localizePath("search", "en"), "search");
assert.equal(localizePath("", "ko"), "");

// "/english" is not the /en prefix.
assert.equal(localizePath("/english", "ja"), "/english");
assert.equal(localizePath("/english", "ko"), "/ko/english");

// Reader paths, with or without a UI-locale prefix.
assert.equal(isReaderPath("/read/abc/1"), true);
assert.equal(isReaderPath("/en/read/abc/1"), true);
assert.equal(isReaderPath("/ko/library/read/x"), true);
assert.equal(isReaderPath("/read"), false);
assert.equal(isReaderPath("/reader/x"), false);
assert.equal(isReaderPath("/works/abc"), false);

console.log("i18n-navigation: PASS");
