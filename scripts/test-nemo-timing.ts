import assert from "node:assert/strict";
import type { NemoTextChunk } from "../src/lib/recording/nemoChunking";
import {
  attachNemoGeneratedAudioSegments,
  buildNemoTimingManifest,
  buildNemoTimingPublicUrlFromAudioPublicUrl,
  parseNemoGeneratedAudioSegments,
  parseNemoGeneratedSentenceTimings,
} from "../src/lib/recording/nemoTiming";

// Characterization test: pins current behavior only (leftover common work 2).
// buildNemoTimingObjectPathFromAudioObjectPath is covered elsewhere.

const chunk = (
  sourceSentenceIndex: number,
  text: string,
  extra: Partial<NemoTextChunk> = {}
): NemoTextChunk => ({
  text,
  pauseAfterMs: 0,
  paragraphIndex: 0,
  chunkIndex: sourceSentenceIndex,
  sourceSentenceIndex,
  sourceSentenceText: `S${sourceSentenceIndex}`,
  ...extra,
});

// --- buildNemoTimingManifest ---
assert.throws(
  () => buildNemoTimingManifest({ chunks: [chunk(0, "a")], renderedSegments: [] }),
  /nemo_timing_manifest_failed:length_mismatch/
);

{
  // Two chunks of sentence 0, then sentence 1. Pause comes from the rendered
  // segment when given, otherwise from the chunk.
  const manifest = buildNemoTimingManifest({
    chunks: [
      chunk(0, "あ", { pauseAfterMs: 500 }),
      chunk(0, "い", { pauseAfterMs: 380 }),
      chunk(1, "う", { paragraphIndex: 1, chunkIndex: 7 }),
    ],
    renderedSegments: [
      { durationSeconds: 1.0, pauseAfterMs: 100 },
      { durationSeconds: 2.0 },
      { durationSeconds: 0.5 },
    ],
  });
  assert.equal(manifest.version, 1);
  assert.equal(typeof manifest.generatedAt, "string");
  assert.equal(manifest.audioSegments, undefined);
  assert.deepEqual(manifest.sentenceTimings, [
    {
      sentenceIndex: 0,
      paragraphIndex: 0,
      chunkIndex: 0,
      timeSeconds: 0,
      // Not the summed duration (3.1) but the gap to the next sentence start
      // (1.0 + 0.1 + 2.0 + 0.38 = 3.48).
      durationSeconds: 3.48,
      targetText: "S0",
      spokenText: "あい",
      timingSource: "estimated",
      matchConfidence: 0.72,
    },
    {
      sentenceIndex: 1,
      paragraphIndex: 1,
      chunkIndex: 7,
      timeSeconds: 3.48,
      durationSeconds: 0.5,
      targetText: "S1",
      spokenText: "う",
      timingSource: "estimated",
      matchConfidence: 0.72,
    },
  ]);
}

{
  // Very short last sentence is raised to 0.08 seconds.
  const manifest = buildNemoTimingManifest({
    chunks: [chunk(0, "a")],
    renderedSegments: [{ durationSeconds: 0.01 }],
  });
  assert.equal(manifest.sentenceTimings[0].durationSeconds, 0.08);
}

{
  const empty = buildNemoTimingManifest({ chunks: [], renderedSegments: [] });
  assert.deepEqual(empty.sentenceTimings, []);
}

// --- attachNemoGeneratedAudioSegments ---
{
  const base = buildNemoTimingManifest({ chunks: [], renderedSegments: [] });
  // No valid segment: the same manifest object comes back.
  assert.equal(
    attachNemoGeneratedAudioSegments(base, [
      { segmentIndex: -1, startTimeSeconds: 0, durationSeconds: 1, audioPublicUrl: "u" },
      { segmentIndex: 0, startTimeSeconds: 0, durationSeconds: 1, audioPublicUrl: "  " },
      { segmentIndex: 1, startTimeSeconds: Number.NaN, durationSeconds: 1, audioPublicUrl: "u" },
    ]),
    base
  );

  const attached = attachNemoGeneratedAudioSegments(base, [
    { segmentIndex: 2, startTimeSeconds: 1.23456, durationSeconds: 0.9999, audioPublicUrl: " b.wav " },
    { segmentIndex: 0, startTimeSeconds: 0, durationSeconds: 1.2344, audioPublicUrl: "a.wav" },
    { segmentIndex: 1, startTimeSeconds: -1, durationSeconds: 1, audioPublicUrl: "x.wav" },
  ]);
  assert.equal(attached.version, 2);
  assert.notEqual(attached, base);
  assert.deepEqual(attached.audioSegments, [
    { segmentIndex: 0, startTimeSeconds: 0, durationSeconds: 1.234, audioPublicUrl: "a.wav" },
    { segmentIndex: 2, startTimeSeconds: 1.235, durationSeconds: 1, audioPublicUrl: "b.wav" },
  ]);
  // The input manifest is not changed.
  assert.equal(base.version, 1);
}

