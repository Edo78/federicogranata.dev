const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");

function buildFixture(t, configure = () => {}, { context = "deploy-preview" } = {}) {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "blog-profile-test-"));
  t.after(() => fs.rmSync(workspace, { recursive: true, force: true }));
  fs.cpSync(path.join(ROOT, "src"), path.join(workspace, "src"), { recursive: true });
  for (const file of ["eleventy.config.js", "eleventy-blog.js", "package.json", ".eleventyignore"]) {
    fs.copyFileSync(path.join(ROOT, file), path.join(workspace, file));
  }
  fs.symlinkSync(path.join(ROOT, "node_modules"), path.join(workspace, "node_modules"), "dir");
  const posts = path.join(workspace, "src/content/posts");
  for (const file of fs.readdirSync(posts)) {
    if (file.endsWith(".md")) fs.unlinkSync(path.join(posts, file));
  }
  for (const [slug, category, format, topic] of [
    ["technical-note", "tecnologia", "nota", "javascript"],
    ["short-story", "narrativa", "racconto", "racconto"],
  ]) {
    fs.writeFileSync(path.join(posts, `${slug}.md`), `---
title: ${slug}
description: A published fixture
category: ${category}
format: ${format}
tags: [${topic}]
published: true
pinned: false
status: current
date: 2026-01-01T12:00:00Z
---
A published article.
`);
  }
  const settingsPath = path.join(workspace, "src/_data/settings.json");
  const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  configure({ settings, workspace, posts });
  fs.writeFileSync(settingsPath, JSON.stringify(settings));
  execFileSync(path.join(ROOT, "node_modules/.bin/eleventy"), [], {
    cwd: workspace, stdio: "pipe",
    env: { ...process.env, ELEVENTY_ENV: "production", CONTEXT: context },
  });
  return {
    settings,
    html: file => fs.readFileSync(path.join(workspace, "_site", file), "utf8"),
  };
}

function structuredData(html) {
  const scripts = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, "the page must contain one valid JSON-LD document");
  return JSON.parse(scripts[0][1]);
}

test("the canonical about page identifies its author as the ProfilePage main entity", t => {
  const site = buildFixture(t);
  const schema = structuredData(site.html("about-me/index.html"));
  const url = new URL("/about-me/", site.settings.site.url).href;
  assert.equal(schema["@context"], "https://schema.org");
  assert.equal(schema["@type"], "ProfilePage");
  assert.equal(schema.url, url);
  assert.equal(schema.mainEntity["@type"], "Person");
  assert.equal(schema.mainEntity["@id"], `${url}#person`);
  assert.equal(schema.mainEntity.url, url);
  assert.equal(schema.mainEntity.name, site.settings.site.author.name);
});

test("all article formats publish BlogPosting metadata with the same canonical Person identity", t => {
  const site = buildFixture(t);
  const person = structuredData(site.html("about-me/index.html")).mainEntity;
  for (const file of ["tecnologia/technical-note/index.html", "narrativa/short-story/index.html"]) {
    const html = site.html(file);
    const schema = structuredData(html);
    assert.equal(schema["@type"], "BlogPosting");
    assert.deepEqual(schema.author, person);
    assert.equal(schema.url, html.match(/<link rel="canonical" href="([^"]+)"/)[1]);
    assert.match(schema.url, /^https:\/\//);
    assert.equal(schema.datePublished, "2026-01-01T12:00:00.000Z");
    assert.equal(schema.dateModified, schema.datePublished);
    assert.equal(schema.description, "A published fixture");
    assert.ok(!Object.hasOwn(schema, "image"), "articles without a cover must not invent an image");
  }
});

test("BlogPosting describes its canonical page, visible category, topics and configured language", t => {
  const site = buildFixture(t, ({ settings }) => { settings.site.language = "it-IT"; });
  for (const [file, category, keyword] of [
    ["tecnologia/technical-note/index.html", "tecnologia", "javascript"],
    ["narrativa/short-story/index.html", "narrativa", "racconto"],
  ]) {
    const html = site.html(file);
    const schema = structuredData(html);
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)[1];
    assert.deepEqual(schema.mainEntityOfPage, { "@type": "WebPage", "@id": canonical });
    assert.equal(schema.articleSection, site.settings.categories.find(item => item.slug === category).name);
    assert.ok(html.includes(schema.articleSection));
    assert.deepEqual(schema.keywords, [keyword]);
    assert.equal(schema.inLanguage, "it-IT");
    assert.ok(!schema.keywords.includes("post"));
  }
});

