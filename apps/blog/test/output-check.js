const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const OUTPUT_DIR = path.join(__dirname, "..", "_site");

test("the privacy notice is published and linked from the blog footer", () => {
  const notice = fs.readFileSync(path.join(OUTPUT_DIR, "privacy/index.html"), "utf8");
  const article = notice.match(/<article\b[^>]*>([\s\S]*?)<\/article>/)?.[1];
  assert.ok(article, "the privacy notice must render in the page layout");
  for (const text of ["GoatCounter", "Netlify", "Cloudflare", "art. 13", "Mastodon"]) {
    assert.ok(article.includes(text), `the privacy notice must mention ${text}`);
  }
  assert.match(article, /<h2>1\. Titolare del trattamento<\/h2>/);
  assert.match(article, /href="mailto:privacy@federicogranata\.dev"/);
  assert.equal(
    article.match(/Ultimo aggiornamento:/g)?.length,
    1,
    "the privacy notice must show exactly one last-updated date"
  );
  assert.doesNotMatch(article, /Versione pubblicata|Ultima revisione/);
  const home = fs.readFileSync(path.join(OUTPUT_DIR, "index.html"), "utf8");
  const footer = home.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1];
  assert.match(footer ?? "", /<a href="\/privacy\/"[^>]*>Privacy<\/a>/);
});

test("the blog no longer publishes a profile page and articles preserve the existing Person identity", () => {
  const schemaFrom = html => {
    const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 1);
    return JSON.parse(scripts[0][1]);
  };
  assert.ok(!fs.existsSync(path.join(OUTPUT_DIR, "about-me/index.html")));
  assert.doesNotMatch(fs.readFileSync(path.join(OUTPUT_DIR, "sitemap.xml"), "utf8"), /\/about-me\//);
  const manifest = JSON.parse(fs.readFileSync(path.join(OUTPUT_DIR, "mastodon-posts.json"), "utf8"));
  const settings = require("../src/_data/settings.json");
  let author;
  for (const post of manifest.posts) {
    const file = path.join(OUTPUT_DIR, decodeURIComponent(new URL(post.url).pathname), "index.html");
    const html = fs.readFileSync(file, "utf8");
    const article = schemaFrom(html);
    assert.equal(article["@type"], "BlogPosting", `${file} must describe a blog article`);
    assert.equal(article.author["@type"], "Person");
    assert.equal(article.author["@id"], new URL("/about-me/#person", settings.site.url).href);
    assert.equal(article.author.name, settings.site.author.name);
    author ??= article.author;
    assert.deepEqual(article.author, author);
    assert.equal(article.url, html.match(/<link rel="canonical" href="([^"]+)"/)[1]);
    assert.deepEqual(article.mainEntityOfPage, { "@type": "WebPage", "@id": article.url });
    const category = settings.categories.find(item => new URL(post.url).pathname.startsWith(`/${item.slug}/`));
    assert.equal(article.articleSection, category.name);
    assert.equal(article.inLanguage, settings.site.language);
    if (article.keywords) assert.ok(!article.keywords.includes("post"));
  }
});

