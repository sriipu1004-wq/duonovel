import assert from "node:assert/strict";
import {
  getEpisodeBody,
  getEpisodeLastEditedAtValue,
  getEpisodeNumber,
  getEpisodePostedAtValue,
  getEpisodePostingStatus,
  getEpisodePublishedValue,
  getEpisodeScheduledForDate,
  getEpisodeScheduledForValue,
  getSeriesSummary,
  getSeriesTags,
  isEpisodeDraft,
  isEpisodePosted,
  isEpisodeScheduled,
  isPublishedEpisode,
  isSeriesEpisodeCommentVisible,
  isSeriesReviewVisible,
  sortEpisodes,
  type EpisodeRow,
  type SeriesRow,
} from "../src/features/write/writeShared";

// Characterization test: pins current behavior only (leftover common work 2).
// Covers the writeShared helpers that no other test calls by name.

const series = (fields: Partial<SeriesRow>): SeriesRow => ({ id: "s", ...fields }) as SeriesRow;
const episode = (fields: Record<string, unknown>): EpisodeRow => ({ id: "e", ...fields }) as EpisodeRow;

// getSeriesTags: first non-empty of tags, tag_list, tagList; strings split on , 、 and newline.
assert.deepEqual(getSeriesTags(null), []);
assert.deepEqual(getSeriesTags(series({ tags: [" a ", "", "b"] })), ["a", "b"]);
assert.deepEqual(getSeriesTags(series({ tags: "a, b、c\nd" })), ["a", "b", "c", "d"]);
assert.deepEqual(getSeriesTags(series({ tags: [], tag_list: "x" })), ["x"]);
assert.deepEqual(getSeriesTags(series({ tags: "  ", tagList: ["y"] })), ["y"]);
assert.deepEqual(getSeriesTags(series({ tags: [1, 2] as unknown as string[] })), ["1", "2"]);

// getSeriesSummary: first non-blank of summary, description, catch_copy (not trimmed).
assert.equal(getSeriesSummary(series({ summary: " ", description: " d ", catch_copy: "c" })), " d ");
assert.equal(getSeriesSummary(series({ catch_copy: "c" })), "c");
assert.equal(getSeriesSummary(series({})), "");

// Review / episode-comment visibility: default true; booleans and "true"/"false" strings.
assert.equal(isSeriesReviewVisible(null), true);
assert.equal(isSeriesReviewVisible(series({ reviews_enabled: false })), false);
assert.equal(isSeriesReviewVisible(series({ reviewsEnabled: false })), false);
assert.equal(isSeriesReviewVisible(series({ reviews_enabled: " FALSE " as unknown as boolean })), false);
assert.equal(isSeriesReviewVisible(series({ reviews_enabled: "no" as unknown as boolean })), true);
// snake_case wins when it is not null/undefined.
assert.equal(isSeriesReviewVisible(series({ reviews_enabled: true, reviewsEnabled: false })), true);
assert.equal(isSeriesEpisodeCommentVisible(undefined), true);
assert.equal(isSeriesEpisodeCommentVisible(series({ episodeCommentsEnabled: false })), false);
assert.equal(isSeriesEpisodeCommentVisible(series({ episode_comments_enabled: "false" as unknown as boolean })), false);

// getEpisodeNumber
assert.equal(getEpisodeNumber(episode({ episode_number: 3 })), 3);
assert.equal(getEpisodeNumber(episode({ episodeNumber: 4 })), 4);
assert.equal(getEpisodeNumber(episode({ episode_number: "7" })), 7);
assert.equal(getEpisodeNumber(episode({ episode_number: "x" })), 0);
assert.equal(getEpisodeNumber(episode({ episode_number: "" })), 0);
assert.equal(getEpisodeNumber(episode({ episode_number: Number.NaN })), 0);
assert.equal(getEpisodeNumber(episode({})), 0);

