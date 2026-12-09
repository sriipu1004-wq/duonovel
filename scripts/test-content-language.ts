import assert from "node:assert/strict";
import {
  CONTENT_LANGUAGES,
  contentLanguageLabel,
  detectContentLanguage,
  isContentLanguage,
  parseContentLanguageList,
  preferredContentLanguageForUi,
} from "../src/i18n/contentLanguage";

// Characterization test: pins current behavior only (leftover common work 2).

assert.deepEqual([...CONTENT_LANGUAGES], ["ja", "en", "ko", "other"]);
assert.equal(isContentLanguage("ja"), true);
assert.equal(isContentLanguage("other"), true);
assert.equal(isContentLanguage("JA"), false);
assert.equal(isContentLanguage("fr"), false);

// List: trimmed, unknown dropped, duplicates removed, first order kept.
assert.deepEqual(parseContentLanguageList(null), []);
assert.deepEqual(parseContentLanguageList(undefined), []);
assert.deepEqual(parseContentLanguageList(""), []);
assert.deepEqual(parseContentLanguageList(" en , ja,fr,en,,other "), ["en", "ja", "other"]);
assert.deepEqual(parseContentLanguageList("EN,Ja"), []);

// Detection.
assert.equal(detectContentLanguage(), "other");
assert.equal(detectContentLanguage(null, undefined, "  "), "other");
assert.equal(detectContentLanguage("吾輩は猫である"), "ja");
assert.equal(detectContentLanguage("山月記"), "ja"); // kanji only, no hangul -> ja
assert.equal(detectContentLanguage("소나기"), "ko");
assert.equal(detectContentLanguage("The Night Train"), "en");
assert.equal(detectContentLanguage("abc"), "en"); // fewer than 4 latin letters still falls back to en
assert.equal(detectContentLanguage("12345 !?"), "other");
// Several values are joined with a space before counting.
assert.equal(detectContentLanguage("Title", "あらすじ"), "ja");
// Hangul wins only when it is at least twice the kana count.
assert.equal(detectContentLanguage("한국어あ"), "ko");
assert.equal(detectContentLanguage("한あい"), "ja");
// Any hangul with no kana is ko, even next to kanji.
assert.equal(detectContentLanguage("韓國 한"), "ko");
// Latin mixed with kanji: any kanji without hangul is ja.
assert.equal(detectContentLanguage("Tokyo Story 東京"), "ja");

// UI locale maps to the same content language.
assert.equal(preferredContentLanguageForUi("ja"), "ja");
assert.equal(preferredContentLanguageForUi("en"), "en");
assert.equal(preferredContentLanguageForUi("ko"), "ko");

assert.equal(contentLanguageLabel("ko", "ja"), "韓国語");
assert.equal(contentLanguageLabel("other", "en"), "Other");
assert.equal(contentLanguageLabel("ja", "ko"), "일본어");

console.log("content-language: PASS");
