'use strict';

const path = require("node:path");
const fs = require("node:fs");
const createImageRenderer = require("@federicogranata/core/helpers/image");
const { buildPerson } = require("./src/_data/helpers/schema.js");
const { isSafeUrl, validateSettings, validatePost } = require("./src/_data/helpers/validate.js");
const { topicSlug, topicUrl } = require("./src/_data/helpers/topics.js");
const { attachmentLinks } = require("./src/_data/helpers/attachments.js");
const { articleId, discussionFor, publicationManifest } = require("./src/_data/helpers/mastodon.js");
const { visiblePosts, scheduledPosts, scheduleManifest, visibilityOptions } = require("./src/_data/helpers/schedule.js");

// Utility: divide un array in chunk
function chunkArray(arr, size) {
  if (!arr.length) return [[]];
  return Array.from(
    { length: Math.ceil(arr.length / size) },
    (_, i) => arr.slice(i * size, i * size + size)
  );
}

function estimateReadingMinutes(value) {
  const text = String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = text ? text.split(" ").length : 0;
  return Math.max(1, Math.ceil(words / 220));
}

function effectiveDate(...values) {
  const dates = values
    .filter(Boolean)
    .map(value => value instanceof Date ? value : new Date(value))
    .filter(value => !Number.isNaN(value.valueOf()));
  if (!dates.length) return null;
  return new Date(Math.max(...dates.map(value => value.valueOf())));
}

