'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const app = path.join(__dirname, '..');
const output = path.join(app, '_site');
const read = (dir, file = 'index.html') => fs.readFileSync(path.join(dir, file), 'utf8');
const hrefs = html => [...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(match => match[1]);

test('the apex homepage renders the migrated profile and its own SEO metadata', () => {
  const html = read(output);
  assert.match(html, /<html lang="it">/);
  assert.equal(html.match(/<title\b/g)?.length, 1);
  assert.deepEqual(html.match(/<link\b[^>]*\brel="canonical"[^>]*>/g), ['<link rel="canonical" href="https://federicogranata.dev/">']);
  assert.match(html, /<meta name="description" content="Profilo e progetti di Federico Granata\.">/);
  assert.match(html, /<meta property="og:locale" content="it_IT">/);
  assert.equal(html.match(/<main\b/g)?.length, 1);
  assert.equal(html.match(/<h1\b/g)?.length, 1);
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1];
  assert.ok(main);
  const heading = main.match(/<h1\b[^>]*>([^<]+)<\/h1>/)?.[1];
  assert.ok(heading?.trim(), 'homepage must have a nonempty heading');
  assert.equal(html.match(/<title>([^<]+)<\/title>/)?.[1], `${heading} | Federico Granata`);
  const portrait = main.match(/<img\b[^>]*\bdata-author-photo\b[^>]*>/)?.[0];
  if (portrait) {
    const src = portrait.match(/\bsrc="(\/img\/[^"/]+)"/)?.[1];
    assert.ok(src, 'profile portrait must be local');
    assert.ok(fs.statSync(path.join(output, decodeURIComponent(src.slice(1)))).size > 0);
    assert.match(portrait, /\balt="[^"]+"/);
  }
});

