import assert from "node:assert/strict";
import type { ParsedBookImport, ParsedBookUnit } from "../src/lib/library/bookImport";
import { detectBookSourceLanguage } from "../src/lib/translation/detectSourceLanguage";

// Characterization test: pins current behavior only (leftover common work 2).
// detectSourceLanguageFromText is covered elsewhere; this calls the book-level
// wrapper (metadata first, then a sample of unit titles and bodies).

const unit = (title: string, body: string): ParsedBookUnit => ({
  title,
  body,
  sectionNumber: 1,
  sectionTitle: title,
  partNumber: 1,
  partCount: 1,
});
const book = (units: ParsedBookUnit[]): ParsedBookImport => ({
  sections: [],
  units,
  sourceCharCount: 0,
  usedDetectedHeadings: false,
  warnings: [],
});

// Metadata language wins over the text.
assert.equal(detectBookSourceLanguage(book([unit("第一章", "これは日本語の文章です。")]), "fr"), "fr");
// null / undefined metadata falls back to the text.
assert.equal(detectBookSourceLanguage(book([unit("第一章", "これは日本語の文章です。")]), null), "ja");
assert.equal(detectBookSourceLanguage(book([unit("1장", "이것은 한국어 문장입니다. 오늘은 날씨가 좋다.")])), "ko");
assert.equal(
  detectBookSourceLanguage(book([unit("Chapter 1", "She said that the house was not hers, but they were with her.")])),
  "en",
);
assert.equal(
  detectBookSourceLanguage(book([unit("Kapitel 1", "Der Mann und die Frau waren nicht für mich, aber sie war für ihn.")])),
  "de",
);
// No units: the empty sample is English.
assert.equal(detectBookSourceLanguage(book([])), "en");

// Titles count too: a Japanese title on a Latin-letter body.
assert.equal(detectBookSourceLanguage(book([unit("ひらがなのだいめい", "abc")])), "ja");

// The sample is cut at 24,000 characters: units after that are not read.
const longEnglish = "the house and the garden were with her ".repeat(700); // > 24,000 chars
assert.ok(longEnglish.length > 24_000);
assert.equal(
  detectBookSourceLanguage(book([unit("A", longEnglish), unit("B", "これは日本語の文章です。".repeat(200))])),
  "en",
);

console.log("detect-book-source-language: PASS");
