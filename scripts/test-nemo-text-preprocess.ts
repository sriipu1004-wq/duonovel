import assert from "node:assert/strict";
import {
  convertNemoSentencesToSpoken,
  convertNemoTextToSpoken,
  preprocessNemoBody,
} from "../src/lib/recording/nemoTextPreprocess";

// Characterization test: pins current behavior only (leftover common work 2).
// test:public-classic-translation calls preprocessNemoBodyToParagraphs for
// Korean/English; this one calls the other three exports by name.

// Ruby: explicit ｜base《reading》 and implicit kanji base are read aloud.
assert.equal(convertNemoTextToSpoken("｜東京駅《とうきょうえき》に着いた。"), "とうきょうえきに着いた。");
assert.equal(convertNemoTextToSpoken("吾輩《わがはい》は猫である。"), "わがはいは猫である。");

// Classical spellings and fixed words.
assert.equal(convertNemoTextToSpoken("此の男は云ふ。"), "この男はいう。");
assert.equal(convertNemoTextToSpoken("何故か成程と思つた。"), "なぜかなるほどとおもった。");
// 彼の is always read as あの (not かれの).
assert.equal(convertNemoTextToSpoken("彼の手"), "あの手");
// 者 / 事 only when they stand alone (no neighbouring kanji).
assert.equal(convertNemoTextToSpoken("その者は"), "そのものは");
assert.equal(convertNemoTextToSpoken("医者は"), "医者は");
assert.equal(convertNemoTextToSpoken("大事な事だ"), "大事なことだ");

// Dashes and dots: long dashes become 、 (before the pause rule runs), dots become ……
assert.equal(convertNemoTextToSpoken("あ――い"), "あ、い");
assert.equal(convertNemoTextToSpoken("あ...い"), "あ……い");
assert.equal(convertNemoTextToSpoken("あ…………い"), "あ……い");
// A closing bracket followed by text gets a pause.
assert.equal(convertNemoTextToSpoken("「はい」と言った"), "「はい」、と言った");
assert.equal(convertNemoTextToSpoken("「はい」。"), "「はい」。");

// Pronunciation dictionary: longer entries first; blank entries ignored.
assert.equal(
  convertNemoTextToSpoken("東京都と東京", {
    pronunciationDictionary: { 東京: "とうきょう", 東京都: "とうきょうと", " ": "x", 空: " " },
  }),
  "とうきょうとととうきょう",
);

// Sentences: 1:1 pairing when nothing spans a boundary.
assert.deepEqual(convertNemoSentencesToSpoken(["此の日。", "彼は云ふ。"]), [
  { originalText: "此の日。", originalSentenceCount: 1, spokenText: "この日。" },
  { originalText: "彼は云ふ。", originalSentenceCount: 1, spokenText: "彼はいう。" },
]);
// A dictionary entry across the boundary merges the two sentences into one group.
assert.deepEqual(
  convertNemoSentencesToSpoken(["あれは東", "京だ。", "次。"], { pronunciationDictionary: { 東京: "とうきょう" } }),
  [
    { originalText: "あれは東京だ。", originalSentenceCount: 2, spokenText: "あれはとうきょうだ。" },
    { originalText: "次。", originalSentenceCount: 1, spokenText: "次。" },
  ],
);
// A sentence that already holds a private-use character disables the markers.
assert.deepEqual(convertNemoSentencesToSpoken(["a", "b"]), [
  { originalText: "a", originalSentenceCount: 1, spokenText: "a" },
  { originalText: "b", originalSentenceCount: 1, spokenText: "b" },
]);
assert.deepEqual(convertNemoSentencesToSpoken(["一つだけ。"]), [
  { originalText: "一つだけ。", originalSentenceCount: 1, spokenText: "一つだけ。" },
]);

// Body: paragraphs split on blank lines; Japanese wrapped lines joined with 、
// unless the line already ends in punctuation; CRLF and full-width spaces normalised.
assert.deepEqual(preprocessNemoBody(""), []);
assert.deepEqual(preprocessNemoBody("\n\n  \n"), []);
assert.deepEqual(preprocessNemoBody("一行目\r\n二行目。\r\n三行目\r\n\r\n\r\n\r\n次の段落"), [
  "一行目、二行目。三行目",
  "次の段落",
]);
assert.deepEqual(preprocessNemoBody("　字下げ\tの　　行"), ["字下げ の 行"]);
// Latin-dominant paragraphs join wrapped lines with a space, but not after a hyphen.
assert.deepEqual(preprocessNemoBody("It was a dark\nnight. A well-\nknown tale"), ["It was a dark night. A well-known tale"]);

console.log("nemo-text-preprocess: PASS");
