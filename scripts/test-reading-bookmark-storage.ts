import assert from "node:assert/strict";
import {
  formatReadingCoordinates,
  readReadingBookmark,
  readRequestedReadingPosition,
  readingBookmarkStorageKey,
  readingHistoryStorageKey,
} from "../src/lib/playback/readingBookmark";
import {
  buildPrivateLibraryReadHref,
  buildPrivateLibraryWorkHref,
  formatCharacterCount,
} from "../src/lib/library/privateLibrary";

// Characterization test: pins current behavior only (leftover common work 2).
// Calls the readingBookmark / privateLibrary helpers no other test calls by name,
// with a minimal fake window that is removed afterwards.

assert.equal(readingBookmarkStorageKey("s1"), "duonovel:bookmark:s1");
assert.equal(readingHistoryStorageKey("s1"), "duonovel:reading-history:s1");

// formatReadingCoordinates: 1-based labels.
assert.equal(formatReadingCoordinates({ positionIndex: 4 }), "文位置 5");
assert.equal(formatReadingCoordinates({ positionIndex: 4, paragraphIndex: 0 }), "第1段落");
assert.equal(formatReadingCoordinates({ positionIndex: 4, paragraphIndex: 2, sentenceIndex: 0 }), "第3段落・第1文");
// A sentence without a paragraph falls back to the position.
assert.equal(formatReadingCoordinates({ positionIndex: 0, sentenceIndex: 3 }), "文位置 1");

// Without a window both readers return null.
assert.equal(readReadingBookmark("s1"), null);
assert.equal(readRequestedReadingPosition("s1", 1), null);

const globals = globalThis as { window?: unknown };
const store = new Map<string, string>();
const fakeWindow = {
  localStorage: { getItem: (key: string) => store.get(key) ?? null },
  location: { search: "" },
};
globals.window = fakeWindow;
try {
  const key = readingBookmarkStorageKey("s1");
  assert.equal(readReadingBookmark("s1"), null);
  store.set(key, "{not json");
  assert.equal(readReadingBookmark("s1"), null);
  store.set(key, JSON.stringify({ seriesId: "other", episodeNumber: 1 }));
  assert.equal(readReadingBookmark("s1"), null);
  store.set(key, JSON.stringify({ seriesId: "s1", episodeNumber: 0 }));
  assert.equal(readReadingBookmark("s1"), null);
  store.set(key, "null");
  assert.equal(readReadingBookmark("s1"), null);

  // Minimal record: defaults filled in.
  store.set(key, JSON.stringify({ seriesId: "s1", episodeNumber: "2.7" }));
  assert.deepEqual(readReadingBookmark("s1"), {
    seriesId: "s1",
    episodeNumber: 2,
    positionIndex: 0,
    unitIndex: 0,
    mode: "standard",
    savedAt: "1970-01-01T00:00:00.000Z",
  });

  // Full record: unitIndex is the legacy name of positionIndex; values are cleaned.
  store.set(
    key,
    JSON.stringify({
      seriesId: "s1",
      episodeNumber: 3,
      unitIndex: 5.9,
      paragraphIndex: "-2",
      sentenceIndex: "",
      mode: "translation-only",
      sourceLanguage: " ja ",
      targetLanguage: "  ",
      episodeTitle: " 第3話 ",
      currentTime: -1,
      duration: "12.5",
      readerKey: "",
      readerName: "N",
      savedAt: "2026-12-02T00:00:00Z",
    }),
  );
  assert.deepEqual(readReadingBookmark("s1"), {
    seriesId: "s1",
    episodeNumber: 3,
    positionIndex: 5,
    unitIndex: 5,
    paragraphIndex: 0,
    mode: "translation",
    sourceLanguage: "ja",
    episodeTitle: "第3話",
    duration: 12.5,
    readerName: "N",
    savedAt: "2026-12-02T00:00:00Z",
  });
  // positionIndex wins over unitIndex; an unknown mode is standard.
  store.set(key, JSON.stringify({ seriesId: "s1", episodeNumber: 1, positionIndex: 2, unitIndex: 9, mode: "x" }));
  const bookmark = readReadingBookmark("s1");
  assert.equal(bookmark?.positionIndex, 2);
  assert.equal(bookmark?.mode, "standard");

  // readRequestedReadingPosition: needs resumeIndex in the query.
  fakeWindow.location.search = "?readingMode=bilingual";
  assert.equal(readRequestedReadingPosition("s1", 4), null);
  fakeWindow.location.search = "?resumeIndex=x";
  assert.equal(readRequestedReadingPosition("s1", 4), null);
  fakeWindow.location.search = "?resumeIndex=7.8&resumeParagraph=2&resumeSentence=-1&bilingual=1&sourceLanguage=ja&targetLanguage=ko";
  assert.deepEqual(readRequestedReadingPosition("s1", 4), {
    seriesId: "s1",
    episodeNumber: 4,
    positionIndex: 7,
    paragraphIndex: 2,
    sentenceIndex: 0,
    mode: "bilingual",
    sourceLanguage: "ja",
    targetLanguage: "ko",
    savedAt: "1970-01-01T00:00:00.000Z",
  });
  // translationOnly is checked before bilingual.
  fakeWindow.location.search = "?resumeIndex=0&bilingual=1&translationOnly=1";
  const requested = readRequestedReadingPosition("s1", 1);
  assert.equal(requested?.mode, "translation");
  assert.equal(requested?.paragraphIndex, undefined);
  assert.equal(requested?.sourceLanguage, undefined);
  fakeWindow.location.search = "?resumeIndex=0&readingMode=translation";
  assert.equal(readRequestedReadingPosition("s1", 1)?.mode, "translation");
  fakeWindow.location.search = "?resumeIndex=0";
  assert.equal(readRequestedReadingPosition("s1", 1)?.mode, "standard");
} finally {
  delete globals.window;
}

// Private library hrefs and character counts.
assert.equal(buildPrivateLibraryWorkHref("a b/c"), "/library/works/a%20b%2Fc");
assert.equal(buildPrivateLibraryReadHref("w1", 3), "/library/read/w1/3");
assert.equal(formatCharacterCount(0), "0文字");
assert.equal(formatCharacterCount(-5), "0文字");
assert.equal(formatCharacterCount(Number.NaN), "0文字");
assert.equal(formatCharacterCount(1234567.9), "1,234,567文字");

console.log("reading-bookmark-storage: PASS");
