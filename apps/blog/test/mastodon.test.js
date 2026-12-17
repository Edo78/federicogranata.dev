const test = require("node:test");
const assert = require("node:assert/strict");
const { syncPublications, validateManifest, createMastodonClient } = require("../scripts/lib/mastodon");
const { articleId, discussionFor, publicationManifest } = require("../src/_data/helpers/mastodon");

const instance = "https://social.example";
const siteUrl = "https://blog.example";
const now = new Date("2026-11-29T12:00:00Z");
const account = { id: "12", username: "bot" };
const post = { id: "a", title: "Article", url: `${siteUrl}/tech/a/`, date: "2026-11-29T10:00:00Z" };
const posted = { id: "99", url: `${instance}/@bot/99`, visibility: "public", account, created_at: now.toISOString() };
const empty = () => ({ version: 1, initializedAt: null, instance: null, accountId: null, posts: {} });
const initialized = () => ({ ...empty(), initializedAt: "2026-11-28T12:00:00Z", instance, accountId: account.id });

function setup(registry = initialized(), posts = [post], overrides = {}) {
  const saves = [];
  const publications = [];
  const input = {
    manifest: { posts }, registry, instance, account, clock: () => now,
    client: {
      findExisting: async () => null,
      publish: async (...args) => { publications.push(args); return posted; },
      ...overrides,
    },
    save: async value => { saves.push(structuredClone(value)); },
  };
  return { input, saves, publications };
}

test("first activation baselines existing posts instead of announcing the archive", async () => {
  const { input, saves, publications } = setup(empty(), [post, { ...post, id: "future", date: "2099-01-01" }]);
  const result = await syncPublications(input);
  assert.equal(result.baseline, 1);
  assert.equal(saves[0].posts.a.state, "baseline");
  assert.equal(saves[0].posts.future, undefined);
  assert.equal(publications.length, 0);
});

test("saves publication intent before posting and records the returned thread", async () => {
  const { input, saves, publications } = setup();
  input.client.publish = async (...args) => {
    assert.equal(saves[0].posts.a.state, "pending");
    publications.push(args);
    return posted;
  };
  await syncPublications(input);
  assert.equal(saves[1].posts.a.statusId, "99");
  assert.equal(saves[1].posts.a.state, "posted");
  assert.equal(publications.length, 1);
  assert.match(publications[0][1], /^[a-f0-9]{64}$/);
  await syncPublications(input);
  assert.equal(publications.length, 1, "reruns must not announce edits again");
});

test("an interrupted publication is recovered from the timeline without reposting", async () => {
  const registry = initialized();
  registry.posts.a = { state: "pending", articleUrl: post.url, title: post.title, startedAt: "2026-11-29T09:00:00Z", idempotencyKey: "saved" };
  const { input, publications } = setup(registry, [post], { findExisting: async () => posted });
  await syncPublications(input);
  assert.equal(publications.length, 0);
  assert.equal(registry.posts.a.statusId, "99");
});

test("recent ambiguous attempts reuse the saved idempotency key and original text", async () => {
  const registry = initialized();
  registry.posts.a = { state: "pending", articleUrl: post.url, title: "Original", startedAt: "2026-11-29T11:55:00Z", idempotencyKey: "saved" };
  const { input, publications } = setup(registry);
  await syncPublications(input);
  assert.deepEqual(publications[0], [{ title: "Original", url: post.url }, "saved"]);
});

test("recovery checks the current clock after timeline lookup crosses the retry deadline", async () => {
  const registry = initialized();
  registry.posts.a = { state: "pending", articleUrl: post.url, title: post.title,
    startedAt: "2026-11-29T11:10:10Z", idempotencyKey: "saved" };
  let current = now;
  const { input, publications } = setup(registry, [post], {
    findExisting: async () => {
      current = new Date("2026-11-29T12:00:19Z");
      return null;
    },
  });
  input.clock = () => current;
  await assert.rejects(syncPublications(input), /manual reconciliation/);
  assert.equal(publications.length, 0);
  assert.equal(registry.posts.a.state, "pending");
});

test("new publication intents use their creation time, not the start of a long batch", async () => {
  let current = now;
  const { input, saves } = setup(initialized(), [{ ...post, id: "archived", archived: true }, post]);
  input.clock = () => current;
  const save = input.save;
  input.save = async value => {
    await save(value);
    current = new Date("2026-11-29T12:05:00Z");
  };
  await syncPublications(input);
  assert.equal(saves[1].posts.a.startedAt, "2026-11-29T12:05:00.000Z");
});