test("only production public pages permit indexing and previews do not advertise a sitemap", () => {
  const production = process.env.CONTEXT === "production";
  for (const file of walk(OUTPUT_DIR).filter(file => file.endsWith(".html"))) {
    const html = fs.readFileSync(file, "utf8");
    const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
    const admin = file.includes(`${path.sep}admin${path.sep}`);
    const emptyTopic = file.includes(`${path.sep}tag${path.sep}`) && html.includes("Non ci sono ancora articoli pubblicati su questo topic.");
    assert.equal(noindex, !production || admin || emptyTopic, `${file}: unexpected indexing policy`);
  }
  const headers = fs.readFileSync(path.join(OUTPUT_DIR, "_headers"), "utf8");
  assert.equal(/^\/\*\s*\n\s*X-Robots-Tag:\s*noindex/m.test(headers), !production);
  const settings = require("../src/_data/settings.json");
  for (const feed of ["/feed.xml", ...settings.categories.map(category => `/${category.slug}/feed.xml`)]) {
    assert.ok(headers.includes(`${feed}\n  X-Robots-Tag: noindex`), `${feed} must be excluded from indexing`);
    assert.match(fs.readFileSync(path.join(OUTPUT_DIR, feed), "utf8"), /<feed\b/);
  }
  const robots = fs.readFileSync(path.join(OUTPUT_DIR, "robots.txt"), "utf8");
  assert.equal(robots.includes("Sitemap:"), production);
  assert.doesNotMatch(robots, /Disallow:\s*\//);
});

test("the blog verifies both personal and bot Mastodon identities in static HTML", () => {
  const html = fs.readFileSync(path.join(OUTPUT_DIR, "index.html"), "utf8");
  const head = html.split("</head>")[0];
  assert.ok(head.includes('<link rel="me" href="https://mastodon.uno/@edo78">'));
  assert.ok(head.includes('<link rel="me" href="https://mastodon.uno/@edo_e_le_sue_farneticazioni">'));
  assert.match(html, /<a href="https:\/\/mastodon.uno\/@edo78"[^>]*rel="me"/);
});

test("every category and topic archive exposes its category feed, including pinned-only pages", () => {
  let archives = 0;
  for (const file of walk(OUTPUT_DIR).filter(file => file.endsWith(".html"))) {
    const html = fs.readFileSync(file, "utf8");
    if (!html.includes('class="archive-section"') || file === path.join(OUTPUT_DIR, "index.html")) continue;
    const relative = path.relative(OUTPUT_DIR, file).split(path.sep);
    if (relative.length < 2 || relative[0] === "page") continue;
    const category = relative[0];
    assert.ok(html.includes(`<a href="/${category}/feed.xml"`), `${file} must show its category feed`);
    archives++;
  }
  assert.ok(archives > 0);
});

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(filePath) : [filePath];
  });
}

test("generated social images resolve to published files", () => {
  const htmlFiles = walk(OUTPUT_DIR).filter((file) => file.endsWith(".html"));
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const imageMatches = html.matchAll(/<(?:meta property="og:image" content|meta name="twitter:image" content)="[^"]+\/([^/"]+)"/g);
    for (const match of imageMatches) {
      assert.ok(fs.existsSync(path.join(OUTPUT_DIR, "img", match[1])), `${file} references missing image ${match[1]}`);
    }
  }
});

test("legacy KOReader and home automation articles retain their restored covers", () => {
  for (const slug of ["appunti-elettronici", "domotica-e-come-implementarla"]) {
    const html = fs.readFileSync(path.join(OUTPUT_DIR, "tecnologia", slug, "index.html"), "utf8");
    assert.match(html, /class="post-cover\b/);
    assert.ok(html.includes(`/img/${slug}.jpg`), `${slug} must retain its original social cover`);
  }
});

test("responsive and structured-data images resolve to published files", () => {
  const htmlFiles = walk(OUTPUT_DIR).filter((file) => file.endsWith(".html"));
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    const images = [];
    for (const match of html.matchAll(/\bsrcset="([^"]+)"/g)) {
      images.push(...match[1].split(",").map(candidate => candidate.trim().split(/\s+/)[0]));
    }
    for (const match of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      const schema = JSON.parse(match[1]);
      if (schema.image) images.push(schema.image);
    }
    for (const image of images) {
      const url = new URL(image, canonical || "https://example.com/");
      assert.ok(fs.existsSync(path.join(OUTPUT_DIR, decodeURIComponent(url.pathname))), `${file} references missing image ${image}`);
    }
  }
});

