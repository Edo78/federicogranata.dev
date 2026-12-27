const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { registryHash } = require("../src/_data/helpers/mastodon");

const ROOT = path.join(__dirname, "..");

test("deployed articles render only recorded discussions with a no-JS fallback and a matching manifest", t => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "blog-mastodon-test-"));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  fs.cpSync(path.join(ROOT, "src"), path.join(workspace, "src"), { recursive: true });
  for (const file of ["eleventy.config.js", "eleventy-blog.js", "package.json", ".eleventyignore"]) {
    fs.copyFileSync(path.join(ROOT, file), path.join(workspace, file));
  }
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(workspace, "node_modules"), "dir");
  const registry = {
    version: 1, initializedAt: "2026-11-29", instance: "https://social.example", accountId: "12",
    posts: { "appunti-elettronici": { state: "posted", statusId: "99", statusUrl: "https://social.example/@bot/99" } },
  };
  fs.writeFileSync(path.join(workspace, "src/_data/mastodon.json"), JSON.stringify(registry));
  execFileSync(path.join(ROOT, "node_modules/.bin/eleventy"), [], {
    cwd: workspace, stdio: "pipe",
    env: { ...process.env, ELEVENTY_ENV: "production", CONTEXT: "production", COMMIT_REF: "a".repeat(40) },
  });
  const read = file => fs.readFileSync(path.join(workspace, "_site", file), "utf8");
  const html = read("tecnologia/appunti-elettronici/index.html");
  assert.match(html, /data-mastodon-discussion data-article="appunti-elettronici"/);
  assert.match(html, /href="https:\/\/social.example\/@bot\/99"/);
  assert.match(html, /data-load-comments data-goatcounter-click="load-comments" hidden/);
  assert.match(html, /<noscript><p[^>]*>Puoi leggere e scrivere/);
  assert.match(html, /src="\/js\/mastodon-comments.js" defer/);
  assert.doesNotMatch(read("tecnologia/creare-prototipi-e-non-solo/index.html"), /data-mastodon-discussion/);
  const manifest = JSON.parse(read("mastodon-posts.json"));
  assert.equal(manifest.production, true);
  assert.equal(manifest.revision, "a".repeat(40));
  assert.equal(manifest.registryHash, registryHash(registry));
  assert.ok(manifest.posts.some(post => post.id === "appunti-elettronici"));
});
