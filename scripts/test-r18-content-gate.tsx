import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import R18ContentGate from "../src/components/content/R18ContentGate";

// Characterization test: pins current behavior only (leftover common work 2).
// Pins what the R18 gate page shows; it does not decide who sees the gate.

function render(locale: "ja" | "en" | "ko", signedIn: boolean, returnHref = "/read/s-1/2?x=1") {
  const html = renderToStaticMarkup(
    <R18ContentGate signedIn={signedIn} returnHref={returnHref} locale={locale} />
  );
  const links = [...html.matchAll(/<a [^>]*href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map((m) => [m[1], m[2]]);
  return { html, links };
}

// The gate page is marked R18 and not ad-eligible.
{
  const { html } = render("ja", false);
  assert.match(html, /^<main data-content-rating="r18" data-ad-eligible="false"/);
  assert.match(html, />R18<\/span>/);
}

// Signed in: link to the display settings of the account page.
assert.deepEqual(render("ja", true).links, [
  ["/mypage#content-display", "表示設定を開く"],
  ["/", "TOPへ戻る"],
]);
assert.deepEqual(render("en", true).links, [
  ["/en/mypage#content-display", "Open display settings"],
  ["/en", "Back to home"],
]);
assert.deepEqual(render("ko", true).links, [
  ["/ko/mypage#content-display", "표시 설정 열기"],
  ["/ko", "홈으로 돌아가기"],
]);

// Signed out: login with the localized return path (query kept, encoded).
assert.deepEqual(render("ja", false).links, [
  ["/login?next=%2Fread%2Fs-1%2F2%3Fx%3D1", "ログインして設定する"],
  ["/", "TOPへ戻る"],
]);
assert.deepEqual(render("en", false).links, [
  ["/en/login?next=%2Fen%2Fread%2Fs-1%2F2%3Fx%3D1", "Sign in to configure"],
  ["/en", "Back to home"],
]);
assert.deepEqual(render("ko", false).links, [
  ["/ko/login?next=%2Fko%2Fread%2Fs-1%2F2%3Fx%3D1", "로그인하고 설정하기"],
  ["/ko", "홈으로 돌아가기"],
]);

console.log("r18 content gate tests passed");