test("featured covers match their 4:3 slot without cropping full-size article covers", async () => {
  const sharp = require("sharp");
  const home = fs.readFileSync(path.join(OUTPUT_DIR, "index.html"), "utf8");
  const feature = home.match(/<div class="feature-media">([\s\S]*?)<\/div>/)?.[1];
  assert.ok(feature, "the featured cover must be present");
  assert.match(feature, /calc\(100vw - 84px\)/);
  const width = Number(feature.match(/\bwidth="(\d+)"/)[1]);
  const height = Number(feature.match(/\bheight="(\d+)"/)[1]);
  assert.ok(Math.abs(height - width * 3 / 4) <= 1, "intrinsic dimensions must match the displayed crop");
  const source = feature.match(/\bsrc="([^"]+)"/)[1];
  const metadata = await sharp(path.join(OUTPUT_DIR, source)).metadata();
  assert.ok(Math.abs(metadata.height - metadata.width * 3 / 4) <= 1);
  assert.ok(metadata.width <= width, "the fallback belongs to the advertised responsive family");

  const article = fs.readFileSync(path.join(OUTPUT_DIR, "narrativa/tra-le-stelle/index.html"), "utf8");
  const cover = article.match(/<div class="post-cover[^\"]*">([\s\S]*?)<\/div>/)[1];
  assert.notEqual(cover.match(/\bsrc="([^"]+)"/)[1], source);
  assert.ok(Number(cover.match(/\bheight="(\d+)"/)[1]) > Number(cover.match(/\bwidth="(\d+)"/)[1]),
    "the article's portrait cover must retain its original aspect ratio");
});

test("local fonts preload the faces actually used above the fold", () => {
  const html = fs.readFileSync(path.join(OUTPUT_DIR, "index.html"), "utf8");
  const preloads = [...html.matchAll(/<link rel="preload"[^>]+as="font"[^>]+href="([^"]+)"[^>]*>/g)].map(match => match[1]);
  assert.deepEqual(preloads, ["/fonts/newsreader-600.woff2", "/fonts/ibm-plex-sans-regular.woff2"]);
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com|data-font-stylesheet/);
  for (const font of preloads) assert.ok(fs.existsSync(path.join(OUTPUT_DIR, font)));
});

test("production admin output contains no inline scripts or local backend", () => {
  const adminHtml = fs.readFileSync(path.join(OUTPUT_DIR, "admin", "index.html"), "utf8");
  const adminConfig = fs.readFileSync(path.join(OUTPUT_DIR, "admin", "config.yml"), "utf8");
  assert.doesNotMatch(adminHtml, /<script(?:\s[^>]*)?>\s*[^<\s]/i);
  assert.match(adminHtml, /src="\/js\/admin\.js"/);
  assert.doesNotMatch(adminConfig, /local_backend:\s*true/);
});

test("published CMS uses GitHub OAuth and the intended content branch", () => {
  const env = require("../src/_data/env.js");
  const config = fs.readFileSync(path.join(OUTPUT_DIR, "admin", "config.yml"), "utf8");
  assert.match(config, /name: github/);
  assert.doesNotMatch(config, /name: git-gateway/);
  assert.ok(config.includes(`repo: ${JSON.stringify(env.CMS_GITHUB_REPO)}`));
  assert.ok(config.includes(`branch: ${JSON.stringify(env.CMS_GITHUB_BRANCH)}`));
  assert.ok(config.includes(`site_domain: ${JSON.stringify(env.CMS_OAUTH_SITE_DOMAIN)}`));
  assert.match(config, /base_url: https:\/\/api\.netlify\.com/);
  assert.doesNotMatch(config, /client_secret|access_token/i);
});

test("generated CMS options remain valid quoted YAML scalars", () => {
  const adminConfig = fs.readFileSync(path.join(OUTPUT_DIR, "admin", "config.yml"), "utf8");
  assert.doesNotMatch(adminConfig, /&quot;/);
  assert.match(adminConfig, /\{ label: "Tecnologia", value: "tecnologia" \}/);
  assert.match(adminConfig, /\{ label: "Opinione", value: "opinione" \}/);
});

test("CMS defaults to descending publication date while retaining alternative sort fields", () => {
  const yaml = require("js-yaml");
  const config = yaml.load(fs.readFileSync(path.join(OUTPUT_DIR, "admin", "config.yml"), "utf8"));
  const posts = config.collections.find(collection => collection.name === "posts");
  assert.deepEqual(posts.sortable_fields, [
    { field: "date", default_sort: "desc" }, "title", "description", "commit_author", "commit_date",
  ]);
});

