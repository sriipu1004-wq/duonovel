import assert from "node:assert/strict";
import { mapScrollPosition, normalizeScrollAnchors } from "../src/lib/playback/bilingualScroll";

// Characterization test: pins current behavior only (leftover common work 2).
// Covers the pure anchor helpers; the DOM-bound pane functions are not called.

// Empty input stays empty.
assert.deepEqual(normalizeScrollAnchors([]), []);

// Sorted by source; the input array and its objects are not mutated.
const input = [
  { source: 200, target: 260 },
  { source: 0, target: 0 },
  { source: 100, target: 90 },
];
const inputCopy = structuredClone(input);
assert.deepEqual(normalizeScrollAnchors(input), [
  { source: 0, target: 0 },
  { source: 100, target: 90 },
  { source: 200, target: 260 },
]);
assert.deepEqual(input, inputCopy);

// Anchors whose source is within 1px of the group's first source are merged;
// the target is the running mean and the first source is kept.
assert.deepEqual(
  normalizeScrollAnchors([
    { source: 50, target: 10 },
    { source: 50.5, target: 20 },
    { source: 50.9, target: 60 },
  ]),
  [{ source: 50, target: 30 }],
);
// The 1px window is measured from the group's first anchor, not the last one.
assert.deepEqual(
  normalizeScrollAnchors([
    { source: 50, target: 10 },
    { source: 50.9, target: 20 },
    { source: 51.5, target: 30 },
  ]),
  [
    { source: 50, target: 15 },
    { source: 51.5, target: 30 },
  ],
);
// Exactly 1px apart is not merged.
assert.equal(
  normalizeScrollAnchors([
    { source: 0, target: 0 },
    { source: 1, target: 5 },
  ]).length,
  2,
);

// Targets are made non-decreasing.
assert.deepEqual(
  normalizeScrollAnchors([
    { source: 0, target: 100 },
    { source: 10, target: 40 },
    { source: 20, target: 150 },
  ]),
  [
    { source: 0, target: 100 },
    { source: 10, target: 100 },
    { source: 20, target: 150 },
  ],
);

// mapScrollPosition: no anchors returns the position unchanged.
assert.equal(mapScrollPosition([], 123), 123);

const anchors = [
  { source: 100, target: 200 },
  { source: 200, target: 400 },
  { source: 400, target: 500 },
];
// Before the first anchor and after the last one: shifted 1:1.
assert.equal(mapScrollPosition(anchors, 40), 140);
assert.equal(mapScrollPosition(anchors, 100), 200);
assert.equal(mapScrollPosition(anchors, 400), 500);
assert.equal(mapScrollPosition(anchors, 450), 550);
// Between anchors: linear interpolation.
assert.equal(mapScrollPosition(anchors, 150), 300);
assert.equal(mapScrollPosition(anchors, 200), 400);
assert.equal(mapScrollPosition(anchors, 300), 450);

// A single anchor shifts every position by the same offset.
assert.equal(mapScrollPosition([{ source: 10, target: 30 }], 0), 20);
assert.equal(mapScrollPosition([{ source: 10, target: 30 }], 25), 45);

console.log("bilingual-scroll: PASS");
