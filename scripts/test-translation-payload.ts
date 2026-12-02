import assert from "node:assert/strict";
import {
  createTranslationPayload,
  parseStoredTranslationPayload,
  TRANSLATION_SEGMENT_VERSION,
} from "../src/lib/translation/translationPayload";

// Characterization test: pins current behavior only (leftover common work 2).
// Other tests only import the version constant or read this file as text;
// this calls the stored-payload parser and the builder directly.

const expected = { sourceLanguage: "ja", targetLanguage: "en" } as const;
const position = { id: "p0-s0", paragraphIndex: 0, sentenceIndex: 0, startOffset: 0, endOffset: 3 };
const seg = { ...position, sourceText: "こんにちは", translatedText: "Hello" };

// --- createTranslationPayload ---
assert.equal(TRANSLATION_SEGMENT_VERSION, 3);
assert.deepEqual(
  createTranslationPayload({ sourceLanguage: "ja", targetLanguage: "en", segments: [seg] }),
  { version: 3, sourceLanguage: "ja", targetLanguage: "en", segments: [seg] }
);

// --- parseStoredTranslationPayload: shape errors -> null ---
assert.equal(parseStoredTranslationPayload(null, expected), null);
assert.equal(parseStoredTranslationPayload("x", expected), null);
assert.equal(parseStoredTranslationPayload({}, expected), null);
assert.equal(parseStoredTranslationPayload({ segments: "x" }, expected), null);

// Missing languages and version fall back to the expected pair and version 1.
assert.deepEqual(parseStoredTranslationPayload({ segments: [] }, expected), {
  version: 1,
  sourceLanguage: "ja",
  targetLanguage: "en",
  segments: [],
});
assert.equal(
  parseStoredTranslationPayload({ version: Number.NaN, segments: [] }, expected)?.version,
  1
);
assert.equal(parseStoredTranslationPayload({ version: "3", segments: [] }, expected)?.version, 1);

// Stored languages are matched case-insensitively; a mismatch -> null.
assert.deepEqual(
  parseStoredTranslationPayload(
    { version: 3, sourceLanguage: " JA ", targetLanguage: "EN", segments: [seg] },
    expected
  ),
  { version: 3, sourceLanguage: "ja", targetLanguage: "en", segments: [seg] }
);
assert.equal(
  parseStoredTranslationPayload({ sourceLanguage: "ko", segments: [] }, expected),
  null
);
assert.equal(
  parseStoredTranslationPayload({ targetLanguage: "fr", segments: [] }, expected),
  null
);
// An unknown language tag is ignored, not treated as a mismatch.
assert.deepEqual(
  parseStoredTranslationPayload({ sourceLanguage: "xx-unknown", segments: [] }, expected)
    ?.sourceLanguage,
  "ja"
);

// Legacy ja/en fields are read as source/translated text.
assert.deepEqual(
  parseStoredTranslationPayload({ segments: [{ ...position, ja: "やあ", en: "Hi" }] }, expected)
    ?.segments,
  [{ ...position, sourceText: "やあ", translatedText: "Hi" }]
);
// Extra fields on a segment are dropped.
assert.deepEqual(
  parseStoredTranslationPayload({ segments: [{ ...seg, extra: 1 }] }, expected)?.segments,
  [seg]
);

// One bad segment makes the whole payload null.
const bad = [
  { ...seg, translatedText: "   " },
  { ...seg, sourceText: "" },
  { ...seg, id: 1 },
  { ...seg, endOffset: "3" },
  { ...position },
  null,
];
for (const item of bad) {
  assert.equal(
    parseStoredTranslationPayload({ segments: [seg, item] }, expected),
    null,
    JSON.stringify(item)
  );
}

console.log("translation payload tests passed");
