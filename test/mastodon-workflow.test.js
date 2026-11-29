const test = require("node:test");
const assert = require("node:assert/strict");
const { main } = require("../scripts/mastodon-publish");
const { registryHash } = require("../src/_data/helpers/mastodon");

function fixture({ production = true, initialized = false, stale = false, putFails = false, hookFails = false } = {}) {
  const registry = { version: 1, initializedAt: initialized ? "2026-11-01" : null,
    instance: "https://social.example", accountId: "12", posts: {} };
  const manifest = { version: 1, production, revision: "a".repeat(40), siteUrl: "https://blog.example",
    registryHash: stale ? "old" : registryHash(registry), posts: [] };
  const calls = [];
  const ancestors = [];
  const options = {
    siteUrl: manifest.siteUrl,
    env: {
      GITHUB_REPOSITORY: "owner/blog", GH_TOKEN: "github-secret",
      MASTODON_INSTANCE: registry.instance, MASTODON_USERNAME: "bot", MASTODON_TOKEN: "mastodon-secret",
      NETLIFY_BUILD_HOOK: "https://api.netlify.com/build_hooks/example?trigger_branch=wrong",
    },
    log() {},
    isAncestor(revision) { ancestors.push(revision); },
    async request(input, init = {}) {
      const url = String(input);
      calls.push({ url, ...init });
      let value;
      let ok = true;
      if (url === "https://blog.example/mastodon-posts.json") value = manifest;
      else if (url.endsWith("/verify_credentials")) value = { id: "12", username: "bot" };
      else if (url.includes("/accounts/12/statuses?")) value = [];
      else if (url.includes("api.github.com")) {
        if (init.method === "PUT") {
          ok = !putFails;
          value = { content: { sha: "updated" } };
        } else value = { sha: "original", content: Buffer.from(JSON.stringify(registry)).toString("base64") };
      } else if (url.includes("api.netlify.com/build_hooks/")) ok = !hookFails;
      else throw new Error(`Unexpected request ${url}`);
      return { ok, status: ok ? 200 : 409, json: async () => value };
    },
  };
  return { options, calls, ancestors, registry, manifest };
}

test("workflow reads production, baselines on main, and explicitly rebuilds main", async () => {
  const { options, calls, ancestors } = fixture();
  await main(options);
  assert.equal(calls[0].url, "https://blog.example/mastodon-posts.json");
  assert.deepEqual(ancestors, ["a".repeat(40)]);
  const write = calls.find(call => call.method === "PUT");
  const body = JSON.parse(write.body);
  assert.equal(body.branch, "main");
  assert.equal(body.sha, "original");
  assert.ok(JSON.parse(Buffer.from(body.content, "base64")).initializedAt);
  assert.equal(write.headers.Authorization, "Bearer github-secret");
  const hook = calls.at(-1);
  assert.equal(new URL(hook.url).searchParams.get("trigger_branch"), "main");
  assert.equal(hook.method, "POST");
  assert.ok(!hook.headers.Authorization);
});

test("workflow never reaches Mastodon when production manifest or configuration is invalid", async () => {
  const { options, calls } = fixture({ production: false });
  await assert.rejects(main(options), /production manifest/);
  assert.equal(calls.length, 1);
  delete options.env.MASTODON_TOKEN;
  await assert.rejects(main(options), /Missing configuration/);
  assert.equal(calls.length, 1);
});

test("unchanged runs do not write commits or trigger rebuilds", async () => {
  const { options, calls } = fixture({ initialized: true });
  await main(options);
  assert.ok(!calls.some(call => call.method === "PUT" || call.url.includes("build_hooks")));
});

test("a stale deployment retries the build hook even without new registry writes", async () => {
  const { options, calls } = fixture({ initialized: true, stale: true });
  await main(options);
  assert.ok(!calls.some(call => call.method === "PUT"));
  assert.ok(calls.at(-1).url.includes("build_hooks"));
});

test("GitHub conflicts are not overwritten and rebuild failures are reported", async () => {
  const conflicted = fixture({ putFails: true });
  await assert.rejects(main(conflicted.options), /409/);
  assert.equal(conflicted.calls.filter(call => call.method === "PUT").length, 1);
  const failedHook = fixture({ hookFails: true });
  await assert.rejects(main(failedHook.options), /rebuild request failed/);
});

test("simultaneous publication and rebuild failures preserve both errors in the CLI message", async () => {
  for (const networkFailure of [false, true]) {
    const { options, registry, manifest } = fixture({ initialized: true, stale: true, hookFails: true });
    registry.posts.article = { state: "pending", articleUrl: "https://blog.example/article/",
      title: "Article", startedAt: "2000-01-01T00:00:00Z", idempotencyKey: "saved" };
    manifest.posts = [{ id: "article", title: "Article", url: "https://blog.example/article/", date: "2000-01-01" }];
    if (networkFailure) {
      const request = options.request;
      options.request = (url, init) => {
        if (String(url).includes("build_hooks")) throw new Error("Build hook network failure");
        return request(url, init);
      };
    }
    await assert.rejects(main(options), error => {
      assert.ok(error instanceof AggregateError);
      assert.match(error.message, /manual reconciliation/);
      assert.match(error.message, networkFailure ? /Build hook network failure/ : /rebuild request failed/);
      assert.equal(error.errors.length, 2);
      assert.match(error.errors[0].message, /manual reconciliation/);
      return true;
    });
  }
});