test("old unresolved attempts and bot account changes fail without creating duplicates", async () => {
  const registry = initialized();
  registry.posts.a = { state: "pending", articleUrl: post.url, startedAt: "2026-11-29T09:00:00Z" };
  const { input, publications } = setup(registry);
  await assert.rejects(syncPublications(input), /manual reconciliation/);
  assert.equal(publications.length, 0);
  await assert.rejects(syncPublications({ ...input, account: { id: "13" } }), /differs/);
});

test("future and archived articles are not announced", async () => {
  const { input, publications } = setup(initialized(), [{ ...post, archived: true }, { ...post, id: "future", date: "2099-01-01" }]);
  await syncPublications(input);
  assert.equal(publications.length, 0);
  assert.equal(input.registry.posts.a.state, "skipped");
});

test("failed intent persistence prevents posting", async () => {
  const { input, publications } = setup();
  input.save = async () => { throw new Error("GitHub unavailable"); };
  await assert.rejects(syncPublications(input), /GitHub unavailable/);
  assert.equal(publications.length, 0);
});

test("a failed final save can be recovered on the next run", async () => {
  const { input, saves, publications } = setup();
  input.save = async value => {
    if (value.posts.a.state === "posted") throw new Error("GitHub unavailable");
    saves.push(structuredClone(value));
  };
  await assert.rejects(syncPublications(input), /GitHub unavailable/);
  const recovered = setup(saves[0], [post], { findExisting: async () => posted });
  await syncPublications(recovered.input);
  assert.equal(publications.length, 1);
  assert.equal(recovered.publications.length, 0);
});

test("the Mastodon client sends a private token only to its configured instance", async () => {
  const requests = [];
  const client = createMastodonClient(instance, "test-token", async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => posted };
  });
  await client.publish(post, "key");
  assert.equal(requests[0].url, `${instance}/api/v1/statuses`);
  assert.equal(requests[0].options.redirect, "error");
  assert.equal(requests[0].options.headers.Authorization, "Bearer test-token");
  assert.equal(requests[0].options.headers["Idempotency-Key"], "key");
  assert.equal(JSON.parse(requests[0].options.body).visibility, "public");
  assert.throws(() => createMastodonClient("https://social.example/path", "token"), /HTTPS origin/);
});

test("timeline reconciliation paginates and compares exact canonical links", async () => {
  const requests = [];
  const client = createMastodonClient(instance, "token", async url => {
    requests.push(url);
    return { ok: true, json: async () => requests.length === 1
      ? [{ id: "100", content: '<p><a href="https://other.example/">Other</a></p>', created_at: now.toISOString() }]
      : [{ ...posted, content: `<p><a href="${post.url}">Article</a></p>` }] };
  });
  assert.equal((await client.findExisting(account.id, { articleUrl: post.url, startedAt: now.toISOString() })).id, "99");
  assert.match(requests[1], /max_id=100/);
});

test("only deployed production manifests with unique IDs and canonical URLs are accepted", () => {
  const manifest = { version: 1, production: true, revision: "a".repeat(40), siteUrl, posts: [post] };
  validateManifest(manifest, siteUrl);
  assert.throws(() => validateManifest({ ...manifest, production: false }, siteUrl), /production manifest/);
  assert.throws(() => validateManifest({ ...manifest, posts: [post, post] }, siteUrl), /duplicate/);
  assert.throws(() => validateManifest({ ...manifest, posts: [{ ...post, url: "https://other.example/" }] }, siteUrl), /Invalid/);
});

test("article identity survives title/category changes and supports explicit source renames", () => {
  assert.equal(articleId({ title: "Changed", category: "new", page: { fileSlug: "original" } }), "original");
  assert.equal(articleId({ fediverseId: "original", page: { fileSlug: "renamed" } }), "original");
});

test("discussion lookup accepts only posted entries on the configured instance", () => {
  const registry = initialized();
  registry.posts.a = { state: "posted", statusId: "99", statusUrl: posted.url };
  assert.equal(discussionFor(registry, "a").url, posted.url);
  assert.equal(discussionFor(registry, "missing"), null);
  assert.equal(discussionFor(registry, "__proto__"), null);
  registry.posts.a.statusUrl = "javascript:alert(1)";
  assert.equal(discussionFor(registry, "a"), null);
});

test("publication manifests omit drafts and reject duplicate stable IDs", () => {
  const data = { ...post, published: true, page: { fileSlug: "a" } };
  const item = { data, date: now, url: "/tech/a/" };
  const manifest = publicationManifest([item, { ...item, data: { ...data, published: false } }], siteUrl, {});
  assert.equal(manifest.posts.length, 1);
  assert.equal(manifest.production, false);
  assert.equal(manifest.posts[0].url, post.url);
  assert.throws(() => publicationManifest([item, item], siteUrl, {}), /duplicate/);
});
