import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  SERIES_TRANSLATION_GLOSSARY_COPY,
  TERM_TYPES,
} from "../src/features/write/seriesTranslationGlossaryWorkspaceShared";

// Characterization test: pins current behavior only (leftover common work 2).
// No other test imports src/features/write/seriesTranslationGlossaryWorkspaceShared.ts.

assert.deepEqual(
  [...TERM_TYPES],
  ["character", "person", "place", "organization", "item", "skill", "magic", "concept", "title", "other"],
);

// The editor's term types are exactly the values the table's check constraint
// accepts, and no later migration touches term_type.
const migrationsDir = "supabase/migrations";
const termTypeMigrations = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .filter((name) => readFileSync(`${migrationsDir}/${name}`, "utf8").includes("term_type"));
assert.deepEqual(termTypeMigrations, ["20260913113000_add_series_translation_glossary.sql"]);
const migration = readFileSync(`${migrationsDir}/${termTypeMigrations[0]}`, "utf8");
const check = /term_type text not null default 'other'\s+check \(term_type in \(([^)]*)\)\)/u.exec(migration);
assert.ok(check, "term_type check constraint not found");
const allowed = [...check[1].matchAll(/'([a-z_]+)'/gu)].map((match) => match[1]);
assert.deepEqual(allowed, [...TERM_TYPES]);

// Copy: the three UI locales have the same keys and no empty strings.
const locales = Object.keys(SERIES_TRANSLATION_GLOSSARY_COPY).sort();
assert.deepEqual(locales, ["en", "ja", "ko"]);
const jaKeys = Object.keys(SERIES_TRANSLATION_GLOSSARY_COPY.ja).sort();
assert.equal(jaKeys.length, 29);
for (const locale of locales) {
  const copy = SERIES_TRANSLATION_GLOSSARY_COPY[locale as keyof typeof SERIES_TRANSLATION_GLOSSARY_COPY];
  assert.deepEqual(Object.keys(copy).sort(), jaKeys, `${locale} keys`);
  for (const [key, value] of Object.entries(copy)) {
    assert.ok(value.trim().length > 0, `${locale}.${key} is empty`);
  }
  // Status labels stay English in every locale today.
  assert.equal(copy.confirmed, "Confirmed");
  assert.equal(copy.suggested, "Suggested");
  assert.equal(copy.disabled, "Disabled");
}
assert.equal(SERIES_TRANSLATION_GLOSSARY_COPY.ja.title, "翻訳用語集");
assert.equal(SERIES_TRANSLATION_GLOSSARY_COPY.en.title, "Translation glossary");
assert.equal(SERIES_TRANSLATION_GLOSSARY_COPY.ko.title, "번역 용어집");

console.log("series-translation-glossary-shared: PASS");