test("articles with no editorial topics omit keywords rather than publishing the reserved post tag", t => {
  const site = buildFixture(t, ({ posts }) => {
    const file = path.join(posts, "technical-note.md");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("tags: [javascript]", "tags: []"));
  });
  const article = structuredData(site.html("tecnologia/technical-note/index.html"));
  assert.ok(!Object.hasOwn(article, "keywords"));
  assert.equal(article.articleSection, "Tecnologia");
});

test("preview contexts are noindex while production public pages remain indexable", t => {
  for (const context of ["deploy-preview", "branch-deploy", "production"]) {
    const site = buildFixture(t, () => {}, { context });
    const preview = context !== "production";
    for (const file of ["index.html", "about-me/index.html", "tecnologia/technical-note/index.html", "narrativa/short-story/index.html"]) {
      const meta = site.html(file).match(/<meta name="robots" content="([^"]+)"/);
      assert.equal(Boolean(meta?.[1].includes("noindex")), preview, `${context}: ${file}`);
    }
    assert.equal(/^\/\*\s*\n\s*X-Robots-Tag:\s*noindex/m.test(site.html("_headers")), preview);
    const robots = site.html("robots.txt");
    assert.doesNotMatch(robots, /Disallow:\s*\//, "crawlers must be able to read noindex");
    assert.equal(robots.includes("Sitemap:"), !preview);
    if (!preview) assert.ok(robots.includes(`${site.settings.site.url}/sitemap.xml`));
    assert.match(site.html("admin/index.html"), /name="robots" content="noindex"/);
  }
});

test("CMS author settings drive visible profile details and deduplicated personal identity links", t => {
  const site = buildFixture(t, ({ settings }) => {
    Object.assign(settings.site.author, {
      name: "Autore di prova", alternateName: "Alias di prova", description: "Una biografia gestita nel CMS.",
      jobTitle: "Professione dichiarata", knowsAbout: ["Competenza dichiarata"],
      sameAs: [settings.site.author.social.github, "https://professional.example/person/"],
    });
  });
  const html = site.html("about-me/index.html");
  const visibleHtml = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "");
  const person = structuredData(html).mainEntity;
  for (const field of ["name", "alternateName", "description", "jobTitle"]) {
    assert.equal(person[field], site.settings.site.author[field]);
    assert.ok(visibleHtml.includes(person[field]), `${field} must also be visible`);
  }
  assert.deepEqual(person.knowsAbout, ["Competenza dichiarata"]);
  assert.ok(visibleHtml.includes(person.knowsAbout[0]));
  assert.deepEqual(person.sameAs, [
    ...Object.values(site.settings.site.author.social),
    "https://professional.example/person/",
  ]);
  assert.ok(!person.sameAs.includes("https://mastodon.uno/@edo_e_le_sue_farneticazioni"));
  for (const url of person.sameAs) assert.ok(visibleHtml.includes(`href="${url}"`));
  const yaml = require("js-yaml");
  const config = yaml.load(site.html("admin/config.yml"));
  const fields = config.collections.find(collection => collection.name === "settings").files[0].fields
    .find(field => field.name === "site").fields.find(field => field.name === "author").fields;
  for (const name of ["name", "alternateName", "description", "jobTitle", "knowsAbout", "sameAs"]) {
    assert.ok(fields.some(field => field.name === name), `author.${name} must be editable in Decap`);
  }
});

test("LinkedIn is an optional Social field and appears once in the shared Person profiles", t => {
  const linkedin = "https://www.linkedin.com/in/profile-fixture/";
  const site = buildFixture(t, ({ settings }) => {
    settings.site.author.social.linkedin = linkedin;
    settings.site.author.sameAs = [linkedin, "https://professional.example/person/"];
  });
  const html = site.html("about-me/index.html");
  const person = structuredData(html).mainEntity;
  assert.equal(person.sameAs.filter(url => url === linkedin).length, 1);
  assert.ok(person.sameAs.includes(site.settings.site.author.social.github));
  assert.ok(person.sameAs.includes(site.settings.site.author.social.mastodon));
  assert.match(html, /href="https:\/\/www\.linkedin\.com\/in\/profile-fixture\/"[^>]*>LinkedIn<\/a>/);
  assert.ok(html.split('<footer class="site-footer">')[1].includes(`href="${linkedin}"`));
  const config = require("js-yaml").load(site.html("admin/config.yml"));
  const authorFields = config.collections.find(collection => collection.name === "settings").files[0].fields
    .find(field => field.name === "site").fields.find(field => field.name === "author").fields;
  const field = authorFields.find(item => item.name === "social").fields.find(item => item.name === "linkedin");
  assert.equal(field.widget, "string");
  assert.equal(field.required, false);
});

