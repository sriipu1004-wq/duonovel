import assert from "node:assert/strict";
import {
  getTranslationNormalizer,
  normalizeJapaneseForTranslation,
  normalizeSourceForTranslation,
} from "../src/lib/translation/segmentSourceDocument";

// Characterization test: pins current behavior only (leftover common work 2).
// normalizeJapaneseForTranslation itself is covered elsewhere; this pins which
// normalizer each source language gets.

assert.equal(getTranslationNormalizer("ja"), normalizeJapaneseForTranslation);
assert.notEqual(getTranslationNormalizer("en"), normalizeJapaneseForTranslation);
assert.equal(getTranslationNormalizer("en"), getTranslationNormalizer("ko"));

const ruby = "｜漢字《かんじ》と東京《とうきょう》［＃傍点］  \n  次";
assert.equal(
  normalizeSourceForTranslation(ruby, "ja"),
  "漢字（読み：かんじ）と東京（読み：とうきょう）\n次"
);
// Other languages keep Aozora-style notation; only spaces around line breaks
// and the ends are trimmed.
assert.equal(
  normalizeSourceForTranslation(ruby, "en"),
  "｜漢字《かんじ》と東京《とうきょう》［＃傍点］\n次"
);
assert.equal(normalizeSourceForTranslation("  Hello \t\n\t world  ", "fr"), "Hello\nworld");
// Spaces inside a line and blank lines are kept.
assert.equal(normalizeSourceForTranslation("a  b\n\n c", "de"), "a  b\n\nc");
// Carriage returns are not converted here.
assert.equal(normalizeSourceForTranslation("a\r\nb", "en"), "a\r\nb");

console.log("translation source normalizer tests passed");
