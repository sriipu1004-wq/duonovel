import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_TRANSLATION_SOURCE_LANGUAGE,
  DEFAULT_TRANSLATION_TARGET_LANGUAGE,
  LANGUAGE_REGISTRY,
  PUBLIC_TRANSLATION_TARGET_LANGUAGES,
  getSupportedLanguage,
  isPublicTranslationLanguagePair,
  isPublicTranslationTargetLanguage,
  parseSupportedLanguageTag,
  type SupportedLanguageTag,
} from "../src/lib/translation/languageRegistry";

// Characterization test: pins current behavior only (leftover common work 2).

const tags = Object.keys(LANGUAGE_REGISTRY) as SupportedLanguageTag[];
assert.deepEqual(tags, ["ja", "en", "ko", "fr", "de", "es", "zh-Hans", "zh-Hant"]);
for (const tag of tags) {
  assert.equal(getSupportedLanguage(tag).tag, tag);
  assert.equal(getSupportedLanguage(tag), LANGUAGE_REGISTRY[tag]);
}
assert.deepEqual(
  tags.map((tag) => getSupportedLanguage(tag).speechLanguage),
  ["ja-JP", "en-US", "ko-KR", "fr-FR", "de-DE", "es-ES", "zh-CN", "zh-TW"],
);
assert.equal(getSupportedLanguage("zh-Hant").nativeLabel, "繁體中文");
assert.equal(DEFAULT_TRANSLATION_SOURCE_LANGUAGE, "ja");
assert.equal(DEFAULT_TRANSLATION_TARGET_LANGUAGE, "en");

// Every registry language is a public translation target today.
assert.deepEqual([...PUBLIC_TRANSLATION_TARGET_LANGUAGES].sort(), [...tags].sort());
for (const tag of tags) assert.equal(isPublicTranslationTargetLanguage(tag), true);

// Pairs: any two different registry languages.
assert.equal(isPublicTranslationLanguagePair({ sourceLanguage: "ja", targetLanguage: "en" }), true);
assert.equal(isPublicTranslationLanguagePair({ sourceLanguage: "zh-Hans", targetLanguage: "zh-Hant" }), true);
assert.equal(isPublicTranslationLanguagePair({ sourceLanguage: "ko", targetLanguage: "ko" }), false);

// parseSupportedLanguageTag: trimmed and case-insensitive; returns the canonical tag.
assert.equal(parseSupportedLanguageTag(" ZH-hant "), "zh-Hant");
assert.equal(parseSupportedLanguageTag("EN"), "en");
assert.equal(parseSupportedLanguageTag("en-US"), null);
assert.equal(parseSupportedLanguageTag("zh"), null);
assert.equal(parseSupportedLanguageTag(""), null);
assert.equal(parseSupportedLanguageTag(1), null);

// The private-library tables accept exactly the registry languages.
for (const file of [
  "supabase/migrations/20260824123000_create_private_library_txt_import.sql",
  "supabase/migrations/20260827120000_expand_private_library_long_form_import.sql",
]) {
  const sql = readFileSync(file, "utf8");
  const lists = [...sql.matchAll(/in \(('ja'[^)]*)\)/gu)].map((match) =>
    [...match[1].matchAll(/'([^']+)'/gu)].map((value) => value[1]),
  );
  assert.ok(lists.length > 0, file);
  for (const list of lists) assert.deepEqual(list, tags, file);
}

console.log("language-registry: PASS");
