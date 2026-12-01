"use strict";

/**
 * Pure helpers for scheduled publication.
 *
 * A post is "scheduled" when:
 *   - its frontmatter has published: true, AND
 *   - its date is strictly in the future compared to `now`.
 *
 * `visiblePosts` is the production view: published + date <= now.
 * In non-production environments the time gate is bypassed so that
 * authors can preview future-dated drafts.
 */

function toMillis(value) {
  if (value == null) return NaN;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function postDateMs(post) {
  if (!post) return NaN;
  if (post.date instanceof Date) return post.date.getTime();
  const fromData = toMillis(post.data && post.data.date);
  if (Number.isFinite(fromData)) return fromData;
  return toMillis(post.date);
}

function isPublished(post) {
  return !!(post && post.data && post.data.published === true);
}

function visibilityOptions({ environment = process.env.ELEVENTY_ENV, context = process.env.CONTEXT } = {}) {
  return {
    includeAll: environment === "development",
    includeFuture: Boolean(context && context !== "production"),
  };
}

function isVisiblePost(post, { includeAll = false, includeFuture = false, now = Date.now() } = {}) {
  if (includeAll) return true;
  const ms = postDateMs(post);
  return isPublished(post) && Number.isFinite(ms) && (includeFuture || ms <= now);
}

function visiblePosts(posts, { includeAll = false, includeFuture = false, now = Date.now() } = {}) {
  if (!Array.isArray(posts)) return [];
  const list = posts.filter(post => isVisiblePost(post, { includeAll, includeFuture, now }));
  return list.sort((a, b) => postDateMs(b) - postDateMs(a));
}

function scheduledPosts(posts, { now = Date.now() } = {}) {
  if (!Array.isArray(posts)) return [];
  return posts
    .filter((post) => {
      if (!isPublished(post)) return false;
      const ms = postDateMs(post);
      return Number.isFinite(ms) && ms > now;
    })
    .sort((a, b) => postDateMs(a) - postDateMs(b));
}

function scheduleManifest(posts, { now = Date.now(), generatedAt = new Date(now) } = {}) {
  const items = scheduledPosts(posts, { now }).map((post) => ({
    at: new Date(postDateMs(post)).toISOString(),
  }));
  const stamp = generatedAt instanceof Date ? generatedAt : new Date(generatedAt);
  return {
    generatedAt: stamp.toISOString(),
    scheduled: items,
  };
}

module.exports = {
  postDateMs,
  isPublished,
  isVisiblePost,
  visibilityOptions,
  visiblePosts,
  scheduledPosts,
  scheduleManifest,
};
