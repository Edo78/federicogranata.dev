'use strict';

const { describe, test, before } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// ---------------------------------------------------------------------------
// Paths
// ---------------------------------------------------------------------------
const SITE_DIR = path.join(__dirname, '..', '_site');
const SETTINGS_PATH = path.join(__dirname, '..', 'src', '_data', 'settings.json');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Read a built HTML file (relative to _site). */
function readPage(relPath) {
  return fs.readFileSync(path.join(SITE_DIR, relPath), 'utf8');
}

/** Extract the first JSON-LD <script> from an HTML string, or null. */
function extractJsonLd(html) {
  const m = html.match(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

/** @type {Set<string>} JSON-LD @types that identify article pages */
const ARTICLE_LD_TYPES = new Set(['BlogPosting', 'CreativeWork', 'Article']);

/** @type {Set<string>} JSON-LD @types that identify non-article pages */
const PAGE_TYPES = new Set(['WebSite', 'WebPage']);

/**
 * Walk _site for an HTML file whose content satisfies `predicate`.
 * When `skipIndex` is true, skip the root-level index.html.
 */
function findPage(predicate, skipIndex = false) {
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const found = walk(full);
        if (found) return found;
      } else if (entry.name.endsWith('.html')) {
        const rel = path.relative(SITE_DIR, full);
        if (skipIndex && rel === 'index.html') continue;
        const content = fs.readFileSync(full, 'utf8');
        if (predicate(content)) return rel;
      }
    }
    return null;
  }
  return walk(SITE_DIR);
}

/** Read the site name from settings.json. */
function getSiteName() {
  const s = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));
  const name =
    s.name ||
    s.title ||
    s.siteName ||
    s.siteTitle ||
    (s.site && (s.site.title || s.site.name)) ||
    '';
  if (!name) {
    throw new Error(
      `getSiteName: no recognized field in settings.json. Keys: [${Object.keys(s).join(', ')}]`
    );
  }
  return name;
}

// ---------------------------------------------------------------------------
// Home page
// ---------------------------------------------------------------------------
describe('Home page (index.html)', () => {
  let html;
  let siteName;

  before(() => {
    html = readPage('index.html');
    siteName = getSiteName();
  });

  test('file exists and is non-empty', () => {
    assert.ok(html.length > 0, 'index.html must not be empty');
  });

  test('contains <title> with site name', () => {
    assert.ok(html.includes('<title>'), 'index.html must contain a <title> element');
    assert.ok(
      html.toLowerCase().includes(siteName.toLowerCase()),
      `Page must contain site name "${siteName}"`
    );
  });

  test('JSON-LD — if present, @type must be WebSite or WebPage', () => {
    const ld = extractJsonLd(html);
    if (ld) {
      assert.ok(
        PAGE_TYPES.has(ld['@type']),
        `index.html JSON-LD @type must be WebSite or WebPage, got "${ld['@type']}"`
      );
    }
    // No JSON-LD on the home page is also acceptable
  });

  test('contains a <main> landmark', () => {
    assert.ok(
      html.includes('<main') || html.includes('<main>'),
      'index.html must contain a <main> element'
    );
  });
});

// ---------------------------------------------------------------------------
// Article page
// ---------------------------------------------------------------------------
describe('Article page', () => {
  let html;
  let relPath;

  before(() => {
    relPath = findPage((c) => {
      const ld = extractJsonLd(c);
      return ld != null && ARTICLE_LD_TYPES.has(ld['@type']);
    });
    if (!relPath) throw new Error('No article page found in _site (no BlogPosting/CreativeWork JSON-LD)');
    html = readPage(relPath);
  });

  test('found an article page', () => {
    assert.ok(relPath, 'Must find at least one article page');
  });

  test('JSON-LD @type is BlogPosting or CreativeWork', () => {
    const ld = extractJsonLd(html);
    assert.ok(ld, `${relPath}: must have a JSON-LD <script>`);
    assert.ok(
      ARTICLE_LD_TYPES.has(ld['@type']),
      `${relPath}: @type must be BlogPosting/CreativeWork/Article, got "${ld['@type']}"`
    );
  });

  test('JSON-LD has datePublished', () => {
    const ld = extractJsonLd(html);
    assert.ok(ld && ld.datePublished, `${relPath}: JSON-LD must have datePublished`);
  });

  test('JSON-LD has author', () => {
    const ld = extractJsonLd(html);
    assert.ok(ld && ld.author, `${relPath}: JSON-LD must have author`);
  });

  test('contains <article> element', () => {
    assert.ok(
      html.includes('<article') || html.includes('<article>'),
      `${relPath}: must contain an <article> element`
    );
  });
});

// ---------------------------------------------------------------------------
// Archive / listing page
// ---------------------------------------------------------------------------
describe('Archive / listing page', () => {
  let html;
  let relPath;

  before(() => {
    relPath = findPage((c) => {
      const ld = extractJsonLd(c);
      if (!ld) return true;
      return !ARTICLE_LD_TYPES.has(ld['@type']);
    }, true /* skip root index.html */);
    if (!relPath) throw new Error('No archive/listing page found in _site');
    html = readPage(relPath);
  });

  test('found an archive/listing page', () => {
    assert.ok(relPath, 'Must find at least one archive or listing page');
  });

  test('contains non-trivial HTML content', () => {
    assert.ok(html.length > 200, `${relPath}: page must have meaningful content`);
  });

  test('contains a <main> landmark', () => {
    assert.ok(
      html.includes('<main') || html.includes('<main>'),
      `${relPath}: must contain a <main> element`
    );
  });

  test('JSON-LD — if present, @type must not be an article type', () => {
    const ld = extractJsonLd(html);
    if (ld) {
      assert.ok(
        !ARTICLE_LD_TYPES.has(ld['@type']),
        `${relPath}: archive page JSON-LD @type must not be an article type, got "${ld['@type']}"`
      );
    }
  });
});
