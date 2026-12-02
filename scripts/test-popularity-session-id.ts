import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  popularityForwardedIp,
  popularitySessionId,
  tokyoCalendarDate,
} from "../src/lib/popularityIngest";

// Characterization test: pins current behavior only (leftover common work 2).
// handlePopularityEvent is covered elsewhere; this pins the small helpers it
// uses to build the daily session key. A fixed test salt is set below; no real
// environment value is read.

process.env.IP_HASH_SALT = "test-salt";

// --- popularityForwardedIp: header order, first entry of a list ---
assert.equal(popularityForwardedIp(new Headers()), "unknown");
assert.equal(
  popularityForwardedIp(
    new Headers({
      "x-real-ip": "4.4.4.4",
      "cf-connecting-ip": "3.3.3.3",
      "x-vercel-forwarded-for": "2.2.2.2",
      "x-forwarded-for": " 1.1.1.1 , 9.9.9.9",
    })
  ),
  "1.1.1.1"
);
assert.equal(
  popularityForwardedIp(new Headers({ "x-forwarded-for": " ,1.1.1.1", "x-real-ip": "4.4.4.4" })),
  "4.4.4.4"
);
assert.equal(
  popularityForwardedIp(new Headers({ "cf-connecting-ip": "3.3.3.3", "x-real-ip": "4.4.4.4" })),
  "3.3.3.3"
);

// --- tokyoCalendarDate: JST (UTC+9) calendar day ---
assert.equal(tokyoCalendarDate(new Date("2026-12-01T14:59:59Z")), "2026-12-01");
assert.equal(tokyoCalendarDate(new Date("2026-12-01T15:00:00Z")), "2026-12-02");
assert.equal(tokyoCalendarDate(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
assert.match(tokyoCalendarDate(), /^\d{4}-\d{2}-\d{2}$/);

// --- popularitySessionId ---
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const now = new Date("2026-12-01T16:00:00Z"); // 2026-12-02 in JST
const ipHeaders = new Headers({ "x-forwarded-for": "1.1.1.1" });

assert.equal(
  popularitySessionId({ headers: ipHeaders, userId: "u-1", now }),
  sha("test-salt:popularity:v2:2026-12-02:user:u-1")
);
assert.equal(
  popularitySessionId({ headers: ipHeaders, userId: null, now }),
  sha("test-salt:popularity:v2:2026-12-02:ip:1.1.1.1")
);
// An empty user id falls back to the IP.
assert.equal(
  popularitySessionId({ headers: new Headers(), userId: "", now }),
  sha("test-salt:popularity:v2:2026-12-02:ip:unknown")
);
// Same actor, next JST day -> a different key.
assert.notEqual(
  popularitySessionId({ headers: ipHeaders, userId: null, now }),
  popularitySessionId({ headers: ipHeaders, userId: null, now: new Date("2026-12-02T15:00:00Z") })
);

console.log("popularity session id tests passed");
