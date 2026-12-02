import assert from "node:assert/strict";
import {
  DEFAULT_UI_LOCALE,
  UI_LOCALES,
  UI_LOCALE_COOKIE,
  UI_LOCALE_HEADER,
  getUiLocaleFromPathname,
  isUiLocale,
  stripUiLocalePrefix,
  uiLocaleLabel,
} from "../src/i18n/config";

// Characterization test: pins current behavior only (leftover common work 2).
// Other tests use these constants; this one calls the four helpers directly.

assert.deepEqual([...UI_LOCALES], ["ja", "en", "ko"]);
assert.equal(DEFAULT_UI_LOCALE, "ja");
assert.equal(UI_LOCALE_HEADER, "x-libread-ui-locale");
assert.equal(UI_LOCALE_COOKIE, "libread-ui-locale");

// isUiLocale: exact, case-sensitive.
for (const value of ["ja", "en", "ko"]) assert.equal(isUiLocale(value), true);
for (const value of ["EN", "fr", "", " ja", null, undefined]) assert.equal(isUiLocale(value), false);

// getUiLocaleFromPathname: only a whole first segment counts; /ja is the default.
assert.equal(getUiLocaleFromPathname("/"), "ja");
assert.equal(getUiLocaleFromPathname("/en"), "en");
assert.equal(getUiLocaleFromPathname("/en/works/1"), "en");
assert.equal(getUiLocaleFromPathname("/ko"), "ko");
assert.equal(getUiLocaleFromPathname("/ko/search"), "ko");
assert.equal(getUiLocaleFromPathname("/english"), "ja");
assert.equal(getUiLocaleFromPathname("/EN/works"), "ja");
assert.equal(getUiLocaleFromPathname("/ja/works"), "ja");
assert.equal(getUiLocaleFromPathname("en/works"), "ja");

// stripUiLocalePrefix
assert.equal(stripUiLocalePrefix("/en"), "/");
assert.equal(stripUiLocalePrefix("/ko"), "/");
assert.equal(stripUiLocalePrefix("/en/"), "/");
assert.equal(stripUiLocalePrefix("/en/works/1"), "/works/1");
assert.equal(stripUiLocalePrefix("/ko/search?q=a"), "/search?q=a");
assert.equal(stripUiLocalePrefix("/works/1"), "/works/1");
assert.equal(stripUiLocalePrefix("/english"), "/english");
// A /ja prefix is not a locale prefix and stays.
assert.equal(stripUiLocalePrefix("/ja/works"), "/ja/works");
assert.equal(stripUiLocalePrefix(""), "/");

// uiLocaleLabel
assert.equal(uiLocaleLabel("ja"), "日本語");
assert.equal(uiLocaleLabel("en"), "English");
assert.equal(uiLocaleLabel("ko"), "한국어");

console.log("i18n-config: PASS");
