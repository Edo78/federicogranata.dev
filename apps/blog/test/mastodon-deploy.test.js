const test = require("node:test");
const assert = require("node:assert/strict");
const { main: synchronize } = require("../scripts/mastodon-publish");
const { registryHash } = require("../src/_data/helpers/mastodon");

const published = () => ({
  deploy: {
    id: "production-deploy", siteId: "blog-site", state: "ready", context: "production", branch: "main",
    publishedAt: "2026-12-01T22:15:00Z", commitRef: "a".repeat(40),
  },
  site: { id: "blog-site" },
});

test("the function subscribes to Netlify deploySucceeded without a public HTTP handler", async () => {
  const module = await import("../netlify/functions/on-deploy.mjs");
  assert.equal(typeof module.default.deploySucceeded, "function");
  assert.equal(module.default.fetch, undefined);
});

test("a published production deploy dispatches the existing Mastodon workflow on main", async () => {
  const { createDeployHandler } = await import("../netlify/functions/on-deploy.mjs");
  const calls = [];
  const handle = createDeployHandler({
    env: { CONTEXT: "production", MASTODON_DISPATCH_TOKEN: "test-dispatch-token" }, log() {},
    request: async (url, options) => {
      calls.push({ url, options });
      return new Response(null, { status: 204 });
    },
  });
  const result = await handle(published());
  assert.equal(result.action, "dispatched");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://api.github.com/repos/Edo78/federicogranata.dev/actions/workflows/mastodon.yml/dispatches");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.headers.Authorization, "Bearer test-dispatch-token");
  assert.deepEqual(JSON.parse(calls[0].options.body), { ref: "main" });
});

test("previews, branch deploys, failures, unpublished releases and unknown commits never dispatch Mastodon", async () => {
  const { createDeployHandler } = await import("../netlify/functions/on-deploy.mjs");
  for (const changes of [
    { context: "deploy-preview" }, { context: "branch-deploy" }, { branch: "develop" },
    { state: "error" }, { state: "building" }, { publishedAt: null },
    { publishedAt: "invalid" }, { commitRef: null },
  ]) {
    const handle = createDeployHandler({ env: {}, log() {}, request: () => { throw new Error("must not dispatch"); } });
    const event = published();
    Object.assign(event.deploy, changes);
    assert.equal((await handle(event)).action, "ignored");
  }
  const previewRuntime = createDeployHandler({ env: { CONTEXT: "deploy-preview" }, log() {}, request: () => { throw new Error("must not dispatch"); } });
  assert.equal((await previewRuntime(published())).action, "ignored");
});

test("production event metadata works even when CONTEXT is not present at function runtime", async () => {
  const { createDeployHandler } = await import("../netlify/functions/on-deploy.mjs");
  let dispatches = 0;
  const handle = createDeployHandler({
    env: { MASTODON_DISPATCH_TOKEN: "test-token" }, log() {},
    request: async () => { dispatches++; return new Response(null, { status: 204 }); },
  });
  assert.equal((await handle(published())).action, "dispatched");
  assert.equal(dispatches, 1);
});

test("missing dispatch credentials and API failures are visible without leaking tokens", async () => {
  const { createDeployHandler } = await import("../netlify/functions/on-deploy.mjs");
  for (const scenario of ["missing", "forbidden", "network"]) {
    const logs = [];
    let calls = 0;
    const handle = createDeployHandler({
      env: { MASTODON_DISPATCH_TOKEN: scenario === "missing" ? "" : "private-dispatch-token" },
      log: record => logs.push(record),
      request: async () => {
        calls++;
        if (scenario === "network") throw new Error("private-dispatch-token");
        return new Response("private-dispatch-token", { status: 403 });
      },
    });
    await assert.rejects(handle(published()), error => {
      assert.match(error.message, /not configured|dispatch failed|dispatch request failed/);
      assert.ok(!error.message.includes("private-dispatch-token"));
      return true;
    });
    assert.equal(calls, scenario === "missing" ? 0 : 1);
    assert.equal(logs[0].action, "failed");
    assert.ok(!JSON.stringify(logs).includes("private-dispatch-token"));
  }
});