// App-only publishing, taxonomy, navigation, and presentation policy.
module.exports = function configureBlog(eleventyConfig, settings) {
  // One snapshot for page output, collections and the manifest, reset on each
  // watch rebuild too. An article cannot fall between different clock reads.
  let publicationTime = Date.now();
  eleventyConfig.on("eleventy.before", () => { publicationTime = Date.now(); });
  eleventyConfig.addGlobalData("publicationTime", () => publicationTime);
  const { categorySlugs, categoryTopics, formatValues } = validateSettings(settings);

  function getVisiblePosts(collectionApi) {
    const posts = collectionApi.getFilteredByTag("post");
    posts.forEach((post) => validatePost(post.data, categorySlugs, formatValues, categoryTopics));
    return visiblePosts(posts, { ...visibilityOptions(), now: publicationTime });
  }

  function getScheduledPosts(collectionApi) {
    return scheduledPosts(collectionApi.getFilteredByTag("post"), { now: publicationTime });
  }

  // --- Filters ---
  eleventyConfig.addFilter("readingTime", (value) => {
    const minutes = estimateReadingMinutes(value);
    return `${minutes} min`;
  });

  eleventyConfig.addFilter("latestUpdated", (posts) => {
    if (!posts || !posts.length) return null;
    return posts.reduce((latest, post) => {
      const candidate = effectiveDate(post.date, post.data.updated, post.data.lastVerified);
      return !latest || candidate > latest ? candidate : latest;
    }, null);
  });

  eleventyConfig.addFilter("sortByUpdated", (posts) => {
    return [...(posts || [])].sort((a, b) => {
      const aDate = effectiveDate(a.date, a.data.updated, a.data.lastVerified);
      const bDate = effectiveDate(b.date, b.data.updated, b.data.lastVerified);
      return bDate - aDate;
    });
  });

  eleventyConfig.addFilter("effectiveDate", (date, updated, lastVerified) => {
    return effectiveDate(date, updated, lastVerified);
  });

  eleventyConfig.addFilter("isNavActive", (pageUrl, itemUrl) => {
    if (!pageUrl || !itemUrl) return false;
    if (itemUrl === "/") return pageUrl === "/" || pageUrl.startsWith("/page/");
    return pageUrl === itemUrl || pageUrl.startsWith(itemUrl);
  });

  eleventyConfig.addFilter("navigationItems", (categories) => [
    { label: "Home", url: "/" },
    ...categories.map(category => ({ label: category.name, url: `/${category.slug}/` })),
    { label: "Chi sono", url: "/about-me/" },
  ]);

  eleventyConfig.addFilter("formatLabel", (format) => {
    return settings.formats?.find(item => item.value === format)?.label || "Nota";
  });

  eleventyConfig.addFilter("statusLabel", (status) => {
    return {
      current: "Corrente",
      evergreen: "Evergreen",
      archived: "Archivio",
      "needs-review": "Da rivedere",
    }[status] || "";
  });

  eleventyConfig.addFilter("relatedPosts", (posts, currentInputPath, category, tags, count = 2) => {
    const currentTags = new Set((tags || []).filter(tag => tag !== "post"));
    return (posts || [])
      .filter(post => post.inputPath !== currentInputPath)
      .map(post => {
        const sharedTopics = (post.data.tags || []).filter(tag => currentTags.has(tag)).length;
        const score = sharedTopics * 3 + (post.data.category === category ? 2 : 0);
        return { post, score };
      })
      .sort((a, b) => b.score - a.score || b.post.date - a.post.date)
      .slice(0, count)
      .map(item => item.post);
  });

  // safeUrl: only allow relative paths and http/https URLs to prevent javascript: injection
  eleventyConfig.addFilter("safeUrl", (url) => {
    return isSafeUrl(url) ? String(url) : "";
  });

  eleventyConfig.addFilter("attachmentLinks", attachmentLinks);
  eleventyConfig.addFilter("personData", author => buildPerson(author, settings.site.url));
  eleventyConfig.addFilter("localImagePath", value => {
    const url = new URL(value, settings.site.url);
    return url.pathname + url.search + url.hash;
  });
  eleventyConfig.addFilter("canonicalUrl", value => new URL(value, settings.site.url).href);
  eleventyConfig.addFilter("fediverseArticleId", articleId);
  eleventyConfig.addFilter("mastodonDiscussion", discussionFor);
  eleventyConfig.addFilter("scheduleManifest", (posts) => JSON.stringify(scheduleManifest(posts || [], { now: publicationTime }), null, 2));
  eleventyConfig.addFilter("mastodonManifest", posts => JSON.stringify(publicationManifest(posts, settings.site.url, {
    context: process.env.CONTEXT,
    revision: process.env.COMMIT_REF,
    registry: JSON.parse(fs.readFileSync(path.join(__dirname, "src/_data/mastodon.json"), "utf8")),
  }), null, 2));

  // JSON strings are valid YAML scalars and preserve characters such as &.
  eleventyConfig.addFilter("yamlScalar", (value) => JSON.stringify(String(value || "")));

  eleventyConfig.addFilter("topicUrl", (topic, category) => topicUrl(category, topic));

  eleventyConfig.addFilter("getCategoryTopics", (slug) => {
    return (settings.categories.find(category => category.slug === slug)?.tags || [])
      .map(topic => ({ name: topic.name, url: topicUrl(slug, topic.name) }));
  });

  // --- Collections ---

  // Due approved posts in production; approved future posts in deploy previews;
  // all posts in the local development server.
  eleventyConfig.addCollection("posts", (collectionApi) => getVisiblePosts(collectionApi));

  // Posts marked as published but whose publication date is still in the future.
  // Drives /scheduled.json so a lightweight cron workflow can trigger a rebuild
  // when any of these timestamps becomes due.
  eleventyConfig.addCollection("scheduledPosts", (collectionApi) => getScheduledPosts(collectionApi));

  // Multiple posts may stay pinned; archives feature the newest visible one
  // globally or within their category, by publication date.
  eleventyConfig.addCollection("pinnedPosts", (collectionApi) => {
    return getVisiblePosts(collectionApi)
      .filter((post) => post.data.pinned)
      .sort((a, b) => b.date - a.date);
  });

  // Home pages pre-chunked from the global post list so pagination size stays
  // centralized in settings.site.postsPerPage.
  eleventyConfig.addCollection("homePages", (collectionApi) => {
    const allPosts = getVisiblePosts(collectionApi);
    const pinnedPost = allPosts.find((post) => post.data.pinned) || null;
    const gridPosts = pinnedPost
      ? allPosts.filter((post) => post.inputPath !== pinnedPost.inputPath)
      : allPosts;
    const chunks = chunkArray(gridPosts, settings.site.postsPerPage);

    return chunks.map((posts, pageIndex) => ({
      posts,
      pageIndex,
      totalPages: chunks.length || 1,
      totalPosts: allPosts.length,
      pinnedPost,
    }));
  });

  // Posts grouped by category
  eleventyConfig.addCollection("postsByCategory", (collectionApi) => {
    const posts = getVisiblePosts(collectionApi);

    const grouped = {};
    settings.categories.forEach((cat) => {
      grouped[cat.slug] = posts.filter(p => p.data.category === cat.slug);
    });
    return grouped;
  });

  // Category pages for double pagination
  eleventyConfig.addCollection("categoryPages", (collectionApi) => {
    const allPosts = getVisiblePosts(collectionApi);
    const pages = [];

    settings.categories.forEach(category => {
      const catPosts = allPosts.filter(p => p.data.category === category.slug);
      const pinnedPost = catPosts.find(p => p.data.pinned) || null;
      const gridPosts = pinnedPost
        ? catPosts.filter(p => p.inputPath !== pinnedPost.inputPath)
        : catPosts;
      const chunks = chunkArray(gridPosts, settings.site.postsPerPage);

      chunks.forEach((chunk, index) => {
        pages.push({
          category,
          pinnedPost,
          pageIndex: index,
          totalPages: chunks.length || 1,
          totalPosts: catPosts.length,
          posts: chunk
        });
      });
    });

    return pages;
  });

  // Topic names are scoped to their category, including empty configured topics.
  eleventyConfig.addCollection("topicPages", (collectionApi) => {
    const allPosts = getVisiblePosts(collectionApi);
    return settings.categories.flatMap(category => (category.tags || []).flatMap(tag => {
      const topic = { name: tag.name, slug: topicSlug(tag.name), url: topicUrl(category.slug, tag.name) };
      const topicPosts = allPosts.filter(post => post.data.category === category.slug && post.data.tags.includes(tag.name));
      const pinnedPost = topicPosts.find(post => post.data.pinned) || null;
      const archivePosts = topicPosts.filter(post => post.inputPath !== pinnedPost?.inputPath);
      const chunks = chunkArray(archivePosts, settings.site.postsPerPage);
      return chunks.map((posts, pageIndex) => ({
        category,
        topic,
        pinnedPost,
        posts,
        pageIndex,
        totalPages: chunks.length,
        totalPosts: topicPosts.length,
      }));
    }));
  });

  const renderImage = createImageRenderer(settings);

  eleventyConfig.addShortcode("postCard", async function (post, headingLevel = 3) {
    const category = settings.categories.find(cat => cat.slug === post.data.category);
    const tags = (post.data.tags || []).filter(tag => tag !== "post");
    const cover = post.data.cover
      ? await renderImage(post.data.cover, post.data.coverAlt || "", "thumbnail")
      : "";
    const escape = value => String(value || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
    const dateIso = post.date.toISOString();
    const dateLabel = new Intl.DateTimeFormat("it-IT", {
      day: "2-digit",
      month: "long",
      year: "numeric",
      timeZone: settings.site.timezone,
    }).format(post.date);
    const readingTime = `${estimateReadingMinutes(post.templateContent || post.data.description)} min`;
    const format = settings.formats?.find(item => item.value === post.data.format)?.label || "Nota";

    const heading = Number(headingLevel) === 2 ? 2 : 3;

    return `<article class="story-row card-surface${cover ? "" : " story-row-no-media"}">
  ${cover ? `<div class="story-media">${cover}</div>` : ""}
  <div class="story-copy">
    <div class="card-meta">
      ${category ? `<a href="/${escape(category.slug)}/" class="meta-link">${escape(category.name)}</a><span class="meta-dot">&middot;</span>` : ""}
      <time datetime="${escape(dateIso)}">${escape(dateLabel)}</time>
      <span class="meta-dot" aria-hidden="true">&middot;</span><span>${escape(readingTime)}</span>
    </div>
    <p class="eyebrow mt-4">${escape(format)}</p>
    <h${heading} class="mt-2 display-title text-2xl sm:text-[2rem] text-text-strong"><a href="${escape(post.url)}" class="story-link card-link">${escape(post.data.title)}</a></h${heading}>
    <p class="mt-3 text-sm sm:text-base leading-relaxed text-text-soft">${escape(post.data.description)}</p>
    <div class="story-footer mt-5 flex flex-wrap items-end justify-between gap-4">
      ${tags.length ? `<div class="flex flex-wrap gap-x-3 gap-y-1">${tags.map(tag => `<a href="${escape(topicUrl(post.data.category, tag))}" class="topic-label">#${escape(tag)}</a>`).join("")}</div>` : "<span></span>"}
      <span class="read-more" aria-hidden="true">Apri nota &rarr;</span>
    </div>
  </div>
</article>`;
  });
};
