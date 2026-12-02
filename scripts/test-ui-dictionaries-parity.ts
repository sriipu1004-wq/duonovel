import assert from "node:assert/strict";
import { commonDictionaries } from "../src/i18n/dictionaries/common";
import { helpDictionaries } from "../src/i18n/dictionaries/help";
import { homeDictionaries } from "../src/i18n/dictionaries/home";
import { libraryDictionaries } from "../src/i18n/dictionaries/library";
import { readerDictionaries } from "../src/i18n/dictionaries/reader";
import { searchDictionaries } from "../src/i18n/dictionaries/search";
import { workDictionaries } from "../src/i18n/dictionaries/work";

// Characterization test: pins current behavior only (leftover common work 2).
// For the UI dictionaries no other test imports: ja/en/ko have the same leaves
// (nested keys and array positions), no empty strings, no Japanese script in
// en/ko, and functions have the same arity in every locale.

const LOCALES = ["ja", "en", "ko"] as const;
const JAPANESE_SCRIPT = /[ぁ-んァ-ヶ一-龯々〆ヵヶ]/u;

function leaves(value: unknown, path = ""): Map<string, unknown> {
  const out = new Map<string, unknown>();
  const walk = (current: unknown, at: string) => {
    if (Array.isArray(current)) {
      current.forEach((item, index) => walk(item, `${at}[${index}]`));
    } else if (current && typeof current === "object") {
      for (const [key, item] of Object.entries(current)) walk(item, `${at}.${key}`);
    } else {
      out.set(at, current);
    }
  };
  walk(value, path);
  return out;
}

const dictionaries: Record<string, { leaves: number; dictionary: Record<(typeof LOCALES)[number], unknown> }> = {
  common: { leaves: 28, dictionary: commonDictionaries },
  help: { leaves: 34, dictionary: helpDictionaries },
  home: { leaves: 97, dictionary: homeDictionaries },
  library: { leaves: 17, dictionary: libraryDictionaries },
  reader: { leaves: 109, dictionary: readerDictionaries },
  search: { leaves: 12, dictionary: searchDictionaries },
  work: { leaves: 28, dictionary: workDictionaries },
};

for (const [name, { leaves: expectedCount, dictionary }] of Object.entries(dictionaries)) {
  const byLocale = LOCALES.map((locale) => leaves(dictionary[locale]));
  const [ja, en, ko] = byLocale;
  assert.deepEqual([...en.keys()].sort(), [...ja.keys()].sort(), `${name}: en keys differ from ja`);
  assert.deepEqual([...ko.keys()].sort(), [...ja.keys()].sort(), `${name}: ko keys differ from ja`);
  assert.equal(ja.size, expectedCount, `${name}: leaf count changed`);

  for (const key of ja.keys()) {
    const values = byLocale.map((map) => map.get(key));
    const types = values.map((value) => typeof value);
    assert.equal(new Set(types).size, 1, `${name}${key}: types differ ${types.join("/")}`);
    if (typeof values[0] === "function") {
      const arities = values.map((value) => (value as (...args: unknown[]) => unknown).length);
      assert.equal(new Set(arities).size, 1, `${name}${key}: arity differs ${arities.join("/")}`);
    }
    values.forEach((value, index) => {
      if (typeof value !== "string") return;
      assert.notEqual(value.trim(), "", `${name}.${LOCALES[index]}${key} is empty`);
      if (index > 0) {
        assert.equal(JAPANESE_SCRIPT.test(value), false, `${name}.${LOCALES[index]}${key} has Japanese: ${value}`);
      }
    });
  }
}

// Sample function entries keep producing locale-specific text.
assert.equal(searchDictionaries.ja.count(3), "3件");
assert.equal(searchDictionaries.ja.episodes(2), "2話");
assert.notEqual(searchDictionaries.en.count(3), searchDictionaries.ja.count(3));

console.log("ui-dictionaries-parity: PASS");