test("a scheduled release is announced once and registry deploys or repeated events do not create a build loop", async () => {
  const { createDeployHandler } = await import("../netlify/functions/on-deploy.mjs");
  const siteUrl = "https://blog.example";
  const account = { id: "12", username: "bot" };
  let registry = { version: 1, initializedAt: "2026-01-01", instance: "https://social.example", accountId: "12", posts: {} };
  const manifest = { version: 1, production: true, revision: "a".repeat(40), siteUrl,
    registryHash: registryHash(registry), posts: [] };
  let version = 0, dispatches = 0, announcements = 0, rebuilds = 0;
  const request = async (input, options = {}) => {
    const url = String(input);
    let data;
    if (url === `${siteUrl}/mastodon-posts.json`) data = manifest;
    else if (url.endsWith("/verify_credentials")) data = account;
    else if (url.endsWith("/actions/workflows/mastodon.yml/dispatches")) {
      dispatches++;
      return new Response(null, { status: 204 });
    } else if (url === "https://social.example/api/v1/statuses") {
      announcements++;
      data = { id: "99", url: "https://social.example/@bot/99", visibility: "public", account,
        created_at: "2026-12-01T22:15:00Z" };
    } else if (url.includes("api.github.com") && url.includes("/contents/apps/blog/src/_data/mastodon.json")) {
      if (options.method === "PUT") {
        const update = JSON.parse(options.body);
        assert.equal(update.sha, String(version).padStart(40, "0"));
        assert.equal(update.branch, "main");
        registry = JSON.parse(Buffer.from(update.content, "base64").toString("utf8"));
        version++;
        data = { content: { sha: String(version).padStart(40, "0") } };
      } else data = { sha: String(version).padStart(40, "0"), content: Buffer.from(JSON.stringify(registry)).toString("base64") };
    } else if (url.includes("api.netlify.com/build_hooks/")) {
      rebuilds++;
      assert.equal(new URL(url).searchParams.get("trigger_branch"), "main");
      return new Response("{}", { status: 202 });
    } else throw new Error(`Unexpected request: ${url}`);
    return new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
  };
  const dispatch = createDeployHandler({ env: { MASTODON_DISPATCH_TOKEN: "dispatch-token" }, request, log() {} });
  const sync = () => synchronize({ siteUrl, request, isAncestor() {}, log() {}, env: {
    GITHUB_REPOSITORY: "Edo78/federicogranata.dev", GH_TOKEN: "registry-token", MASTODON_INSTANCE: "https://social.example",
    MASTODON_USERNAME: "bot", MASTODON_TOKEN: "mastodon-token", NETLIFY_BUILD_HOOK: "https://api.netlify.com/build_hooks/test",
  } });

  // The initial production deploy contains the future schedule, but no public article yet.
  await dispatch(published());
  await sync();
  assert.equal(announcements, 0);
  assert.equal(rebuilds, 0);

  // Cloudflare triggers the release build: the public manifest now contains the due article.
  manifest.posts = [{ id: "scheduled-article", title: "Scheduled article", url: `${siteUrl}/tech/scheduled-article/`, date: "2026-01-01T12:00:00Z" }];
  manifest.revision = "b".repeat(40);
  const release = published();
  release.deploy.id = "scheduled-release";
  release.deploy.commitRef = manifest.revision;
  await dispatch(release);
  await sync();
  assert.equal(announcements, 1);
  assert.equal(rebuilds, 1);
  assert.equal(registry.posts["scheduled-article"].statusId, "99");

  // The registry-driven deploy and a repeated event must both reach a stable no-op.
  manifest.registryHash = registryHash(registry);
  manifest.revision = "c".repeat(40);
  const registryDeploy = published();
  registryDeploy.deploy.id = "registry-deploy";
  registryDeploy.deploy.commitRef = manifest.revision;
  for (const event of [registryDeploy, release]) {
    await dispatch(event);
    await sync();
  }
  assert.equal(dispatches, 4);
  assert.equal(announcements, 1);
  assert.equal(rebuilds, 1);
  assert.equal(version, 2, "only the pending and posted registry writes are needed");
});
