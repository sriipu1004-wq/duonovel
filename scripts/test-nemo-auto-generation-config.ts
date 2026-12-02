import assert from "node:assert/strict";
import Module from "node:module";

// Characterization test: pins current behavior only (leftover common work 2).
// Only fake, non-secret values are set; every variable is cleared first and
// restored at the end. No Supabase client is created.

// `server-only` throws outside a React Server Components bundle; stub only that marker module.
const moduleWithLoad = Module as unknown as {
  _load: (request: string, parent: unknown, isMain: boolean) => unknown;
};
const originalLoad = moduleWithLoad._load;
moduleWithLoad._load = function (request, parent, isMain) {
  if (request === "server-only") return {};
  return originalLoad.call(this, request, parent, isMain);
};

const KEYS = [
  "VOICEVOX_NEMO_AUTOGEN_USER_ID",
  "VOICEVOX_NEMO_AUTOGEN_NARRATOR_NAME",
  "VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID",
  "VOICEVOX_NEMO_DEFAULT_SPEAKER",
] as const;
const saved = new Map(KEYS.map((key) => [key, process.env[key]]));

async function main() {
  const { resolveNemoAutoGenerationConfig } =
    await import("../src/lib/recording/nemoAutoGeneration");

  function withEnv(values: Partial<Record<(typeof KEYS)[number], string>>) {
    for (const key of KEYS) delete process.env[key];
    Object.assign(process.env, values);
    return resolveNemoAutoGenerationConfig();
  }

  try {
    // Nothing set -> null.
    assert.equal(withEnv({}), null);
    // A speaker without a user -> null; a user without a speaker -> null.
    assert.equal(withEnv({ VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: "3" }), null);
    assert.equal(withEnv({ VOICEVOX_NEMO_AUTOGEN_USER_ID: "user-1" }), null);
    assert.equal(
      withEnv({
        VOICEVOX_NEMO_AUTOGEN_USER_ID: "   ",
        VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: "3",
      }),
      null,
    );

    // Values are trimmed; the narrator name has a default.
    assert.deepEqual(
      withEnv({
        VOICEVOX_NEMO_AUTOGEN_USER_ID: " user-1 ",
        VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: " 3 ",
      }),
      {
        userId: "user-1",
        narratorName: "VOICEVOX Nemo / ノーマル",
        speakerId: 3,
      },
    );
    assert.deepEqual(
      withEnv({
        VOICEVOX_NEMO_AUTOGEN_USER_ID: "user-1",
        VOICEVOX_NEMO_AUTOGEN_NARRATOR_NAME: "  ",
        VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: "0",
      }),
      {
        userId: "user-1",
        narratorName: "VOICEVOX Nemo / ノーマル",
        speakerId: 0,
      },
    );
    assert.equal(
      withEnv({
        VOICEVOX_NEMO_AUTOGEN_USER_ID: "user-1",
        VOICEVOX_NEMO_AUTOGEN_NARRATOR_NAME: " 名前 ",
        VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: "2",
      })?.narratorName,
      "名前",
    );

    // An invalid speaker falls back to the default speaker; both invalid -> null.
    for (const bad of ["-1", "1.5", "abc"]) {
      assert.equal(
        withEnv({
          VOICEVOX_NEMO_AUTOGEN_USER_ID: "user-1",
          VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: bad,
          VOICEVOX_NEMO_DEFAULT_SPEAKER: "7",
        })?.speakerId,
        7,
        bad,
      );
      assert.equal(
        withEnv({
          VOICEVOX_NEMO_AUTOGEN_USER_ID: "user-1",
          VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: bad,
        }),
        null,
        bad,
      );
    }
    // The default speaker is used as written (not trimmed); Number() accepts
    // surrounding spaces, "1.0" and hex.
    assert.equal(
      withEnv({
        VOICEVOX_NEMO_AUTOGEN_USER_ID: "u",
        VOICEVOX_NEMO_DEFAULT_SPEAKER: " 4 ",
      })?.speakerId,
      4,
    );
    assert.equal(
      withEnv({
        VOICEVOX_NEMO_AUTOGEN_USER_ID: "u",
        VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: "1.0",
      })?.speakerId,
      1,
    );
    assert.equal(
      withEnv({
        VOICEVOX_NEMO_AUTOGEN_USER_ID: "u",
        VOICEVOX_NEMO_AUTOGEN_SPEAKER_ID: "0x10",
      })?.speakerId,
      16,
    );
  } finally {
    for (const key of KEYS) {
      const value = saved.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }

  console.log("nemo auto generation config tests passed");
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
