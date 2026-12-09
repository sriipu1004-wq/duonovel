import assert from "node:assert/strict";
import { sortBgmLibraryTracksByFavorites, type BgmLibraryTrack } from "../src/lib/bgm/bgmLibrary";

// Characterization test: pins current behavior only (leftover common work 2).
// test:bgm-library covers the rest of bgmLibrary; this calls the favorites sort.

const track = (id: string): BgmLibraryTrack => ({
  id,
  slug: id,
  title: id,
  description: "",
  mood: "",
  useCase: "",
  durationLabel: "",
  loopable: true,
  audioPath: "",
  sourceLabel: "",
  rightsLabel: "",
  tags: [],
  isActive: true,
  sortOrder: 0,
});
const tracks = ["a", "b", "c", "d"].map(track);
const ids = (list: BgmLibraryTrack[]) => list.map((item) => item.id);

// No favorites: a copy in the same order.
const copy = sortBgmLibraryTracksByFavorites(tracks, []);
assert.deepEqual(ids(copy), ["a", "b", "c", "d"]);
assert.notEqual(copy, tracks);

// Favorites first, each group keeps the library order (not the favorites order).
assert.deepEqual(ids(sortBgmLibraryTracksByFavorites(tracks, ["d", "b"])), ["b", "d", "a", "c"]);
// Unknown and repeated favorite ids change nothing.
assert.deepEqual(ids(sortBgmLibraryTracksByFavorites(tracks, ["x", "c", "c"])), ["c", "a", "b", "d"]);
// The input is not changed.
assert.deepEqual(ids(tracks), ["a", "b", "c", "d"]);

console.log("bgm-favorites-order: PASS");
