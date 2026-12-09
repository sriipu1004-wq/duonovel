import assert from "node:assert/strict";
import { regionBlockedHtml, regionBlockedMessage } from "../src/lib/rights/regionRestriction";

// Characterization test: pins current behavior only (leftover common work 2).
// regionBlockedHtml is covered by test-region-restriction; this pins the
// message choice by locale.

const JA = "この作品は、お住まいの国・地域ではまだ著作権の保護期間中のため、公開していません。";
assert.equal(regionBlockedMessage("ja"), JA);
assert.equal(
  regionBlockedMessage("en"),
  "This work is still under copyright in your country or region, so it is not available here."
);
assert.equal(
  regionBlockedMessage("ko"),
  "이 작품은 귀하의 국가·지역에서 아직 저작권 보호 기간 중이므로 공개하지 않습니다."
);
// Unknown, empty or missing locales fall back to Japanese; matching is exact.
for (const locale of [null, undefined, "", "fr", "EN", " en"]) {
  assert.equal(regionBlockedMessage(locale), JA, String(locale));
}

// The HTML page carries the same message (escaped) and a localized home link.
assert.ok(regionBlockedHtml("ko").includes(regionBlockedMessage("ko")));
assert.ok(regionBlockedHtml("ko").includes('<a href="/ko">'));
assert.ok(regionBlockedHtml(null).includes('<a href="/">'));

console.log("region blocked message tests passed");