// getEpisodePublishedValue: is_published, then published, then posting_status.
assert.equal(getEpisodePublishedValue(episode({ is_published: false, published: true })), false);
assert.equal(getEpisodePublishedValue(episode({ published: true, posting_status: "draft" })), true);
assert.equal(getEpisodePublishedValue(episode({ posting_status: "posted" })), true);
assert.equal(getEpisodePublishedValue(episode({ postingStatus: "scheduled" })), false);
assert.equal(getEpisodePublishedValue(episode({ posting_status: "draft" })), false);
assert.equal(getEpisodePublishedValue(episode({})), null);

// getEpisodePostingStatus: explicit status, else posted only when published is true.
assert.equal(getEpisodePostingStatus(episode({ posting_status: "scheduled", is_published: true })), "scheduled");
assert.equal(getEpisodePostingStatus(episode({ is_published: true })), "posted");
assert.equal(getEpisodePostingStatus(episode({ is_published: false })), "draft");
assert.equal(getEpisodePostingStatus(episode({ posting_status: "unknown" })), "draft");
assert.equal(getEpisodePostingStatus(episode({})), "draft");
assert.equal(isEpisodeDraft(episode({})), true);
assert.equal(isEpisodeScheduled(episode({ postingStatus: "scheduled" })), true);
assert.equal(isEpisodePosted(episode({ posting_status: "posted" })), true);

// isPublishedEpisode: posted AND published === true; time does not matter.
assert.equal(isPublishedEpisode(episode({ posting_status: "posted" })), true);
assert.equal(isPublishedEpisode(episode({ posting_status: "posted", is_published: false })), false);
assert.equal(
  isPublishedEpisode(
    episode({ posting_status: "scheduled", scheduled_for: "2000-01-01T00:00:00Z" }),
    new Date("2030-01-01T00:00:00Z"),
  ),
  false,
);

// Scheduled / posted / edited values
assert.equal(getEpisodeScheduledForDate(episode({ scheduled_for: "not a date" })), null);
assert.equal(getEpisodeScheduledForDate(episode({ scheduled_for: "  " })), null);
assert.equal(
  getEpisodeScheduledForDate(episode({ scheduledFor: "2026-12-01T00:00:00Z" }))?.toISOString(),
  "2026-12-01T00:00:00.000Z",
);
const date = new Date("2026-12-02T00:00:00Z");
assert.equal(getEpisodeScheduledForDate(episode({ scheduled_for: date })), date);
assert.equal(getEpisodeScheduledForDate(episode({ scheduled_for: new Date("x") })), null);
assert.equal(getEpisodeScheduledForValue(episode({ scheduled_for: "s" })), "s");
assert.equal(getEpisodeScheduledForValue(episode({ scheduled_for: date })), "");
assert.equal(getEpisodePostedAtValue(episode({ posted_at: "p", posting_status: "scheduled", scheduled_for: "s" })), "p");
// A scheduled episode without posted_at reports its scheduled time.
assert.equal(getEpisodePostedAtValue(episode({ posting_status: "scheduled", scheduled_for: "s" })), "s");
assert.equal(getEpisodePostedAtValue(episode({ posting_status: "posted" })), "");
assert.equal(getEpisodeLastEditedAtValue(episode({ lastEditedAt: "l" })), "l");
assert.equal(getEpisodeLastEditedAtValue(episode({ last_edited_at: 1 })), "");

// getEpisodeBody: first non-blank of body, content, text, novel_text, body_text.
assert.equal(getEpisodeBody(episode({ body: "", content: "  ", text: "t", body_text: "b" })), "t");
assert.equal(getEpisodeBody(episode({ body_text: "b" })), "b");
assert.equal(getEpisodeBody(episode({})), "");

// sortEpisodes: by number, then id; does not mutate the input.
const list = [
  episode({ id: "b", episode_number: 2 }),
  episode({ id: "c", episode_number: 1 }),
  episode({ id: "a", episode_number: 2 }),
  episode({ id: "z" }),
];
const sorted = sortEpisodes(list);
assert.deepEqual(sorted.map((row) => row.id), ["z", "c", "a", "b"]);
assert.deepEqual(list.map((row) => row.id), ["b", "c", "a", "z"]);

console.log("write-shared: PASS");
