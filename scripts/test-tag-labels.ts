import assert from "node:assert/strict";
import {
  canonicalizeTagLabel,
  canonicalizeTagList,
  getKnownTagOptions,
  localizeTagLabel,
  localizeTagList,
} from "../src/i18n/tagLabels";

// Characterization test: pins current behavior only (leftover common work 2).

// "#" prefixes are stripped; labels and aliases map to the canonical name.
assert.equal(canonicalizeTagLabel("#ホラー"), "ホラー");
assert.equal(canonicalizeTagLabel("##Horror"), "ホラー");
assert.equal(canonicalizeTagLabel(" horror "), "ホラー");
assert.equal(canonicalizeTagLabel("Rainy  night"), "雨の夜");
assert.equal(canonicalizeTagLabel("Violence"), "暴力描写あり");
// Unknown tags: "#" stripped, case and inner spaces kept.
assert.equal(canonicalizeTagLabel("#My  Tag"), "My  Tag");
assert.equal(canonicalizeTagLabel("#"), "");

// Minute tags in any locale become "<n>分".
assert.equal(canonicalizeTagLabel("10分"), "10分");
assert.equal(canonicalizeTagLabel("#15 min"), "15分");
assert.equal(canonicalizeTagLabel("5MINUTES"), "5分");
assert.equal(canonicalizeTagLabel("20분"), "20分");
assert.equal(canonicalizeTagLabel("1.5分"), "1.5分"); // not a minute tag: unchanged
assert.equal(localizeTagLabel("10分", "en"), "10 min");
assert.equal(localizeTagLabel("#10 min", "ko"), "#10분");
assert.equal(localizeTagLabel("10분", "ja"), "10分");

// Localize keeps a leading "#" only when the input had one.
assert.equal(localizeTagLabel("#ホラー", "en"), "#Horror");
assert.equal(localizeTagLabel("ホラー", "ko"), "공포");
assert.equal(localizeTagLabel("#unknown", "en"), "#unknown");
assert.deepEqual(localizeTagList(["癒し", "#通勤"], "en"), ["Comfort", "#Commute"]);

// Lists: canonicalized, empty dropped, duplicates removed (case-insensitive key).
assert.deepEqual(
  canonicalizeTagList(["#Horror", "ホラー", "#", "Foo", "foo", "10 min", "10分"]),
  ["ホラー", "Foo", "10分"]
);

// Known options exclude R18 but keep the violence warning tag.
const options = getKnownTagOptions("en");
assert.equal(options.some((option) => option.canonical === "R18"), false);
assert.equal(options.some((option) => option.canonical === "暴力描写あり"), true);
assert.deepEqual(options[0], { canonical: "AI生成", label: "AI generated" });
assert.equal(canonicalizeTagLabel("r18"), "R18");

console.log("tag-labels: PASS");
