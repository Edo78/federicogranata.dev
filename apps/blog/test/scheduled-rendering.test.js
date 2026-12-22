const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");

// Resolve the actual Eleventy JS entry point instead of the pnpm shell shim.
// pnpm creates bash shims in node_modules/.bin/; Node cannot execute those with --require.
function resolveEleventyBin() {
  const eleventy = require.resolve("@11ty/eleventy");
  let dir = path.dirname(eleventy);
  while (!fs.existsSync(path.join(dir, "package.json"))) dir = path.dirname(dir);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
  const b = typeof pkg.bin === "string" ? pkg.bin : pkg.bin.eleventy;
  return path.resolve(dir, b);
}
const ELEVENTY_BIN = resolveEleventyBin();

const BEFORE = "2026-12-01T10:00:00.000Z";
const DUE = "2026-12-01T10:01:00.000Z";

function fixture(t, { advanceAtManifest = false, blankFutureCover = false } = {}) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "blog-schedule-test-"));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  fs.cpSync(path.join(ROOT, "src"), path.join(workspace, "src"), { recursive: true });
  for (const file of ["eleventy.config.js", "eleventy-blog.js", "package.json", ".eleventyignore"]) {
    fs.copyFileSync(path.join(ROOT, file), path.join(workspace, file));
  }
  fs.copyFileSync(path.join(ROOT, "tailwind.css"), path.join(workspace, "tailwind.css"));
  if (advanceAtManifest) {
    fs.renameSync(path.join(workspace, "eleventy.config.js"), path.join(workspace, "base-config.cjs"));
    fs.writeFileSync(path.join(workspace, "eleventy.config.js"), `
const configure = require("./base-config.cjs");
module.exports = config => {
  const addFilter = config.addFilter.bind(config);
  config.addFilter = (name, callback) => addFilter(name, name === "scheduleManifest" ? (...args) => {
    Date.now = () => Date.parse("${DUE}");
    return callback(...args);
  } : callback);
  return configure(config);
};
`);
  }
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(workspace, "node_modules"), "dir");
  const posts = path.join(workspace, "src/content/posts");
  for (const file of fs.readdirSync(posts)) if (file.endsWith(".md")) fs.unlinkSync(path.join(posts, file));
  for (const [slug, date, published] of [
    ["already-live", "2025-01-01T12:00:00Z", true],
    ["future-secret", "2026-12-01T11:01:00+01:00", true],
    ["later-secret", "2026-12-01T12:00:00Z", true],
    ["unapproved-draft", "2026-12-01T10:30:00Z", false],
  ]) {
    fs.writeFileSync(path.join(posts, `${slug}.md`), `---
title: ${slug}
description: Private scheduling fixture
category: tecnologia
format: nota
tags: [javascript]
published: ${published}
pinned: false
status: current
date: ${date}${blankFutureCover && slug === "future-secret" ? '\ncover: /img/appunti-elettronici.jpg\ncoverAlt: "   "' : ""}
---
Private article content for ${slug}.
`);
  }
  fs.writeFileSync(path.join(workspace, "clock.cjs"), "Date.now = () => Date.parse(process.env.FIXTURE_NOW);\n");
  const output = path.join(workspace, "_site");
  return {
    build(now = BEFORE, context = "production", { environment = "production", clean = true, viaNpm = false } = {}) {
      if (clean) fs.rmSync(output, { recursive: true, force: true });
      const command = viaNpm ? "npm" : process.execPath;
      const args = viaNpm ? ["run", "build"] : ["--require", path.join(workspace, "clock.cjs"), ELEVENTY_BIN];
      execFileSync(command, args, {
        cwd: workspace, stdio: "pipe",
        env: { ...process.env, FIXTURE_NOW: now, CONTEXT: context, ELEVENTY_ENV: environment,
          ...(viaNpm ? { NODE_OPTIONS: `--require ${path.join(workspace, "clock.cjs")}` } : {}),
        },
      });
    },
    exists: file => fs.existsSync(path.join(output, file)),
    read: file => fs.readFileSync(path.join(output, file), "utf8"),
  };
}

