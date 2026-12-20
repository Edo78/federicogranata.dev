"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  visiblePosts,
  scheduledPosts,
  scheduleManifest,
  isPublished,
  postDateMs,
} = require("../src/_data/helpers/schedule.js");

function post({ id, published = true, date, data = {} }) {
  const d = date instanceof Date ? date : new Date(date);
  return { id, date: d, data: { published, date: d, ...data } };
}

const NOW = Date.parse("2026-12-01T10:00:00Z");

test("isPublished requires explicit true", () => {
  assert.equal(isPublished(post({ published: true, date: NOW })), true);
  assert.equal(isPublished(post({ published: false, date: NOW })), false);
  assert.equal(isPublished({ data: {} }), false);
  assert.equal(isPublished(null), false);
});

test("postDateMs tolerates string, Date, and nested data.date", () => {
  assert.equal(postDateMs({ date: new Date(NOW) }), NOW);
  assert.equal(postDateMs({ data: { date: "2026-12-01T10:00:00Z" } }), NOW);
  assert.ok(Number.isNaN(postDateMs({})));
});

test("visiblePosts in production hides unpublished and future-dated posts", () => {
  const posts = [
    post({ id: "past-published", date: NOW - 86400000 }),
    post({ id: "now-published", date: NOW }),
    post({ id: "future-published", date: NOW + 86400000 }),
    post({ id: "past-draft", published: false, date: NOW - 86400000 }),
    post({ id: "future-draft", published: false, date: NOW + 86400000 }),
  ];
  const out = visiblePosts(posts, { now: NOW });
  assert.deepEqual(
    out.map((p) => p.id),
    ["now-published", "past-published"],
    "only published posts with date <= now, newest first",
  );
});

test("visiblePosts in development returns everything, newest first", () => {
  const posts = [
    post({ id: "future-published", date: NOW + 86400000 }),
    post({ id: "past-draft", published: false, date: NOW - 2 * 86400000 }),
    post({ id: "past-published", date: NOW - 86400000 }),
  ];
  const out = visiblePosts(posts, { includeAll: true, now: NOW });
  assert.deepEqual(
    out.map((p) => p.id),
    ["future-published", "past-published", "past-draft"],
  );
});

test("scheduledPosts returns published future-dated posts, earliest first", () => {
  const posts = [
    post({ id: "far-future", date: NOW + 7 * 86400000 }),
    post({ id: "soon", date: NOW + 60_000 }),
    post({ id: "already-live", date: NOW - 1 }),
    post({ id: "future-draft", published: false, date: NOW + 60_000 }),
  ];
  const out = scheduledPosts(posts, { now: NOW });
  assert.deepEqual(out.map((p) => p.id), ["soon", "far-future"]);
});

test("scheduledPosts excludes posts whose date equals now", () => {
  const posts = [post({ id: "boundary", date: NOW })];
  assert.equal(scheduledPosts(posts, { now: NOW }).length, 0);
});

test("scheduleManifest emits ISO timestamps only, no titles or slugs", () => {
  const posts = [
    post({
      id: "future",
      date: "2026-12-05T08:00:00Z",
      data: { title: "Top secret", slug: "top-secret" },
    }),
    post({
      id: "future-2",
      date: "2026-12-10T08:00:00+01:00",
      data: { title: "Also secret" },
    }),
    post({ id: "live", date: NOW - 1 }),
  ];
  const manifest = scheduleManifest(posts, {
    now: NOW,
    generatedAt: new Date("2026-12-01T10:00:00Z"),
  });
  assert.equal(manifest.generatedAt, "2026-12-01T10:00:00.000Z");
  assert.deepEqual(manifest.scheduled, [
    { at: "2026-12-05T08:00:00.000Z" },
    { at: "2026-12-10T07:00:00.000Z" },
  ]);
  const serialized = JSON.stringify(manifest);
  assert.ok(!serialized.includes("secret"), "manifest must not leak titles");
  assert.ok(!serialized.includes("slug"), "manifest must not leak slugs");
});

test("scheduleManifest with empty input still emits a valid envelope", () => {
  const manifest = scheduleManifest([], {
    now: NOW,
    generatedAt: new Date("2026-12-01T10:00:00Z"),
  });
  assert.deepEqual(manifest, {
    generatedAt: "2026-12-01T10:00:00.000Z",
    scheduled: [],
  });
});

test("visiblePosts tolerates non-array input", () => {
  assert.deepEqual(visiblePosts(null, { now: NOW }), []);
  assert.deepEqual(visiblePosts(undefined, { now: NOW }), []);
});

test("scheduledPosts tolerates non-array input", () => {
  assert.deepEqual(scheduledPosts(null, { now: NOW }), []);
  assert.deepEqual(scheduledPosts(undefined, { now: NOW }), []);
});
