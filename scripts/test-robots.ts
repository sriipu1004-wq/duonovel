import assert from "node:assert/strict";
import robots from "../src/app/robots";

// Characterization test: pins current behavior only (leftover common work 2).
// The existing test:author-ai-data-use only reads the source text; this calls
// the function and pins the whole crawl policy.

assert.deepEqual(robots(), {
  rules: [
    {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/auth/callback", "/library", "/en/library", "/ko/library"],
    },
  ],
  sitemap: "https://www.syosetu-libread.com/sitemap.xml",
});

console.log("robots: PASS");
