import assert from "node:assert/strict";
import {
  NARRATION_STOPPED_CHANGED_EVENT,
  narrationStoppedStorageKey,
  readNarrationStopped,
  readWebSpeechDisplaySettings,
  readWebSpeechSettings,
  writeNarrationStopped,
  writeWebSpeechDisplaySettings,
  writeWebSpeechSettings,
} from "../src/lib/playback/webSpeechPreferences";

// Characterization test: pins current behavior only (leftover common work 2).
// A minimal in-memory window/localStorage stands in for the browser.

const DEFAULT_SPEECH = { voiceURI: "", pitch: 1, volume: 1, rate: 1, autoAdvance: true };
const DEFAULT_DISPLAY = { fontScale: 1.06, lineHeight: "normal", hideEffects: false, showMarker: true };

// --- Without window (server): defaults, writes are no-ops ---
assert.equal(typeof (globalThis as { window?: unknown }).window, "undefined");
assert.equal(readNarrationStopped("s1"), false);
assert.deepEqual(readWebSpeechSettings("s1"), DEFAULT_SPEECH);
assert.deepEqual(readWebSpeechDisplaySettings("s1"), DEFAULT_DISPLAY);
writeNarrationStopped("s1", true);
writeWebSpeechSettings(DEFAULT_SPEECH);
writeWebSpeechDisplaySettings(DEFAULT_DISPLAY as never);

// The key no longer depends on the series.
assert.equal(narrationStoppedStorageKey("a"), "duonovel:web-speech-stopped");
assert.equal(narrationStoppedStorageKey("b"), narrationStoppedStorageKey("a"));

// --- Fake browser window ---
const store = new Map<string, string>();
const events: Array<{ type: string; detail: unknown }> = [];
let throwOnStorage = false;
const localStorage = {
  getItem(key: string) {
    if (throwOnStorage) throw new Error("blocked");
    return store.has(key) ? store.get(key)! : null;
  },
  setItem(key: string, value: string) {
    if (throwOnStorage) throw new Error("blocked");
    store.set(key, String(value));
  },
};
(globalThis as Record<string, unknown>).window = {
  localStorage,
  dispatchEvent(event: CustomEvent) {
    events.push({ type: event.type, detail: event.detail });
    return true;
  },
};

// --- narration stopped ---
assert.equal(readNarrationStopped("s1"), false);
// A legacy per-series value is copied to the global key and used.
store.set("duonovel:web-speech-stopped:s1", "true");
assert.equal(readNarrationStopped("s1"), true);
assert.equal(store.get("duonovel:web-speech-stopped"), "true");
// After that the global value wins for every series.
assert.equal(readNarrationStopped("other"), true);

writeNarrationStopped("s1", false);
assert.equal(store.get("duonovel:web-speech-stopped"), "false");
assert.equal(readNarrationStopped("s1"), false);
assert.deepEqual(events, [
  { type: NARRATION_STOPPED_CHANGED_EVENT, detail: { value: false } },
]);
assert.equal(NARRATION_STOPPED_CHANGED_EVENT, "duonovel:narration-stopped-changed");

// --- speech settings ---
store.clear();
assert.deepEqual(readWebSpeechSettings("s1"), DEFAULT_SPEECH);
// Legacy per-series key is read when the global one is missing (not copied).
store.set(
  "duonovel:web-speech-settings:s1",
  JSON.stringify({ voiceURI: "v", pitch: 5, volume: -1, rate: 0.1, autoAdvance: false })
);
assert.deepEqual(readWebSpeechSettings("s1"), {
  voiceURI: "v",
  pitch: 1.3,
  volume: 0,
  rate: 0.7,
  autoAdvance: false,
});
assert.equal(store.has("duonovel:web-speech-settings"), false);
// Non-numeric values become 1 (not the range minimum); other autoAdvance values -> true.
store.set(
  "duonovel:web-speech-settings",
  JSON.stringify({ voiceURI: 3, pitch: "x", volume: "0.5", autoAdvance: "no" })
);
assert.deepEqual(readWebSpeechSettings("s1"), {
  voiceURI: "",
  pitch: 1,
  volume: 0.5,
  rate: 1,
  autoAdvance: true,
});
store.set("duonovel:web-speech-settings", "{broken");
assert.deepEqual(readWebSpeechSettings("s1"), DEFAULT_SPEECH);

writeWebSpeechSettings({ voiceURI: "v2", pitch: 0.1, volume: 2, rate: 9, autoAdvance: true });
assert.deepEqual(JSON.parse(store.get("duonovel:web-speech-settings")!), {
  voiceURI: "v2",
  pitch: 0.8,
  volume: 1,
  rate: 1.5,
  autoAdvance: true,
});

// --- display settings ---
store.clear();
assert.deepEqual(readWebSpeechDisplaySettings("s1"), DEFAULT_DISPLAY);
store.set(
  "duonovel:web-speech-display:s1",
  JSON.stringify({ fontScale: 3, lineHeight: "wide", hideEffects: true, showMarker: false })
);
assert.deepEqual(readWebSpeechDisplaySettings("s1"), {
  fontScale: 1.4,
  lineHeight: "wide",
  hideEffects: true,
  showMarker: false,
});
store.set(
  "duonovel:web-speech-display",
  JSON.stringify({ fontScale: "big", lineHeight: "huge", hideEffects: "yes", showMarker: 0 })
);
// A non-numeric fontScale becomes 1, not the 1.06 default.
assert.deepEqual(readWebSpeechDisplaySettings("s1"), {
  fontScale: 1,
  lineHeight: "normal",
  hideEffects: false,
  showMarker: true,
});
// Display settings are written as given (no clamping on write).
writeWebSpeechDisplaySettings({ fontScale: 9, lineHeight: "compact", hideEffects: true, showMarker: true });
assert.deepEqual(JSON.parse(store.get("duonovel:web-speech-display")!), {
  fontScale: 9,
  lineHeight: "compact",
  hideEffects: true,
  showMarker: true,
});
assert.equal(readWebSpeechDisplaySettings("s1").fontScale, 1.4);

// --- storage errors are swallowed ---
throwOnStorage = true;
assert.equal(readNarrationStopped("s1"), false);
assert.deepEqual(readWebSpeechSettings("s1"), DEFAULT_SPEECH);
assert.deepEqual(readWebSpeechDisplaySettings("s1"), DEFAULT_DISPLAY);
const before = events.length;
writeNarrationStopped("s1", true);
assert.equal(events.length, before);
writeWebSpeechSettings(DEFAULT_SPEECH);
writeWebSpeechDisplaySettings(DEFAULT_DISPLAY as never);

delete (globalThis as Record<string, unknown>).window;
console.log("web speech preferences tests passed");
