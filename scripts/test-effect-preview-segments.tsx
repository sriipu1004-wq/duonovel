import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import {
  buildBackgroundStyle,
  buildBackgroundTheme,
  buildSegments,
  buildTypographyStyle,
  renderSceneCue,
  renderSegment,
} from "../src/features/effects/EffectPreviewRenderer";
import {
  normalizeEffectSettings,
  type EffectInlineMark,
  type EffectSceneCue,
} from "../src/lib/effects/effectSettings";

// Characterization test: pins current behavior only (leftover common work 2).
// The Aozora parts of this file are covered by test-aozora-annotation-fidelity.

const mark = (
  targetText: string,
  kind: EffectInlineMark["kind"],
  value: string | null = null
): EffectInlineMark => ({ id: `${kind}-${targetText}`, targetText, kind, value, note: "" });

// --- buildSegments ---
assert.deepEqual(buildSegments("abc", []), [{ text: "abc", marks: [] }]);
{
  const bold = mark("b", "bold");
  assert.deepEqual(buildSegments("abcb", [bold]), [
    { text: "a", marks: [] },
    // Only the first occurrence is marked.
    { text: "b", marks: [bold] },
    { text: "cb", marks: [] },
  ]);
}
{
  // A blank target and a missing target are ignored.
  assert.deepEqual(buildSegments("abc", [mark("  ", "bold"), mark("z", "bold")]), [
    { text: "abc", marks: [] },
  ]);
}
{
  // A later mark inside an already marked part keeps the earlier mark.
  const bold = mark("bcd", "bold");
  const italic = mark("c", "italic");
  assert.deepEqual(buildSegments("abcde", [bold, italic]), [
    { text: "a", marks: [] },
    { text: "b", marks: [bold] },
    { text: "c", marks: [bold, italic] },
    { text: "d", marks: [bold] },
    { text: "e", marks: [] },
  ]);
}
{
  // A target spanning two existing segments is not found.
  const first = mark("bc", "bold");
  const span = mark("cd", "italic");
  assert.deepEqual(buildSegments("abcd", [first, span]), [
    { text: "a", marks: [] },
    { text: "bc", marks: [first] },
    { text: "d", marks: [] },
  ]);
}

// --- styles ---
const defaults = normalizeEffectSettings(null);
assert.deepEqual(buildTypographyStyle(defaults), {
  fontFamily: undefined,
  fontSize: undefined,
  color: undefined,
  fontWeight: undefined,
  fontStyle: undefined,
});
assert.deepEqual(
  buildTypographyStyle({
    ...defaults,
    typography: { fontFamily: "serif", fontSize: "18px", textColor: "#111", bold: true, italic: true },
  }),
  { fontFamily: "serif", fontSize: "18px", color: "#111", fontWeight: 700, fontStyle: "italic" }
);

assert.deepEqual(buildBackgroundStyle({ ...defaults, backgroundPreset: null, backgroundColor: "#abc" }), {
  backgroundColor: "#abc",
});
assert.deepEqual(buildBackgroundStyle({ ...defaults, backgroundPreset: null, backgroundColor: null }), {
  backgroundColor: undefined,
});
assert.deepEqual(buildBackgroundStyle({ ...defaults, backgroundPreset: "paper", backgroundColor: "#abc" }), {
  backgroundImage: "url(/textures/effects/soft_textured_cream_paper_surface.png)",
  backgroundRepeat: "repeat",
  backgroundSize: "720px 720px",
  backgroundPosition: "center top",
  // The preset color wins over the custom color.
  backgroundColor: "#f7f0df",
});
assert.deepEqual(buildBackgroundTheme(null), {
  frameClassName: "rounded-[28px] border border-black/10 bg-white",
  surfaceClassName: "bg-white/70",
  textClassName: "text-neutral-900",
});
assert.deepEqual(buildBackgroundTheme("paper"), {
  frameClassName: "rounded-[28px] border border-black/10 bg-white shadow-sm",
  surfaceClassName: "bg-white/20 backdrop-blur-[0.2px]",
  textClassName: "text-[#2f2416]",
});

// --- renderSegment: marks wrap in order (first mark innermost) ---
assert.equal(
  renderToStaticMarkup(renderSegment({ text: "x", marks: [mark("x", "bold"), mark("x", "italic")] }, 0)),
  '<em class="italic"><strong class="font-semibold">x</strong></em>'
);
assert.equal(
  renderToStaticMarkup(renderSegment({ text: "x", marks: [mark("x", "color")] }, 0)),
  '<span style="color:#f59e0b">x</span>'
);
assert.equal(
  renderToStaticMarkup(renderSegment({ text: "x", marks: [mark("x", "fade_out")] }, 0)),
  '<span style="opacity:0.55">x</span>'
);
{
  const shake = (value: string | null) =>
    renderToStaticMarkup(renderSegment({ text: "x", marks: [mark("x", "shake", value)] }, 0));
  assert.match(shake("強"), /--libread-shake-distance:0\.22em;--libread-shake-duration:90ms/);
  assert.match(shake("small"), /--libread-shake-distance:0\.09em;--libread-shake-duration:180ms/);
  assert.match(shake(null), /--libread-shake-distance:0\.15em;--libread-shake-duration:120ms/);
  // "strong" is checked before "small".
  assert.match(shake("strong small"), /0\.22em/);
}

// --- renderSceneCue ---
const cue = (fields: Partial<EffectSceneCue>) =>
  ({ id: "c1", label: "場面", triggerText: "", backgroundPreset: null, textAnimation: null, ...fields }) as EffectSceneCue;
assert.equal(
  renderToStaticMarkup(renderSceneCue(cue({}))),
  '<div class="rounded-full border border-black/10 bg-white px-3 py-2 text-xs text-neutral-600"><span class="font-semibold text-black">場面</span></div>'
);
assert.match(
  renderToStaticMarkup(renderSceneCue(cue({ triggerText: "扉", backgroundPreset: "paper" }))),
  /<span class="ml-2">\/ 発火: 扉 \/ 背景: paper<\/span>/
);

console.log("effect preview segments tests passed");
