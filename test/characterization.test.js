'use strict';

const { describe, test, before } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { site } = require('../src/_data/settings.json');

// Fixed public URLs and expectations captured from a production build of 240ff4a.
// The home and category pages do not emit JSON-LD or a cover image.
const fixtures = [
  { route: '/' },
  { route: '/tecnologia/', title: 'Tecnologia' },
  { route: '/narrativa/', title: 'Narrativa' },
  { route: '/opinioni/', title: 'Opinioni' },
  {
    route: '/tecnologia/appunti-elettronici/', title: 'Da KOReader a Obsidian',
    cover: '/img/appunti-elettronici.jpg', published: '2022-02-04T16:46:38.000Z',
  },
  {
    route: '/narrativa/tra-le-stelle/', title: 'Tra le stelle',
    cover: '/img/copertina_tra_le_stelle.png', published: '2026-11-27T15:43:00.000Z',
  },
  {
    route: '/opinioni/lalba-di-una-nuova-era/', title: 'L&#39;alba di una nuova era',
    cover: '/img/lalba-di-una-nuova-era.jpg', published: '2022-02-04T16:48:39.000Z',
  },
];

function attribute(tag, name) {
  return tag.match(new RegExp(`\\s${name}\\s*=\\s*(["'])(.*?)\\1`, 'i'))?.[2];
}

function attributes(html, tag, key, value, result) {
  return [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'gi'))]
    .map(([opening]) => opening)
    .filter(opening => attribute(opening, key) === value)
    .map(opening => attribute(opening, result));
}

for (const { route, title, cover, published } of fixtures) {
  describe(`Rendered ${route}`, () => {
    let html;
    before(() => {
      html = readFileSync(path.join(__dirname, '../_site', route, 'index.html'), 'utf8');
    });

    test('has the exact page title', () => {
      assert.equal(html.match(/<title>([^<]*)<\/title>/i)?.[1], title ? `${title} | ${site.title}` : site.title);
    });

    test('has exactly one canonical link with the expected URL', () => {
      assert.deepEqual(attributes(html, 'link', 'rel', 'canonical', 'href'), [new URL(route, site.url).href]);
    });

    test('emits og:image only for a page with a cover', () => {
      assert.deepEqual(attributes(html, 'meta', 'property', 'og:image', 'content'), cover ? [new URL(cover, site.url).href] : []);
    });

    test('preserves JSON-LD presence and type', () => {
      const scripts = [...html.matchAll(/(<script\b[^>]*>)([\s\S]*?)<\/script>/gi)]
        .filter(([, opening]) => attribute(opening, 'type') === 'application/ld+json');
      assert.equal(scripts.length, published ? 1 : 0);
      if (published) {
        const schema = JSON.parse(scripts[0][2]);
        assert.equal(schema['@type'], 'BlogPosting');
        assert.equal(schema.datePublished, published);
        assert.equal(schema.author.name, site.author.name);
      }
    });

    if (published) {
      test('contains exactly one top-level article heading matching the post title', () => {
        const article = html.match(/<article\b[^>]*class="article-shell"[^>]*>([\s\S]*?)<\/article>/i);
        assert.ok(article, 'missing the post article');
        const headings = [...article[1].matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
        assert.deepEqual(headings.map(([, heading]) => heading.trim()), [title]);
      });
    } else {
      test('has a main landmark', () => assert.match(html, /<main\b/i));
    }
  });
}
