import assert from "node:assert/strict";
import { decodeTxtBuffer, detectTextSections, isChapterHeading } from "../src/lib/library/parseTxtImport";

// Characterization test: pins current behavior only (leftover common work 2).
// test:private-library-import covers parseTxtImport; this calls the three
// helpers it is built from.

// isChapterHeading
for (const line of [
  "第1話",
  "第一章 旅立ち",
  "１２話：再会",
  "三章",
  "序章",
  "あとがき",
  "  プロローグ  ",
  "Chapter 3",
  "CHAPTER IV: The End",
  "Prologue",
  "Chapitre 2",
  "Kapitel 5 - Nacht",
  "Capítulo 1",
  "제1화",
  "3장 시작",
  "에필로그",
  "第十二回",
  "楔子",
]) {
  assert.equal(isChapterHeading(line), true, line);
}
for (const line of [
  "",
  "   ",
  "第1話は面白かった", // no separator after the heading word
  "彼は第1話を読んだ",
  "Chapters",
  "The chapter 3",
  `第1話 ${"あ".repeat(61)}`, // title part longer than 60
  `Chapter 1 ${"a".repeat(75)}`, // whole line longer than 80
]) {
  assert.equal(isChapterHeading(line), false, line);
}

// detectTextSections: fewer than two headings -> one section with the original text.
assert.deepEqual(detectTextSections("第1話\n本文だけ"), {
  sections: [{ title: "本文", body: "第1話\n本文だけ" }],
  usedDetectedHeadings: false,
});

// Two or more headings: text before the first heading is 「冒頭」, bodies trimmed,
// empty sections dropped.
assert.deepEqual(detectTextSections("前書き\n\n第1話 出会い\n\nA\n\n第2話\n\n第3話\nC\n"), {
  sections: [
    { title: "冒頭", body: "前書き" },
    { title: "第1話 出会い", body: "A" },
    { title: "第3話", body: "C" },
  ],
  usedDetectedHeadings: true,
});

// A heading glued to the end of the previous column (vertical PDF) is split off
// when a blank line follows it.
assert.deepEqual(detectTextSections("第1話\n本文の終わり。第2話\n\n続き"), {
  sections: [
    { title: "第1話", body: "本文の終わり。" },
    { title: "第2話", body: "続き" },
  ],
  usedDetectedHeadings: true,
});

// Titles are cut to 200 characters (headings themselves are at most 80, so this
// does not trigger today).
const sections = detectTextSections("Chapter 1\nx\nChapter 2\ny").sections;
assert.deepEqual(sections.map((section) => section.title), ["Chapter 1", "Chapter 2"]);

// decodeTxtBuffer
const utf8 = new TextEncoder().encode("こんにちは");
assert.deepEqual(decodeTxtBuffer(utf8.buffer as ArrayBuffer), { text: "こんにちは", encodingLabel: "UTF-8" });
// A UTF-8 BOM is dropped by TextDecoder.
const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]);
assert.deepEqual(decodeTxtBuffer(withBom.buffer), { text: "こんにちは", encodingLabel: "UTF-8" });
// UTF-16 with a BOM; the BOM is dropped.
const le = new Uint8Array([0xff, 0xfe, 0x42, 0x30]); // あ
assert.deepEqual(decodeTxtBuffer(le.buffer), { text: "あ", encodingLabel: "UTF-16 LE" });
const be = new Uint8Array([0xfe, 0xff, 0x30, 0x42]);
assert.deepEqual(decodeTxtBuffer(be.buffer), { text: "あ", encodingLabel: "UTF-16 BE" });
// Invalid UTF-8 falls back to Shift_JIS (「あ」 is 0x82 0xA0).
const sjis = new Uint8Array([0x82, 0xa0]);
assert.deepEqual(decodeTxtBuffer(sjis.buffer), { text: "あ", encodingLabel: "Shift_JIS" });
assert.deepEqual(decodeTxtBuffer(new ArrayBuffer(0)), { text: "", encodingLabel: "UTF-8" });

console.log("txt-import-sections: PASS");
