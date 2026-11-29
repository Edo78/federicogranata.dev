const { createHash } = require("node:crypto");
const { instanceOrigin } = require("../../src/_data/helpers/mastodon");

function validateManifest(manifest, siteUrl) {
  if (manifest.version !== 1 || manifest.production !== true ||
      !/^[a-f0-9]{40}$/.test(manifest.revision) || manifest.siteUrl !== siteUrl || !Array.isArray(manifest.posts)) {
    throw new Error("Expected a deployed production manifest with a Git revision");
  }
  const ids = new Set();
  for (const post of manifest.posts) {
    if (typeof post.id !== "string" || !post.id || post.id.length > 250 ||
        ["__proto__", "constructor", "prototype"].includes(post.id) || ids.has(post.id) ||
        typeof post.title !== "string" || !post.title ||
        new URL(post.url).origin !== new URL(siteUrl).origin ||
        !Number.isFinite(Date.parse(post.date))) {
      throw new Error("Invalid or duplicate article in publication manifest");
    }
    ids.add(post.id);
  }
}

function idempotencyKey(id) {
  return createHash("sha256").update(`blog-announcement:${id}`).digest("hex");
}

function mentionsUrl(status, articleUrl) {
  const urls = [...String(status.content || "").matchAll(/href="([^"]+)"/g)]
    .map(match => match[1].replaceAll("&amp;", "&"));
  return urls.some(value => {
    try { return new URL(value).href === new URL(articleUrl).href; } catch { return false; }
  });
}

function createMastodonClient(instance, token, request = fetch) {
  const origin = instanceOrigin(instance);
  async function api(path, options = {}, authenticated = true) {
    const response = await request(`${origin}${path}`, {
      ...options,
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: { ...(authenticated ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
    if (!response.ok) throw new Error(`Mastodon request failed (${response.status})`);
    return response.json();
  }
  return {
    account: () => api("/api/v1/accounts/verify_credentials"),
    publish: (post, key) => api("/api/v1/statuses", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({ status: `${post.title}\n\n${post.url}`, visibility: "public", language: "it" }),
    }),
    async findExisting(accountId, pending) {
      let maxId;
      for (let page = 0; page < 100; page++) {
        const query = new URLSearchParams({ limit: "40", exclude_replies: "true", exclude_reblogs: "true" });
        if (maxId) query.set("max_id", maxId);
        const statuses = await api(`/api/v1/accounts/${accountId}/statuses?${query}`, {}, false);
        const match = statuses.find(status => mentionsUrl(status, pending.articleUrl));
        if (match) return match;
        if (!statuses.length || statuses.some(status => Date.parse(status.created_at) < Date.parse(pending.startedAt))) return null;
        const next = statuses.at(-1).id;
        if (next === maxId) throw new Error("Mastodon timeline pagination did not advance");
        maxId = next;
      }
      throw new Error("Could not finish checking the bot timeline; refusing a possible duplicate");
    },
  };
}

async function syncPublications({ manifest, registry, instance, account, client, save, clock = () => new Date() }) {
  const now = clock();
  const origin = instanceOrigin(instance);
  if (!/^\d+$/.test(account.id)) throw new Error("Invalid bot account ID");
  if (registry.version !== 1 || !registry.posts || typeof registry.posts !== "object" || Array.isArray(registry.posts)) {
    throw new Error("Invalid publication registry");
  }
  const eligible = manifest.posts.filter(post => Date.parse(post.date) <= now.valueOf());
  if (!registry.initializedAt) {
    registry.initializedAt = now.toISOString();
    registry.instance = origin;
    registry.accountId = account.id;
    for (const post of eligible) {
      registry.posts[post.id] = { state: "baseline", articleUrl: post.url };
    }
    await save(registry);
    return { baseline: eligible.length, published: 0 };
  }
  if (registry.instance !== origin || registry.accountId !== account.id) {
    throw new Error("The bot account differs from the initialized registry");
  }

  let published = 0;
  for (const post of eligible) {
    let entry = Object.hasOwn(registry.posts, post.id) ? registry.posts[post.id] : null;
    if (entry && ["posted", "baseline", "skipped"].includes(entry.state)) continue;
    if (entry && entry.state !== "pending") throw new Error(`Unknown registry state for ${post.id}`);
    if (!entry && post.archived) {
      registry.posts[post.id] = { state: "skipped", articleUrl: post.url };
      await save(registry);
      continue;
    }
    // Save the intent BEFORE the external side effect, so interruptions can be
    // reconciled against the bot timeline instead of blindly posting again.
    const recovering = Boolean(entry);
    if (!entry) {
      entry = registry.posts[post.id] = {
        state: "pending", articleUrl: post.url, title: post.title,
        startedAt: clock().toISOString(), idempotencyKey: idempotencyKey(post.id),
      };
      await save(registry);
    }
    let status = recovering ? await client.findExisting(account.id, entry) : null;
    if (!status) {
      // The API retains idempotency keys for up to an hour. Beyond that window,
      // an ambiguous old attempt needs reconciliation, not an automatic repost.
      if (recovering && clock() - new Date(entry.startedAt) >= 50 * 60 * 1000) {
        throw new Error(`Unresolved old publication for ${post.id}; manual reconciliation required`);
      }
      status = await client.publish({ title: entry.title, url: entry.articleUrl }, entry.idempotencyKey);
    }
    const statusUrl = new URL(status.url);
    if (!/^\d+$/.test(status.id) || statusUrl.origin !== origin || status.visibility !== "public" || status.account.id !== account.id) {
      throw new Error("Unexpected Mastodon publication response");
    }
    registry.posts[post.id] = {
      state: "posted", articleUrl: entry.articleUrl,
      statusId: status.id, statusUrl: statusUrl.href, publishedAt: status.created_at,
    };
    await save(registry);
    published++;
  }
  return { baseline: 0, published };
}

module.exports = { validateManifest, idempotencyKey, mentionsUrl, createMastodonClient, syncPublications };
