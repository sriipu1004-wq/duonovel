import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import ReaderModeSelector from "../src/features/playback/ReaderModeSelector";
import type { ReadingMode } from "../src/lib/playback/readingBookmark";

// Characterization test: pins current behavior only (leftover common work 2).
// Rendered without UiLocaleProvider (its bridges need the Next router), so the
// context default "ja" is used; other locales are not covered here.

function tabs(mode: ReadingMode, translationEnabled: boolean) {
  const html = renderToStaticMarkup(
    <ReaderModeSelector mode={mode} translationEnabled={translationEnabled} onChange={() => {}} />
  );
  assert.match(html, /role="tablist" aria-label="Readerモード"/);
  return [...html.matchAll(/<button ([^>]*)>([^<]*)<\/button>/g)].map((m) => ({
    label: m[2],
    selected: /aria-selected="true"/.test(m[1]),
    disabled: /\sdisabled=""/.test(m[1]),
  }));
}

// Three modes in a fixed order; only the original is usable without a translation.
assert.deepEqual(tabs("standard", false), [
  { label: "原文", selected: true, disabled: false },
  { label: "対訳", selected: false, disabled: true },
  { label: "翻訳のみ", selected: false, disabled: true },
]);
assert.deepEqual(tabs("translation", true), [
  { label: "原文", selected: false, disabled: false },
  { label: "対訳", selected: false, disabled: false },
  { label: "翻訳のみ", selected: true, disabled: false },
]);
// A disabled mode can still be shown as the selected one.
assert.deepEqual(
  tabs("bilingual", false).map((tab) => [tab.selected, tab.disabled]),
  [
    [false, false],
    [true, true],
    [false, true],
  ]
);

console.log("reader mode selector tests passed");
