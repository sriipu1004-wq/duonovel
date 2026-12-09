import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import AuthorProfileLists, { type AuthorWork } from "../src/features/authorProfile/AuthorProfileLists";

// Characterization test: pins current behavior only (leftover common work 2).
// Server render only: the stored order (localStorage) and the order buttons
// run in the browser, so the first render is always "updated" order.

const work = (id: string, updatedAt: string, extra: Partial<AuthorWork> = {}): AuthorWork => ({
  id,
  title: `T-${id}`,
  summary: `S-${id}`,
  episode: 1,
  updatedAt,
  popularity: 0,
  ...extra,
});

function sections(html: string) {
  return html.split("<section").slice(1);
}
const titles = (section: string) => [...section.matchAll(/<h3[^>]*>([^<]*)<\/h3>/g)].map((m) => m[1]);
const hrefs = (section: string) => [...section.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);

{
  const html = renderToStaticMarkup(<AuthorProfileLists authorId="a b" works={[]} narrations={[]} />);
  const [works, narrations] = sections(html);
  assert.match(works, /この作者の公開作品/);
  assert.match(narrations, /この作者の朗読作品/);
  // Empty lists show a message; list links carry the encoded author id and the order.
  for (const section of [works, narrations]) assert.match(section, /まだ公開中の作品がない。/);
  assert.deepEqual(hrefs(works), ["/search/author/a%20b?order=updated"]);
  assert.deepEqual(hrefs(narrations), ["/search/reader/a%20b?order=updated"]);
}

{
  // Newest first, at most 5; an unparsable date counts as the oldest.
  const items = [
    work("w1", "2026-01-01T00:00:00Z", { popularity: 99 }),
    work("w2", "2026-03-01T00:00:00Z"),
    work("w3", "not a date"),
    work("w4", "2026-02-01T00:00:00Z"),
    work("w5", "2026-05-01T00:00:00Z"),
    work("w6", "2026-04-01T00:00:00Z", { episode: null }),
  ];
  const html = renderToStaticMarkup(<AuthorProfileLists authorId="a1" works={items} narrations={[]} />);
  const [works] = sections(html);
  assert.deepEqual(titles(works), ["T-w5", "T-w6", "T-w2", "T-w4", "T-w1"]);
  // A work without an episode has no read link.
  assert.deepEqual(hrefs(works), [
    "/search/author/a1?order=updated",
    "/works/w5",
    "/read/w5/1",
    "/works/w6",
    "/works/w2",
    "/read/w2/1",
    "/works/w4",
    "/read/w4/1",
    "/works/w1",
    "/read/w1/1",
  ]);
  assert.match(works, />読む<\/a>/);
  assert.doesNotMatch(works, /朗読 /);
}

{
  const html = renderToStaticMarkup(
    <AuthorProfileLists
      authorId="a1"
      works={[]}
      narrations={[work("n1", "2026-01-01T00:00:00Z", { narrationCount: 2, likes: 3 })]}
    />
  );
  const [, narrations] = sections(html);
  // Missing counts show 0; the link label is 聞く.
  assert.match(narrations, /朗読 2件 \/ いいね 3 \/ 再生 0/);
  assert.match(narrations, /href="\/read\/n1\/1"[^>]*>聞く<\/a>/);
}

console.log("author profile lists tests passed");
