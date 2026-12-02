import assert from "node:assert/strict";
import {
  clampBilingualReaderHeight,
  MAX_BILINGUAL_READER_HEIGHT,
  MIN_BILINGUAL_READER_HEIGHT,
} from "../src/features/playback/BilingualHeightHandle";

// Characterization test: pins current behavior only (leftover common work 2).
// The drag handle itself (pointer and keyboard events) is not covered here.

assert.equal(MIN_BILINGUAL_READER_HEIGHT, 320);
assert.equal(MAX_BILINGUAL_READER_HEIGHT, 1440);
assert.equal(clampBilingualReaderHeight(600), 600);
assert.equal(clampBilingualReaderHeight(600.5), 600.5); // not rounded
assert.equal(clampBilingualReaderHeight(0), 320);
assert.equal(clampBilingualReaderHeight(-50), 320);
assert.equal(clampBilingualReaderHeight(5000), 1440);
// Non-finite values go to the minimum, including +Infinity.
assert.equal(clampBilingualReaderHeight(Number.NaN), 320);
assert.equal(clampBilingualReaderHeight(Number.POSITIVE_INFINITY), 320);
assert.equal(clampBilingualReaderHeight(Number.NEGATIVE_INFINITY), 320);

console.log("bilingual reader height tests passed");