// --- buildNemoTimingPublicUrlFromAudioPublicUrl ---
assert.equal(buildNemoTimingPublicUrlFromAudioPublicUrl("   "), null);
assert.equal(
  buildNemoTimingPublicUrlFromAudioPublicUrl(" https://x.test/a/b.WAV "),
  "https://x.test/a/b.timing.json"
);
assert.equal(
  buildNemoTimingPublicUrlFromAudioPublicUrl("https://x.test/a/b.mp3"),
  "https://x.test/a/b.mp3.timing.json"
);
// A query string after .wav is not recognised as a .wav ending.
assert.equal(
  buildNemoTimingPublicUrlFromAudioPublicUrl("https://x.test/a.wav?v=1"),
  "https://x.test/a.wav?v=1.timing.json"
);

// --- parseNemoGeneratedSentenceTimings ---
assert.deepEqual(parseNemoGeneratedSentenceTimings(null), []);
assert.deepEqual(parseNemoGeneratedSentenceTimings([]), []);
assert.deepEqual(parseNemoGeneratedSentenceTimings({ sentenceTimings: "x" }), []);
assert.deepEqual(
  parseNemoGeneratedSentenceTimings({
    sentenceTimings: [
      null,
      [1],
      // Missing field -> dropped.
      { sentenceIndex: 9, paragraphIndex: 0, chunkIndex: 0, timeSeconds: 1 },
      // Negative -> dropped.
      { sentenceIndex: 8, paragraphIndex: 0, chunkIndex: 0, timeSeconds: -1, durationSeconds: 1 },
      {
        sentenceIndex: "2",
        paragraphIndex: 0,
        chunkIndex: 0,
        timeSeconds: 1,
        durationSeconds: 0.5,
        targetText: "  t2 ",
        spokenText: 5,
        timingSource: " aligned_word ",
        matchConfidence: "0.9",
      },
      {
        sentenceIndex: 1,
        paragraphIndex: 0,
        chunkIndex: 0,
        timeSeconds: 1,
        durationSeconds: 0.5,
        timingSource: "other",
        matchConfidence: -0.1,
      },
      // null numbers become 0 (Number(null) === 0) and are kept.
      {
        sentenceIndex: null,
        paragraphIndex: null,
        chunkIndex: "",
        timeSeconds: null,
        durationSeconds: null,
      },
    ],
  }),
  [
    {
      sentenceIndex: 0,
      paragraphIndex: 0,
      chunkIndex: 0,
      timeSeconds: 0,
      durationSeconds: 0,
      targetText: "",
      spokenText: "",
    },
    {
      sentenceIndex: 1,
      paragraphIndex: 0,
      chunkIndex: 0,
      timeSeconds: 1,
      durationSeconds: 0.5,
      targetText: "",
      spokenText: "",
    },
    {
      sentenceIndex: 2,
      paragraphIndex: 0,
      chunkIndex: 0,
      timeSeconds: 1,
      durationSeconds: 0.5,
      targetText: "t2",
      spokenText: "",
      timingSource: "aligned_word",
      matchConfidence: 0.9,
    },
  ]
);

// --- parseNemoGeneratedAudioSegments ---
assert.deepEqual(parseNemoGeneratedAudioSegments(undefined), []);
assert.deepEqual(
  parseNemoGeneratedAudioSegments({
    audioSegments: [
      { segmentIndex: 1, startTimeSeconds: 2, durationSeconds: 1, audioPublicUrl: " b " },
      { segmentIndex: 0, startTimeSeconds: 0, durationSeconds: 2, audioPublicUrl: "a" },
      { segmentIndex: 2, startTimeSeconds: 3, durationSeconds: 1, audioPublicUrl: "" },
      { segmentIndex: 3, startTimeSeconds: 3, durationSeconds: -1, audioPublicUrl: "c" },
      { segmentIndex: 4, startTimeSeconds: 3, audioPublicUrl: "d" },
      "x",
    ],
  }),
  [
    { segmentIndex: 0, startTimeSeconds: 0, durationSeconds: 2, audioPublicUrl: "a" },
    { segmentIndex: 1, startTimeSeconds: 2, durationSeconds: 1, audioPublicUrl: "b" },
  ]
);

console.log("nemo timing tests passed");
