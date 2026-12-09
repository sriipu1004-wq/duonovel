import assert from "node:assert/strict";

// Characterization test: pins current behavior only (leftover common work 2).
// The limits are read from the environment at import time, so the variables
// are cleared first and the module is imported afterwards.

for (const name of [
  "EPISODE_TRANSLATION_ENABLED",
  "EPISODE_TRANSLATION_DAILY_MAX_REQUESTS",
  "EPISODE_TRANSLATION_DAILY_MAX_ESTIMATED_COST_JPY",
  "EPISODE_TRANSLATION_MAX_SOURCE_CHARS",
  "PUBLIC_DOMAIN_TRANSLATION_MAX_SOURCE_CHARS",
  "EPISODE_TRANSLATION_ESTIMATED_INPUT_JPY_PER_1K_TOKENS",
  "EPISODE_TRANSLATION_ESTIMATED_OUTPUT_JPY_PER_1K_TOKENS",
  "EPISODE_TRANSLATION_ACTUAL_USD_JPY_RATE",
]) {
  delete process.env[name];
}

async function main() {
  const {
    EPISODE_TRANSLATION_LIMITS,
    estimateEpisodeTranslationGuardrailCostJpy,
    estimateEpisodeTranslationTokens,
  } = await import("../src/lib/translation/episodeTranslationGenerateLimits");

  assert.deepEqual(EPISODE_TRANSLATION_LIMITS, {
    enabled: true,
    dailyMaxRequests: 200,
    dailyMaxEstimatedCostJpy: 100,
    maxSourceChars: 8000,
    publicDomainMaxSourceChars: 40000,
    estimatedInputJpyPer1kTokens: 0.2,
    estimatedOutputJpyPer1kTokens: 1,
    actualUsdJpyRate: 160,
  });

  // Long-context models (gpt-5.4 / 5.5 / 5.6 and their suffixed names) count the
  // reference once; others once per 900 source characters.
  assert.deepEqual(
    estimateEpisodeTranslationTokens({ sourceChars: 1000, consistencyReferenceChars: 100, model: "gpt-5.4-mini" }),
    { inputTokens: 1200 + 800 + 120, outputTokens: 900 + 400 },
  );
  assert.deepEqual(
    estimateEpisodeTranslationTokens({ sourceChars: 1000, consistencyReferenceChars: 100, model: "gpt-5.6" }),
    { inputTokens: 2120, outputTokens: 1300 },
  );
  assert.deepEqual(
    estimateEpisodeTranslationTokens({ sourceChars: 1000, consistencyReferenceChars: 100, model: "gpt-4.1-mini" }),
    { inputTokens: 1200 + 800 + 120 * 2, outputTokens: 1300 },
  );
  // "gpt-5.40" is not a long-context name; "gpt-5.3" neither.
  assert.equal(
    estimateEpisodeTranslationTokens({ sourceChars: 1800, consistencyReferenceChars: 10, model: "gpt-5.40" }).inputTokens,
    2160 + 800 + 12 * 2,
  );
  assert.equal(
    estimateEpisodeTranslationTokens({ sourceChars: 1801, consistencyReferenceChars: 10, model: "gpt-5.3" }).inputTokens,
    Math.ceil(1801 * 1.2) + 800 + 12 * 3,
  );
  // Zero source still reserves the fixed overhead.
  assert.deepEqual(
    estimateEpisodeTranslationTokens({ sourceChars: 0, consistencyReferenceChars: 0, model: "x" }),
    { inputTokens: 800, outputTokens: 400 },
  );

  // Guardrail cost: 0.2 JPY / 1k input + 1 JPY / 1k output, rounded up to 0.001.
  assert.equal(estimateEpisodeTranslationGuardrailCostJpy(1000, 1000), 1.2);
  // 0.424 + 1.3 is 1.7240000000000002 in floating point, so the ceil gives 1.725.
  assert.equal(estimateEpisodeTranslationGuardrailCostJpy(2120, 1300), 1.725);
  assert.equal(estimateEpisodeTranslationGuardrailCostJpy(1, 1), 0.002);
  assert.equal(estimateEpisodeTranslationGuardrailCostJpy(0, 0), 0);

  console.log("episode-translation-estimate: PASS");
}

void main();
