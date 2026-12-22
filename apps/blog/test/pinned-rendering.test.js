const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");

test("pinned posts are rendered in their archives", async (t) => {
  const workspace = fs.mkdtempSync(
    path.join(os.tmpdir(), "blog-pinned-test-")
  );

  t.after(() => {
    fs.rmSync(workspace, { recursive: true, force: true });
  });

  fs.cpSync(
    path.join(ROOT, "src"),
    path.join(workspace, "src"),
    { recursive: true }
  );

  for (const file of [
    "eleventy.config.js",
    "eleventy-blog.js",
    "package.json",
    ".eleventyignore",
  ]) {
    fs.copyFileSync(
      path.join(ROOT, file),
      path.join(workspace, file)
    );
  }

  fs.symlinkSync(
    path.join(ROOT, "node_modules"),
    path.join(workspace, "node_modules"),
    "dir"
  );

  const postsDir = path.join(workspace, "src/content/posts");
  const settingsPath = path.join(workspace, "src/_data/settings.json");
  const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  settings.site.images.feature = { width: 1200 };
  fs.writeFileSync(settingsPath, JSON.stringify(settings));
  const sharp = require("sharp");
  await sharp({ create: { width: 400, height: 100, channels: 3, background: "#d1ad7a" } })
    .png().toFile(path.join(workspace, "src/assets/images/wide-cover.png"));

  // Keep directory data, but isolate the test from real posts.
  for (const file of fs.readdirSync(postsDir)) {
    if (file.endsWith(".md")) {
      fs.unlinkSync(path.join(postsDir, file));
    }
  }

  fs.writeFileSync(
    path.join(postsDir, "pinned-with-cover.md"),
    `---
title: Pinned with cover
description: Featured post with a cover
category: opinioni
format: nota
tags:
  - blog
published: true
pinned: true
status: current
date: 2025-01-02T12:00:00Z
cover: /img/lalba-di-una-nuova-era.jpg
coverAlt: Test cover
---
Featured content with a cover.
`
  );

  fs.writeFileSync(
    path.join(postsDir, "pinned-without-cover.md"),
    `---
title: Pinned without cover
description: Featured post without a cover
category: tecnologia
format: nota
tags:
  - javascript
published: true
pinned: true
status: current
date: 2025-01-01T12:00:00Z
---
Featured content without a cover.
`
  );

  fs.writeFileSync(path.join(postsDir, "wide-cover.md"), `---
title: Wide cover
description: A short image must not be stretched into a larger crop
category: narrativa
format: racconto
tags: [racconto]
published: true
pinned: true
status: current
date: 2025-01-01T12:00:00Z
cover: /img/wide-cover.png
coverAlt: Wide test cover
---
Wide cover content.
`);

  execFileSync(
    path.join(ROOT, "node_modules/.bin/eleventy"),
    [],
    {
      cwd: workspace,
      env: {
        ...process.env,
        ELEVENTY_ENV: "production",
        CONTEXT: "production",
      },
      stdio: "pipe",
    }
  );

  const cases = [
    ["index.html", "/opinioni/pinned-with-cover/"],
    ["opinioni/index.html", "/opinioni/pinned-with-cover/"],
    ["opinioni/tag/blog/index.html", "/opinioni/pinned-with-cover/"],
    ["tecnologia/index.html", "/tecnologia/pinned-without-cover/"],
    ["tecnologia/tag/javascript/index.html", "/tecnologia/pinned-without-cover/"],
  ];

  for (const [file, url] of cases) {
    await t.test(file, () => {
      const html = fs.readFileSync(
        path.join(workspace, "_site", file),
        "utf8"
      );

      const featured = html.match(
        /<article\b[^>]*class="[^"]*\bfeature-panel\b[^"]*"[^>]*>[\s\S]*?<\/article>/
      )?.[0];

      assert.ok(featured, `${file}: featured panel is missing`);

      const link = `href="${url}"`;

      assert.ok(
        featured.includes(link),
        `${file}: featured post link is missing`
      );

      assert.equal(
        html.split(link).length - 1,
        1,
        `${file}: featured post must appear exactly once`
      );
    });
  }

  const output = file => fs.readFileSync(path.join(workspace, "_site", file), "utf8");
  const verifyCrops = async () => {
    for (const file of ["opinioni/index.html", "narrativa/tag/racconto/index.html"]) {
      const feature = output(file).match(/<div class="feature-media">([\s\S]*?)<\/div>/)[1];
      const width = Number(feature.match(/\bwidth="(\d+)"/)[1]);
      const height = Number(feature.match(/\bheight="(\d+)"/)[1]);
      assert.equal(height, Math.round(width * 3 / 4), `${file}: cold and warm metadata must describe the crop`);
      if (file.startsWith("narrativa/")) assert.ok(width <= 133, "400x100 source cannot supply a wider 4:3 crop");
      for (const match of feature.matchAll(/srcset="([^"]+)"/g)) {
        for (const candidate of match[1].split(", ")) {
          const [url, descriptor] = candidate.split(" ");
          const metadata = await sharp(path.join(workspace, "_site", url)).metadata();
          assert.equal(metadata.width, descriptor ? Number(descriptor.slice(0, -1)) : width);
          assert.equal(metadata.height, Math.round(metadata.width * 3 / 4));
        }
      }
    }
  };
  await verifyCrops();
  const topic = "narrativa/tag/romanzo/index.html";
  const canonical = output(topic).match(/<link rel="canonical" href="([^"]+)"/)[1];
  assert.match(output(topic), /name="robots" content="noindex, follow"/);
  assert.ok(!output("sitemap.xml").includes(`<loc>${canonical}</loc>`));
  for (const populated of ["opinioni/tag/blog/index.html", "tecnologia/tag/javascript/index.html"]) {
    assert.doesNotMatch(output(populated), /name="robots" content="noindex/);
    const url = output(populated).match(/<link rel="canonical" href="([^"]+)"/)[1];
    assert.ok(output("sitemap.xml").includes(`<loc>${url}</loc>`), "pinned-only topics remain indexable");
  }

  fs.writeFileSync(path.join(postsDir, "first-novel.md"), `---
title: First novel
description: First published novel
status: current
category: narrativa
format: racconto
tags: [romanzo]
published: true
pinned: true
date: 2025-01-03T12:00:00Z
---
Novel content.
`);
  execFileSync(path.join(ROOT, "node_modules/.bin/eleventy"), [], {
    cwd: workspace,
    env: { ...process.env, ELEVENTY_ENV: "production", CONTEXT: "production" },
    stdio: "pipe",
  });
  await verifyCrops();
  assert.doesNotMatch(output(topic), /name="robots" content="noindex/);
  assert.ok(output("sitemap.xml").includes(`<loc>${canonical}</loc>`), "first publication restores sitemap membership automatically");
});