test("attachment media folders are rooted under assets instead of editorial collections", () => {
  const config = fs.readFileSync(path.join(OUTPUT_DIR, "admin", "config.yml"), "utf8");
  assert.match(config, /^media_folder: "apps\/blog\/src\/assets\/images"/m);
  assert.match(config, /widget: "file"\s+media_folder: "\/apps\/blog\/src\/assets\/files"\s+public_folder: "\/files"/);
  const fieldFolders = [...config.matchAll(/^[ \t]+media_folder: "([^"]+)"/gm)].map(match => match[1]);
  assert.ok(fieldFolders.length > 0);
  assert.ok(fieldFolders.every(folder => folder.startsWith("/apps/blog/src/assets/")));
});

test("public pages have one h1 and the favicon is emitted", () => {
  const htmlFiles = walk(OUTPUT_DIR).filter((file) => file.endsWith(".html") && !file.includes(`${path.sep}admin${path.sep}`));
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const h1Count = (html.match(/<h1\b/g) || []).length;
    assert.equal(h1Count, 1, `${file} should contain exactly one h1`);
  }
  assert.ok(fs.existsSync(path.join(OUTPUT_DIR, "favicon.svg")));
  const ico = fs.readFileSync(path.join(OUTPUT_DIR, "favicon.ico"));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 3);
  assert.deepEqual([0, 1, 2].map(index => ico[6 + index * 16]), [16, 32, 48]);
  const home = fs.readFileSync(path.join(OUTPUT_DIR, "index.html"), "utf8");
  assert.match(home, /<link rel="icon" href="\/favicon.ico"/);
});

test("internal page assets and links resolve", () => {
  const htmlFiles = walk(OUTPUT_DIR).filter((file) => file.endsWith(".html"));
  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const references = html.matchAll(/\b(?:href|src)="(\/[^"?#]*)/g);
    for (const match of references) {
      const assetPath = decodeURIComponent(match[1]);
      // These routes are handled at the edge; deployment-check.py verifies both rules.
      if (assetPath === "/about-me/" || assetPath === "/about-me") continue;
      const relativePath = assetPath.endsWith("/") ? `${assetPath}index.html` : assetPath;
      const resolvedPath = path.resolve(OUTPUT_DIR, `.${relativePath}`);
      assert.ok(resolvedPath.startsWith(`${OUTPUT_DIR}${path.sep}`), `${file} references a path outside the output directory: ${match[1]}`);
      assert.ok(fs.existsSync(resolvedPath), `${file} references missing ${match[1]}`);
    }
  }
});

test("sitemap includes populated archives and excludes empty topics", () => {
  const sitemap = fs.readFileSync(path.join(OUTPUT_DIR, "sitemap.xml"), "utf8");
  const htmlFiles = walk(OUTPUT_DIR).filter((file) =>
    file.endsWith(".html") &&
    !file.endsWith(`${path.sep}404.html`) &&
    !file.includes(`${path.sep}admin${path.sep}`)
  );

  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
    assert.ok(canonical, `${file} is missing a canonical URL`);
    const entry = `<loc>${canonical}</loc>`;
    const emptyTopic = file.includes(`${path.sep}tag${path.sep}`) && html.includes("Non ci sono ancora articoli pubblicati su questo topic.");
    assert.equal(sitemap.includes(entry), !emptyTopic, `${file}: unexpected sitemap membership`);
  }
});

