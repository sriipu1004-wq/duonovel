import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import TranslationLanguageSelect, {
  TRANSLATION_TARGET_LANGUAGE_CHANGED_EVENT,
} from "../src/features/playback/TranslationLanguageSelect";

// Characterization test: pins current behavior only (leftover common work 2).
// Rendered without UiLocaleProvider, so the labels are the "ja" defaults.
// The change handler (browser event) is not exercised here.

assert.equal(TRANSLATION_TARGET_LANGUAGE_CHANGED_EVENT, "libread:translation-target-language-changed");

function options(html: string) {
  return [...html.matchAll(/<option ([^>]*)>([^<]*)<\/option>/g)].map((m) => ({
    value: /value="([^"]*)"/.exec(m[1])?.[1],
    label: m[2],
    disabled: /disabled=""/.test(m[1]),
    selected: /selected=""/.test(m[1]),
  }));
}

{
  // Default source language is Japanese: it is listed but disabled.
  const html = renderToStaticMarkup(<TranslationLanguageSelect value="en" onChange={() => {}} />);
  assert.match(html, /<select aria-label="対訳言語" class=/);
  assert.deepEqual(options(html), [
    { value: "ja", label: "日本語（原文言語）", disabled: true, selected: false },
    { value: "en", label: "English", disabled: false, selected: true },
    { value: "ko", label: "한국어", disabled: false, selected: false },
    { value: "zh-Hans", label: "简体中文", disabled: false, selected: false },
    { value: "zh-Hant", label: "繁體中文", disabled: false, selected: false },
    { value: "fr", label: "Français", disabled: false, selected: false },
    { value: "de", label: "Deutsch", disabled: false, selected: false },
    { value: "es", label: "Español", disabled: false, selected: false },
  ]);
}

{
  const html = renderToStaticMarkup(
    <TranslationLanguageSelect value="ja" sourceLanguage="en" disabled onChange={() => {}} />
  );
  assert.match(html, /<select aria-label="対訳言語" disabled=""/);
  const list = options(html);
  assert.deepEqual(list.slice(0, 2), [
    { value: "ja", label: "日本語", disabled: false, selected: true },
    { value: "en", label: "English（原文言語）", disabled: true, selected: false },
  ]);
  assert.equal(list.filter((option) => option.disabled).length, 1);
}

console.log("translation language select tests passed");
