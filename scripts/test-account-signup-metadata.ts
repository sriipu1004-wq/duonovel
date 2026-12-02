import assert from "node:assert/strict";
import {
  ACCOUNT_PRIVACY_VERSION,
  ACCOUNT_SIGNUP_CONSENT_VERSION,
  ACCOUNT_TERMS_VERSION,
  buildPendingAccountRegistrationMetadata,
  hasRequiredAccountRegistrationConsent,
  isAccountRegistrationCompleted,
  normalizeDisplayName,
  readAccountRegistrationConsent,
  readAccountRegistrationDisplayName,
  validateDisplayName,
} from "../src/lib/auth/accountSignupConsent";

// Characterization test: pins current behavior only (leftover common work 2).
// Covers the display-name and metadata helpers no other test calls by name
// (the next-path helper is covered elsewhere and is not touched here).

assert.equal(ACCOUNT_SIGNUP_CONSENT_VERSION, "2026-04-17");
assert.equal(ACCOUNT_TERMS_VERSION, "2026-04-17");
assert.equal(ACCOUNT_PRIVACY_VERSION, "2026-04-17");

const yes = { agreedToTerms: true, agreedToPrivacy: true, acknowledgedPublicSurface: true };
assert.equal(hasRequiredAccountRegistrationConsent(yes), true);
assert.equal(hasRequiredAccountRegistrationConsent({ ...yes, agreedToTerms: false }), false);
assert.equal(hasRequiredAccountRegistrationConsent({ ...yes, agreedToPrivacy: false }), false);
assert.equal(hasRequiredAccountRegistrationConsent({ ...yes, acknowledgedPublicSurface: false }), false);

// normalizeDisplayName: any whitespace run becomes one space, then trimmed.
assert.equal(normalizeDisplayName("  山田\t\n 太郎　"), "山田 太郎");

// validateDisplayName
assert.equal(validateDisplayName("ab"), null);
assert.equal(validateDisplayName(" a "), "ユーザー名は2文字以上で入力して。");
assert.equal(validateDisplayName("x".repeat(32)), null);
assert.equal(validateDisplayName("x".repeat(33)), "ユーザー名は32文字以内で入力して。");
// Newlines are turned into spaces before the check, so they are accepted.
assert.equal(validateDisplayName("a\nb"), null);
assert.equal(validateDisplayName("@name"), "ユーザー名の先頭に @ は使えない。");
assert.equal(validateDisplayName("na@me"), null);
assert.equal(validateDisplayName("see HTTPS://x"), "URL のような文字列はユーザー名に使えない。");
assert.equal(validateDisplayName("WWW.example"), "URL のような文字列はユーザー名に使えない。");
assert.equal(validateDisplayName("example.com"), null);

// buildPendingAccountRegistrationMetadata
assert.throws(() => buildPendingAccountRegistrationMetadata({ ...yes, displayName: "   " }), /required account registration input is missing/);
assert.throws(() => buildPendingAccountRegistrationMetadata({ ...yes, agreedToPrivacy: false, displayName: "ab" }));
const metadata = buildPendingAccountRegistrationMetadata({ ...yes, displayName: "  山田   太郎 " });
const { account_signup_consented_at: consentedAt, ...rest } = metadata;
assert.equal(typeof consentedAt, "string");
assert.ok(!Number.isNaN(Date.parse(String(consentedAt))));
assert.deepEqual(rest, {
  account_registration_method: "email_link",
  account_registration_completed: false,
  account_signup_consent_version: "2026-04-17",
  account_terms_version: "2026-04-17",
  account_privacy_version: "2026-04-17",
  account_public_profile_ack: true,
  account_public_content_ack: true,
  account_enforcement_ack: true,
  display_name_candidate: "山田 太郎",
  display_name: "山田 太郎",
});

// Readers: booleans accept true and "true" only.
assert.equal(isAccountRegistrationCompleted(null), false);
assert.equal(isAccountRegistrationCompleted({ account_registration_completed: "true" }), true);
assert.equal(isAccountRegistrationCompleted({ account_registration_completed: "TRUE" }), false);
assert.equal(isAccountRegistrationCompleted(metadata), false);
assert.equal(readAccountRegistrationDisplayName(undefined), "");
assert.equal(readAccountRegistrationDisplayName({ display_name_candidate: " ", display_name: " B " }), "B");
assert.equal(readAccountRegistrationDisplayName({ display_name_candidate: " A ", display_name: "B" }), "A");
assert.equal(readAccountRegistrationConsent(metadata, "account_enforcement_ack"), true);
assert.equal(readAccountRegistrationConsent({ account_public_profile_ack: 1 }, "account_public_profile_ack"), false);
assert.equal(readAccountRegistrationConsent("x", "account_public_content_ack"), false);

console.log("account-signup-metadata: PASS");
