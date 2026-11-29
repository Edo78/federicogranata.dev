function instanceOrigin(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Mastodon instance must be an HTTPS origin");
  }
  return url.origin;
}

function articleId(data) {
  // The source slug survives title and category/permalink changes. An explicit
  // ID preserves this association if the source file itself is renamed.
  return data.fediverseId || data.page.fileSlug;
}

function discussionFor(registry, id) {
  const post = Object.hasOwn(registry.posts || {}, id) ? registry.posts[id] : null;
  if (post?.state !== "posted" || !/^\d+$/.test(post.statusId)) return null;
  try {
    const instance = instanceOrigin(registry.instance);
    const url = new URL(post.statusUrl);
    if (url.origin !== instance || url.username || url.password) return null;
    return { instance, statusId: post.statusId, url: url.href };
  } catch {
    return null;
  }
}

function registryHash(registry) {
  return require("node:crypto").createHash("sha256").update(JSON.stringify(registry)).digest("hex");
}

function publicationManifest(posts, siteUrl, { context, revision, registry }) {
  const ids = new Set();
  return {
    version: 1,
    production: context === "production",
    revision: revision || null,
    registryHash: registryHash(registry || {}),
    siteUrl,
    posts: posts.filter(post => post.data.published === true).map(post => {
      const id = articleId(post.data);
      if (typeof id !== "string" || !id || id.length > 250 || ["__proto__", "constructor", "prototype"].includes(id) || ids.has(id)) {
        throw new Error(`Invalid or duplicate Fediverse article ID: ${id}`);
      }
      ids.add(id);
      return {
        id,
        title: post.data.title,
        url: new URL(post.url, siteUrl).href,
        date: post.date.toISOString(),
        archived: post.data.status === "archived",
      };
    }),
  };
}

module.exports = { instanceOrigin, articleId, discussionFor, publicationManifest, registryHash };
