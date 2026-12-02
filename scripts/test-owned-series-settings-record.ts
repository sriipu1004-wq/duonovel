import assert from "node:assert/strict";
import { settingsRecord } from "../src/lib/write/ownedSeriesPayload";

// Characterization test: pins current behavior only (leftover common work 2).
// settingsRecord reads series/episode settings that may be stored as an object
// or as a JSON string.

const object = { a: 1 };
// Plain objects are returned as is (same reference, not copied).
assert.equal(settingsRecord(object), object);
assert.deepEqual(settingsRecord('{"a":1,"b":{"c":2}}'), { a: 1, b: { c: 2 } });
assert.deepEqual(settingsRecord(" {} "), {});

for (const value of [
  null,
  undefined,
  0,
  1,
  true,
  [],
  [1],
  "",
  "null",
  "[1]",
  '"text"',
  "1",
  "{broken",
]) {
  assert.equal(settingsRecord(value), null, JSON.stringify(value));
}

// Non-plain objects pass the object check.
const date = new Date(0);
assert.equal(settingsRecord(date), date);

console.log("owned series settings record tests passed");