test("author and article text is safely serialized without changing values or breaking script boundaries", t => {
  const text = 'Virgolette " e & — </ScRiPt><script>alert(1)</script><!-- <script>\u2028\u2029 fine';
  const site = buildFixture(t, ({ settings, posts }) => {
    settings.site.author.name = text;
    settings.site.author.description = text;
    settings.site.author.knowsAbout = [text];
    const file = path.join(posts, "technical-note.md");
    const content = fs.readFileSync(file, "utf8");
    fs.writeFileSync(file, content.replace("title: technical-note", `title: ${JSON.stringify(text)}`));
  });
  for (const file of ["about-me/index.html", "tecnologia/technical-note/index.html"]) {
    const html = site.html(file);
    const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    assert.ok(!raw.includes("<"), "JSON-LD must escape every HTML opening delimiter");
    const schema = structuredData(html);
    const person = schema.mainEntity || schema.author;
    assert.equal(person.name, text);
    assert.equal(person.description, text);
    assert.deepEqual(person.knowsAbout, [text]);
    if (schema.headline) assert.equal(schema.headline, text);
    assert.ok(!html.includes("<script>alert(1)</script>"));
  }
});

test("an optional uploaded portrait is shown and identifies the same image in Person JSON-LD", t => {
  const site = buildFixture(t, ({ settings, workspace }) => {
    settings.site.author.image = "/img/profile-test.svg?version=1";
    fs.writeFileSync(path.join(workspace, "src/assets/images/profile-test.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="400"><rect width="320" height="400" fill="#a9c4df"/></svg>');
  });
  const html = site.html("about-me/index.html");
  const person = structuredData(html).mainEntity;
  assert.equal(person.image, new URL(site.settings.site.author.image, site.settings.site.url).href);
  const photo = html.match(/<img\b[^>]*data-author-photo[^>]*>/);
  assert.ok(photo, "the profile must show its configured portrait");
  assert.ok(html.indexOf("data-author-photo") < html.indexOf('class="profile-intro"'),
    "the portrait must precede the profile text in the reading order for narrow layouts");
  const src = photo[0].match(/src="([^"]+)"/)[1];
  assert.equal(new URL(src, site.settings.site.url).href, person.image);
  assert.ok(photo[0].includes(`alt="Foto di ${person.name}"`));
  for (const file of ["tecnologia/technical-note/index.html", "narrativa/short-story/index.html"]) {
    const author = structuredData(site.html(file)).author;
    assert.equal(author["@id"], person["@id"]);
    assert.equal(author.image, person.image);
  }
  const yaml = require("js-yaml");
  const config = yaml.load(site.html("admin/config.yml"));
  const field = config.collections.find(collection => collection.name === "settings").files[0].fields
    .find(field => field.name === "site").fields.find(field => field.name === "author").fields
    .find(field => field.name === "image");
  assert.equal(field.widget, "image");
  assert.equal(field.required, false);
  assert.equal(field.media_folder, "/apps/blog/src/assets/images");
  assert.equal(field.public_folder, "/img");
  assert.equal(field.media_library.allow_multiple, false);
  assert.equal(field.choose_url, false);
});

test("legacy author settings without optional details emit no invented properties or portrait space", t => {
  const site = buildFixture(t, ({ settings }) => {
    const { name, email, social } = settings.site.author;
    settings.site.author = { name, email, social };
  });
  const html = site.html("about-me/index.html");
  const person = structuredData(html).mainEntity;
  for (const field of ["alternateName", "description", "jobTitle", "knowsAbout", "image"]) {
    assert.ok(!Object.hasOwn(person, field), `missing ${field} must be omitted`);
  }
  assert.doesNotMatch(html, /data-author-photo|class="profile-photo"|profile-header-with-photo/);
  assert.ok(!html.includes("undefined") && !html.includes("placeholder"));
});

test("canonical page and image URLs stay absolute and consistent when the site URL has a trailing slash", t => {
  const site = buildFixture(t, ({ settings, workspace, posts }) => {
    settings.site.url += "/";
    fs.writeFileSync(path.join(workspace, "src/assets/images/canonical-cover.svg"),
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320"><rect width="320" height="320" fill="#d1ad7a"/></svg>');
    const file = path.join(posts, "technical-note.md");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("published: true", "cover: /img/canonical-cover.svg\npublished: true"));
  });
  const html = site.html("tecnologia/technical-note/index.html");
  const schema = structuredData(html);
  assert.equal(schema.url, html.match(/<link rel="canonical" href="([^"]+)"/)[1]);
  assert.equal(schema.image, new URL("/img/canonical-cover.svg", site.settings.site.url).href);
  assert.equal(schema.author["@id"], new URL("/about-me/#person", site.settings.site.url).href);
});
