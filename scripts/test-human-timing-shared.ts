import assert from "node:assert/strict";
import {
  buildHumanAlignedSentenceList,
  normalizeComparableSentenceText,
  splitIntoTrackingSentenceUnits,
} from "../src/lib/recording/humanTimingShared";

// Characterization test: pins current behavior only (leftover common work 2).
// splitSentenceIntoDisplayClauses and buildNemoAlignedParagraphBlocks are
// covered elsewhere; this pins the sentence-unit splitter, the comparison
// normalizer and the flat sentence list used to align human recordings.

// --- normalizeComparableSentenceText: drops whitespace and brackets only ---
assert.equal(
  normalizeComparableSentenceText(" 「こ ん」に（ちは）【a】(b)［c］『d』\n"),
  "こんにちはabcd"
);
assert.equal(normalizeComparableSentenceText("終わり。"), "終わり。");

// --- splitIntoTrackingSentenceUnits ---
assert.deepEqual(splitIntoTrackingSentenceUnits(""), []);
assert.deepEqual(splitIntoTrackingSentenceUnits("   "), []);
assert.deepEqual(splitIntoTrackingSentenceUnits("今日は晴れ。明日は雨！本当？"), [
  "今日は晴れ。",
  "明日は雨！",
  "本当？",
]);
// A closing bracket right after the end mark stays with the sentence; text
// after a closing bracket starts a new unit.
assert.deepEqual(splitIntoTrackingSentenceUnits("「行こう。」と彼は言った。"), [
  "「行こう。」",
  "と彼は言った。",
]);
assert.deepEqual(splitIntoTrackingSentenceUnits("「はい」そうだ"), ["「はい」", "そうだ"]);
// Ellipsis and long dashes are internal pause boundaries.
assert.deepEqual(splitIntoTrackingSentenceUnits("あの……それは"), ["あの……", "それは"]);
assert.deepEqual(splitIntoTrackingSentenceUnits("待て――行くな"), ["待て――", "行くな"]);
assert.deepEqual(splitIntoTrackingSentenceUnits("句点なし"), ["句点なし"]);
// Repeated end marks stay together.
assert.deepEqual(splitIntoTrackingSentenceUnits("終わり。。次"), ["終わり。。", "次"]);
// A Latin full stop is not a sentence end; ! and ? are.
assert.deepEqual(splitIntoTrackingSentenceUnits("Hello world. Fine!? ok"), [
  "Hello world. Fine!?",
  "ok",
]);

// --- buildHumanAlignedSentenceList: indexes run across paragraphs ---
assert.deepEqual(buildHumanAlignedSentenceList(""), []);
assert.deepEqual(buildHumanAlignedSentenceList("一つ目。二つ目。\n\n三つ目「はい」です。"), [
  { sentenceIndex: 0, paragraphIndex: 0, text: "一つ目。", normalizedText: "一つ目。" },
  { sentenceIndex: 1, paragraphIndex: 0, text: "二つ目。", normalizedText: "二つ目。" },
  { sentenceIndex: 2, paragraphIndex: 1, text: "三つ目「はい」", normalizedText: "三つ目はい" },
  { sentenceIndex: 3, paragraphIndex: 1, text: "です。", normalizedText: "です。" },
]);

console.log("human timing shared tests passed");