test("production rejects a scheduled post with a blank cover alternative before its due date", t => {
  const site = fixture(t, { blankFutureCover: true });
  assert.throws(() => site.build(), /future-secret.*nonblank coverAlt/);
  assert.equal(site.exists("scheduled.json"), false);
});

test("production does not emit future article pages or leak their content through public indexes", t => {
  const site = fixture(t);
  site.build();
  assert.equal(site.exists("tecnologia/future-secret/index.html"), false);
  assert.equal(site.exists("tecnologia/later-secret/index.html"), false);
  assert.equal(site.exists("tecnologia/unapproved-draft/index.html"), false);
  assert.equal(site.exists("tecnologia/already-live/index.html"), true);
  for (const file of ["index.html", "tecnologia/index.html", "tecnologia/tag/javascript/index.html", "feed.xml", "sitemap.xml", "mastodon-posts.json", "scheduled.json"]) {
    assert.ok(!site.read(file).includes("future-secret"), `${file} must not expose future content`);
  }
  assert.deepEqual(JSON.parse(site.read("scheduled.json")), {
    generatedAt: BEFORE,
    scheduled: [{ at: DUE }, { at: "2026-12-01T12:00:00.000Z" }],
  });
});

test("the due-time build publishes the article and removes only its timestamp from the schedule", t => {
  const site = fixture(t);
  site.build(DUE);
  assert.equal(site.exists("tecnologia/future-secret/index.html"), true);
  assert.equal(site.exists("tecnologia/later-secret/index.html"), false);
  assert.equal(site.exists("tecnologia/unapproved-draft/index.html"), false);
  assert.ok(site.read("feed.xml").includes("future-secret"));
  assert.ok(site.read("mastodon-posts.json").includes("future-secret"));
  assert.deepEqual(JSON.parse(site.read("scheduled.json")), {
    generatedAt: DUE, scheduled: [{ at: "2026-12-01T12:00:00.000Z" }],
  });
});

test("deploy previews show approved future articles without publishing unapproved drafts", t => {
  const site = fixture(t);
  site.build(BEFORE, "deploy-preview");
  assert.equal(site.exists("tecnologia/future-secret/index.html"), true);
  assert.equal(site.exists("tecnologia/later-secret/index.html"), true);
  assert.equal(site.exists("tecnologia/unapproved-draft/index.html"), false);
  assert.ok(site.read("index.html").includes("future-secret"));
  assert.deepEqual(JSON.parse(site.read("scheduled.json")).scheduled, [{ at: DUE }, { at: "2026-12-01T12:00:00.000Z" }]);
});

test("a post becoming due during rendering stays in the schedule until a build publishes its page", t => {
  const site = fixture(t, { advanceAtManifest: true });
  site.build(BEFORE);
  assert.equal(site.exists("tecnologia/future-secret/index.html"), false);
  assert.deepEqual(JSON.parse(site.read("scheduled.json")), {
    generatedAt: BEFORE, scheduled: [{ at: DUE }, { at: "2026-12-01T12:00:00.000Z" }],
  });
});

test("the production npm build removes future and draft pages left by development or preview builds", t => {
  for (const [context, environment] of [["dev", "development"], ["deploy-preview", "production"]]) {
    const site = fixture(t);
    site.build(BEFORE, context, { environment });
    assert.equal(site.exists("tecnologia/future-secret/index.html"), true);
    assert.equal(site.exists("tecnologia/unapproved-draft/index.html"), environment === "development");
    // Deliberately retain the output: the production command itself must clean it.
    site.build(BEFORE, "production", { clean: false, viaNpm: true });
    assert.equal(site.exists("tecnologia/future-secret/index.html"), false);
    assert.equal(site.exists("tecnologia/later-secret/index.html"), false);
    assert.equal(site.exists("tecnologia/unapproved-draft/index.html"), false);
    assert.equal(site.exists("tecnologia/already-live/index.html"), true);
    assert.ok(site.read("css/style.css").length > 0);
    assert.deepEqual(JSON.parse(site.read("scheduled.json")).scheduled, [{ at: DUE }, { at: "2026-12-01T12:00:00.000Z" }]);
  }
});