test('homepage uses the shared site shell and profile styles', () => {
  const html = read(output);
  assert.match(html, /<link rel="stylesheet" href="\/css\/style\.css">/);
  assert.match(html, /<main id="main-content"[^>]*>\s*<article class="page-shell">/);
  assert.match(html, /<header class="article-header(?: profile-header-with-photo)?" data-author-profile>/);
  const css = read(output, 'css/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [token, value] of Object.entries({ bg: '#0d0c10', text: '#e3ddd3', 'accent-strong': '#a9c4df' })) {
    assert.ok(css.includes(`--color-${token}:${value}`));
    assert.ok(css.includes(`var(--color-${token})`));
  }
  assert.match(css, /\.profile-header-with-photo\{/);
  assert.match(css, /\.prose\{/);
  assert.match(css, /radial-gradient\(/);
});

test('public styles need no inline or remote CSS and all font faces are self-hosted', () => {
  const html = read(output);
  assert.doesNotMatch(html, /<style\b|<[a-z][^>]*\sstyle\s*=/i);
  const stylesheets = [...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*>/gi)];
  assert.deepEqual(stylesheets.map(([tag]) => tag.match(/\bhref="([^"]+)"/)?.[1]), ['/css/style.css']);

  const css = read(output, 'css/style.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(css, /@import\b/i);
  const manifest = require(path.join(path.dirname(require.resolve('@federicogranata/core')), 'fonts-manifest.json'));
  const faces = [...css.matchAll(/@font-face\s*\{([^}]*)\}/gi)];
  assert.equal(faces.length, Object.keys(manifest.sha256).length);
  const seen = new Set();
  for (const [, face] of faces) {
    const sources = [...face.matchAll(/url\(\s*["']?([^\s"')]+)["']?\s*\)/gi)];
    assert.equal(sources.length, 1);
    const [, url] = sources[0];
    assert.match(url, /^\/fonts\/[\w-]+\.woff2$/);
    const filename = path.basename(url);
    seen.add(filename);
    const data = fs.readFileSync(path.join(output, url.slice(1)));
    assert.equal(createHash('sha256').update(data).digest('hex'), manifest.sha256[filename], filename);
  }
  assert.deepEqual([...seen].sort(), Object.keys(manifest.sha256).sort());
  for (const family of ['ibm-plex-sans', 'ibm-plex-mono', 'newsreader']) {
    const license = read(output, `fonts/${family}.LICENSE.txt`);
    assert.match(license, /Copyright/);
    assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/);
  }
});

test('primary navigation links to the current homepage without advertising blog feeds', () => {
  const html = read(output);
  const nav = [...html.matchAll(/<nav\b[^>]*>([\s\S]*?)<\/nav>/g)];
  assert.equal(nav.length, 1);
  assert.ok(hrefs(nav[0][1]).includes('/'));
  assert.match(nav[0][1], /<a href="\/"[^>]* aria-current="page">[^<]+<\/a>/);
  assert.doesNotMatch(html, /<link\b[^>]*\btype="application\/(?:atom|rss)\+xml"/);
  for (const route of ['index', 'about-me', 'categories', 'tecnologia', 'narrativa', 'opinioni', 'feed.xml']) {
    assert.ok(!fs.existsSync(path.join(output, route)), `unexpected personal output: ${route}`);
  }
});

function makeFixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'personal-eleventy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(path.join(app, 'eleventy.config.js'), path.join(dir, 'eleventy.config.js'));
  fs.cpSync(path.join(app, 'src/content/pages'), path.join(dir, 'src/content/pages'), { recursive: true });
  fs.cpSync(path.join(app, 'src/_data'), path.join(dir, 'src/_data'), { recursive: true });
  fs.symlinkSync(path.join(app, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  return dir;
}

function buildFixture(dir, context) {
  execFileSync(path.join(app, 'node_modules/.bin/eleventy'), [`--output=${context}`], {
    cwd: dir,
    env: { ...process.env, CONTEXT: context, ELEVENTY_ENV: 'production' },
  });
  return path.join(dir, context);
}

test('directory defaults emit a new slug and include it with the root override in pages', t => {
  const dir = makeFixture(t);
  fs.writeFileSync(path.join(dir, 'src/content/pages/progetti.md'), '---\ntitle: Progetti\n---\n\nUna pagina di prova.\n');
  fs.writeFileSync(path.join(dir, 'src/collections-check.njk'),
    '{% for entry in collections.pages %}{{ entry.url }}\n{% endfor %}');
  fs.writeFileSync(path.join(dir, 'src/not-a-page.md'), '---\ntags: [post]\npermalink: false\n---\n\nNot a page.\n');

  const built = buildFixture(dir, 'production');
  const sibling = read(built, 'progetti/index.html');
  assert.match(sibling, /<h1\b[^>]*>Progetti<\/h1>/);
  assert.match(sibling, /<p>Una pagina di prova\.<\/p>/);
  assert.doesNotMatch(sibling, /aria-current="page"/);
  assert.match(read(built), /<header\b[^>]*\bdata-author-profile\b/);
  assert.ok(!fs.existsSync(path.join(built, 'index/index.html')));
  assert.deepEqual(read(built, 'collections-check/index.html').trim().split(/\s+/).sort(), ['/', '/progetti/']);
  assert.ok(!fs.existsSync(path.join(output, 'collections-check')));
});

test('only production allows indexing, using separate temporary output directories', t => {
  const dir = makeFixture(t);
  const production = read(buildFixture(dir, 'production'));
  const preview = read(buildFixture(dir, 'deploy-preview'));
  assert.deepEqual(production.match(/<meta\b[^>]*\bname="robots"[^>]*>/g) ?? [], []);
  assert.deepEqual(preview.match(/<meta\b[^>]*\bname="robots"[^>]*>/g), ['<meta name="robots" content="noindex, follow">']);
  assert.match(preview, /rel="canonical" href="https:\/\/federicogranata\.dev\/"/);
});

test("every generated img element carries an alt attribute", () => {
  const output = path.join(__dirname, "..", "_site");
  function walk(directory) {
    const entries = fs.readdirSync(directory, { withFileTypes: true });
    return entries.flatMap(entry => {
      const full = path.join(directory, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  }
  const violations = [];
  for (const file of walk(output)) {
    if (!file.endsWith(".html")) continue;
    const html = fs.readFileSync(file, "utf8");
    const pattern = /<img\b([^>]*)>/gi;
    let match;
    while ((match = pattern.exec(html)) !== null) {
      if (!/\balt\s*=/i.test(match[1])) {
        violations.push(`${path.relative(output, file)}: ${match[0].slice(0, 100)}`);
      }
    }
  }
  assert.deepEqual(violations, [], "all img elements must carry an alt attribute");
});
