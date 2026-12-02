import assert from "node:assert/strict";
import { UI_LOCALE_COOKIE } from "../src/i18n/config";
import { writeUiLocaleCookie } from "../src/i18n/uiLocaleCookie";

// Characterization test: pins current behavior only (leftover common work 2).
// Uses a minimal fake document; restores the global afterwards.

const globals = globalThis as { document?: unknown };
const previous = globals.document;
const fake = { cookie: "" };
globals.document = fake;
try {
  assert.equal(UI_LOCALE_COOKIE, "libread-ui-locale");
  writeUiLocaleCookie("ko");
  assert.equal(fake.cookie, "libread-ui-locale=ko; Path=/; Max-Age=31536000; SameSite=Lax");
  writeUiLocaleCookie("en");
  assert.equal(fake.cookie, "libread-ui-locale=en; Path=/; Max-Age=31536000; SameSite=Lax");
  // One year in seconds.
  assert.equal(31536000, 365 * 24 * 60 * 60);
} finally {
  if (previous === undefined) delete globals.document;
  else globals.document = previous;
}

console.log("ui-locale-cookie: PASS");
