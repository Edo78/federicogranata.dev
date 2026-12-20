#!/usr/bin/env node
const { execFileSync } = require("node:child_process");
const { validateManifest, createMastodonClient, syncPublications } = require("./lib/mastodon");
const { instanceOrigin, registryHash } = require("../src/_data/helpers/mastodon");
const { site } = require("../src/_data/settings.json");

const REGISTRY_PATH = "apps/blog/src/_data/mastodon.json";

async function main({ env = process.env, request = fetch, siteUrl = site.url,
  isAncestor = revision => execFileSync("git", ["merge-base", "--is-ancestor", revision, "origin/main"]),
  log = console.log } = {}) {
  const required = ["GITHUB_REPOSITORY", "GH_TOKEN", "MASTODON_INSTANCE", "MASTODON_USERNAME", "MASTODON_TOKEN", "NETLIFY_BUILD_HOOK"];
  for (const name of required) {
    if (!env[name]) throw new Error(`Missing configuration: ${name}`);
  }
  const hook = new URL(env.NETLIFY_BUILD_HOOK);
  if (hook.origin !== "https://api.netlify.com" || !hook.pathname.startsWith("/build_hooks/")) {
    throw new Error("Expected a Netlify build hook URL");
  }
  hook.searchParams.set("trigger_branch", "main");
  const repo = env.GITHUB_REPOSITORY;
  const instance = instanceOrigin(env.MASTODON_INSTANCE);
  const client = createMastodonClient(instance, env.MASTODON_TOKEN, request);
  const getJSON = async (url, options = {}) => {
    const response = await request(url, { ...options, redirect: "error", signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.json();
  };
  // Read the LIVE production site, never an unpublished checkout or PR preview.
  const manifest = await getJSON(new URL("/mastodon-posts.json", siteUrl), { headers: { "Cache-Control": "no-cache" } });
  validateManifest(manifest, siteUrl);
  isAncestor(manifest.revision);

  const account = await client.account();
  if (account.username !== env.MASTODON_USERNAME) throw new Error("Token belongs to a different Mastodon account");
  const headers = {
    Authorization: `Bearer ${env.GH_TOKEN}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
  const endpoint = `https://api.github.com/repos/${repo}/contents/${REGISTRY_PATH}`;
  const file = await getJSON(`${endpoint}?ref=main`, { headers });
  const registry = JSON.parse(Buffer.from(file.content, "base64").toString("utf8"));
  let sha = file.sha;
  let changed = false;
  const needsRebuild = manifest.registryHash !== registryHash(registry);
  let publicationError;
  try {
    const result = await syncPublications({
      manifest, registry, instance, account, client,
      async save(value) {
        // Contents API uses an optimistic SHA check and preserves concurrent CMS
        // changes on main. Conflicts abort rather than overwriting the registry.
        const update = await getJSON(endpoint, {
          method: "PUT", headers,
          body: JSON.stringify({
            branch: "main", sha,
            message: "content: update Mastodon publication registry",
            content: Buffer.from(JSON.stringify(value, null, 2) + "\n").toString("base64"),
          }),
        });
        sha = update.content.sha;
        changed = true;
      },
    });
    log(`Mastodon: ${result.baseline} baseline entries, ${result.published} announcements recorded`);
  } catch (error) {
    publicationError = error;
  }

  let rebuildError;
  if (changed || needsRebuild) {
    try {
      // GITHUB_TOKEN writes do not trigger other GitHub workflows. Explicitly
      // rebuild the production site so its static discussion links catch up.
      const response = await request(hook, {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(20000),
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error(`Netlify rebuild request failed (${response.status})`);
    } catch (error) {
      rebuildError = error;
    }
  }
  if (publicationError && rebuildError) {
    throw new AggregateError([publicationError, rebuildError],
      `Publication failed: ${publicationError.message}; Rebuild failed: ${rebuildError.message}`);
  }
  if (publicationError) throw publicationError;
  if (rebuildError) throw rebuildError;
}

module.exports = { main };

if (require.main === module) {
  main().catch(error => {
    // Avoid logging request headers, response bodies, or secret-bearing URLs.
    console.error(error.message);
    process.exitCode = 1;
  });
}