test("mobile navigation is usable without script enhancement", () => {
  const home = fs.readFileSync(path.join(OUTPUT_DIR, "index.html"), "utf8");
  assert.match(home, /<details class="mobile-nav/);
  assert.match(home, /<summary class="menu-button">/);
  assert.doesNotMatch(home, /id="menu-toggle"/);
});

test("desktop and mobile navigation follow the configured category order", () => {
  const settings = require("../src/_data/settings.json");
  const home = fs.readFileSync(path.join(OUTPUT_DIR, "index.html"), "utf8");
  const expected = ["/", ...settings.categories.map(category => `/${category.slug}/`), "/about-me/"];
  for (const selector of [/id="nav-menu"[^>]*>([\s\S]*?)<\/ul>/, /class="mobile-menu[^"]*"[^>]*>([\s\S]*?)<\/ul>/]) {
    const menu = home.match(selector)?.[1];
    assert.ok(menu, "navigation menu must be rendered");
    assert.deepEqual([...menu.matchAll(/href="([^"]+)"/g)].map(match => match[1]), expected);
  }
  const config = fs.readFileSync(path.join(OUTPUT_DIR, "admin", "config.yml"), "utf8");
  assert.doesNotMatch(config, /name:\s*"navigation"/);
});

test("build script applies production mode to CSS and Eleventy", () => {
  const packageJson = require("../package.json");
  const assignments = packageJson.scripts.build.match(/ELEVENTY_ENV=production/g) || [];
  assert.equal(assignments.length, 2);
});

test("admin CSP is scoped after the strict public policy", () => {
  const netlifyConfig = fs.readFileSync(path.join(__dirname, "../../../netlify.toml"), "utf8");
  const publicRule = netlifyConfig.indexOf('for = "/*"');
  const adminRule = netlifyConfig.indexOf('for = "/admin/*"');
  assert.ok(publicRule >= 0 && adminRule > publicRule);

  const publicPolicy = netlifyConfig.slice(publicRule, adminRule);
  const adminPolicy = netlifyConfig.slice(adminRule);
  assert.doesNotMatch(publicPolicy, /unsafe-eval/);
  assert.match(adminPolicy, /unsafe-eval/);
});

test("editor CSP permits media reads before upload without relaxing public pages", () => {
  const config = fs.readFileSync(path.join(__dirname, "../../../netlify.toml"), "utf8");
  const publicRule = config.indexOf('for = "/*"');
  const adminRule = config.indexOf('for = "/admin/*"');
  const publicPolicy = config.slice(publicRule, adminRule).match(/Content-Security-Policy = "([^"]+)"/)[1];
  const adminPolicy = config.slice(adminRule).match(/Content-Security-Policy = "([^"]+)"/)[1];
  const directives = Object.fromEntries(adminPolicy.split(";").filter(value => value.trim()).map(value => {
    const [name, ...sources] = value.trim().split(/\s+/);
    return [name, sources];
  }));
  assert.ok(directives["connect-src"].includes("blob:"), "Decap fetches temporary assets before persisting them");
  assert.ok(directives["connect-src"].includes("https://raw.githubusercontent.com"));
  assert.ok(directives["img-src"].includes("https://raw.githubusercontent.com"));
  assert.ok(directives["img-src"].includes("https://avatars.githubusercontent.com"));
  assert.doesNotMatch(publicPolicy, /blob:|raw\.githubusercontent\.com|avatars\.githubusercontent\.com/);
});

test("published articles are reachable exactly once in their respective archives", () => {
  const htmlFiles = walk(OUTPUT_DIR)
    .filter(file => file.endsWith(".html"));

  const pages = new Map(htmlFiles.map(file => [
    path.relative(OUTPUT_DIR, file).split(path.sep).join("/"),
    fs.readFileSync(file, "utf8"),
  ]));

  function internalLinks(html) {
    return [...html.matchAll(/\bhref="(\/[^"]*)"/g)]
      .map(match => match[1])
      .filter(href => !href.startsWith("//"))
      .map(href => decodeURIComponent(
        new URL(href, "https://example.com").pathname
      ));
  }

  function archivePages(archiveUrl) {
    const prefix = archiveUrl.slice(1);

    assert.ok(
      pages.has(`${prefix}index.html`),
      `Missing archive ${archiveUrl}`
    );

    return [...pages.entries()]
      .filter(([file]) =>
        file === `${prefix}index.html` ||
        (
          file.startsWith(prefix) &&
          /^page\/\d+\/index\.html$/.test(
            file.slice(prefix.length)
          )
        )
      );
  }

  const settings = require("../src/_data/settings.json");
  const categories = new Set(
    settings.categories.map(category => category.slug)
  );

  for (const [file, html] of pages) {
    const parts = file.split("/");

    if (
      parts.length !== 3 ||
      !categories.has(parts[0]) ||
      parts[2] !== "index.html"
    ) continue;

    const header = html.match(
      /<header class="article-header">([\s\S]*?)<\/header>/
    )?.[1];

    assert.ok(header, `${file}: article header is missing`);

    const postUrl = `/${file.replace(/index\.html$/, "")}`;
    const category = file.split("/")[0];

    const topics = internalLinks(header)
      .filter(url => url.startsWith(`/${category}/tag/`));

    const archives = new Set([
      "/",
      `/${category}/`,
      ...topics,
    ]);

    for (const archive of archives) {
      const occurrences = archivePages(archive)
        .flatMap(([, content]) => internalLinks(content))
        .filter(url => url === postUrl)
        .length;

      assert.equal(
        occurrences,
        1,
        `${postUrl} must appear exactly once in ${archive}`
      );
    }
  }
});

test("GoatCounter is enabled only on public production pages", () => {
  const htmlFiles = walk(OUTPUT_DIR)
    .filter(file => file.endsWith(".html"));

  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, "utf8");
    const isAdmin = file.includes(
      `${path.sep}admin${path.sep}`
    );

    const enabled =
      process.env.CONTEXT === "production" && !isAdmin;

    const endpoints = html.match(
      /data-goatcounter="https:\/\/stats\.federicogranata\.dev\/count"/g
    ) || [];

    const scripts = html.match(
      /src="\/js\/goatcounter\.js"/g
    ) || [];

    const errorTracking = html.match(/src="\/js\/goatcounter-404\.js"/g) || [];
    const is404 = file === path.join(OUTPUT_DIR, "404.html");
    assert.equal(errorTracking.length, enabled && is404 ? 1 : 0,
      `${file}: unexpected 404 tracking configuration`);
    assert.doesNotMatch(html, /<script>\s*window\.goatcounter/,
      `${file}: analytics configuration must not use inline scripts`);
    if (enabled && is404) {
      assert.ok(html.includes('<script src="/js/goatcounter-404.js"></script>'),
        "404 configuration must load synchronously without async or defer");
      assert.ok(html.indexOf('src="/js/goatcounter-404.js"') < html.indexOf('src="/js/goatcounter.js"'),
        "404 configuration must execute before the async counter");
    }

    assert.equal(
      endpoints.length,
      enabled ? 1 : 0,
      `${file}: unexpected GoatCounter endpoint count`
    );

    assert.equal(
      scripts.length,
      enabled ? 1 : 0,
      `${file}: unexpected GoatCounter script count`
    );
  }
});

test("the build publishes a timestamp-only scheduled-publication manifest with safe shape", () => {
  const manifestPath = path.join(__dirname, "..", "_site", "scheduled.json");
  const raw = fs.readFileSync(manifestPath, "utf8");
  const payload = JSON.parse(raw);
  assert.deepEqual(Object.keys(payload).sort(), ["generatedAt", "scheduled"]);
  assert.ok(typeof payload.generatedAt === "string" && !Number.isNaN(Date.parse(payload.generatedAt)),
    "generatedAt must be a valid ISO timestamp");
  assert.ok(Array.isArray(payload.scheduled), "scheduled must be an array");
  for (const entry of payload.scheduled) {
    const keys = Object.keys(entry);
    assert.deepEqual(keys, ["at"], `scheduled entry must only expose 'at' (got ${keys.join(",")})`);
    assert.ok(typeof entry.at === "string" && !Number.isNaN(Date.parse(entry.at)),
      `scheduled entry 'at' must be an ISO timestamp (got ${entry.at})`);
    assert.ok(Date.parse(entry.at) > Date.parse(payload.generatedAt), "scheduled timestamps must follow the build snapshot");
  }
});
