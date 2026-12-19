'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const yaml = require('js-yaml');

const app = path.resolve(__dirname, '..');
const repo = path.resolve(app, '../..');
const read = file => fs.readFileSync(file, 'utf8');
const built = file => read(path.join(app, '_site', file));
const config = () => yaml.load(built('admin/config.yml'));

test('built Decap configuration exposes only the Chi sono file on main', () => {
  const cms = config();
  assert.deepEqual(cms, {
    backend: { name: 'git-gateway', branch: 'main' },
    media_folder: 'apps/personal/src/assets/images',
    public_folder: '/img',
    collections: [{ name: 'pages', label: 'Pagine', create: false, delete: false, files: [{
      name: 'chi-sono', label: 'Chi sono', file: 'apps/personal/src/content/pages/index.md',
      fields: [
        { name: 'title', label: 'Titolo', widget: 'string' },
        { name: 'body', label: 'Contenuto', widget: 'markdown' },
        { name: 'permalink', widget: 'hidden', default: '/' },
      ],
    }] }],
  });
  assert.equal(fs.realpathSync(path.resolve(repo, cms.collections[0].files[0].file)), path.join(app, 'src/content/pages/index.md'));
});

test('admin is copied verbatim, not indexed, and only loads pinned scripts in order', () => {
  for (const file of ['admin/index.html', 'admin/config.yml', 'js/identity.js']) {
    const source = file.startsWith('admin/') ? `src/${file}` : `src/public/${file}`;
    assert.equal(built(file), read(path.join(app, source)));
  }
  const html = built('admin/index.html');
  assert.match(html, /<html lang="it">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.deepEqual([...html.matchAll(/<script\b[^>]*>/g)].map(([tag]) => tag), [
    '<script src="https://cdn.jsdelivr.net/npm/netlify-identity-widget@1.9.2/build/netlify-identity-widget.js" integrity="sha384-dy2tW8xkhLIj8lZR42MCwZhhDb2cCewZiw0uA65CMpdHiJzL+iubx7HzHcCXU2rW" crossorigin="anonymous">',
    '<script src="https://unpkg.com/decap-cms@3.18.0/dist/decap-cms.js" integrity="sha384-Vu0vdYOBhK+2KywHCtNZ9sCqpzkwx358AT6pCSg8om/clLoDzpWYF41jrtEk/WMM" crossorigin="anonymous">',
  ]);
  assert.deepEqual(built('index.html').match(/<script\b[^>]*>/g), ['<script defer src="/js/identity.js">']);
});

test('only homepage Identity callbacks move to the same-origin admin route', () => {
  const script = built('js/identity.js');
  const from = (pathname, hash) => {
    const destinations = [];
    vm.runInNewContext(script, { window: { location: {
      pathname, hash, replace: url => destinations.push(url),
    } } });
    return destinations;
  };
  for (const hash of ['#invite_token=fixture', '#/confirmation_token=fixture', '#recovery_token=fixture',
    '#email_change_token=fixture', '#access_token=fixture&token_type=bearer']) {
    assert.deepEqual(from('/', hash), [`/admin/${hash}`]);
    assert.deepEqual(from('/admin/', hash), []);
  }
  for (const hash of ['', '#progetto-in-evidenza', '#invite_token=', '#//example.test']) {
    assert.deepEqual(from('/', hash), []);
  }
});

test('an isolated CMS-shaped save preserves the canonical root and pages collection', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'personal-cms-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { file, fields } = config().collections[0].files[0];
  const entry = path.resolve(repo, file);
  const rel = path.relative(app, entry);
  const original = read(entry);
  const originalFields = yaml.load(original.match(/^---\n([\s\S]*?)\n---\n/)[1]);
  const content = { ...originalFields, title: 'Chi sono — prova', body: 'Una modifica isolata.' };
  const metadata = Object.fromEntries(fields.filter(field => field.name !== 'body').map(field => [
    field.name, content[field.name] ?? field.default,
  ]));
  assert.deepEqual(Object.keys(metadata).sort(), Object.keys(originalFields).sort());

  fs.cpSync(path.join(app, 'src'), path.join(dir, 'src'), { recursive: true });
  fs.copyFileSync(path.join(app, 'eleventy.config.js'), path.join(dir, 'eleventy.config.js'));
  fs.symlinkSync(path.join(app, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  fs.writeFileSync(path.join(dir, rel), `---\n${yaml.dump(metadata)}---\n\n${content.body}\n`);
  fs.writeFileSync(path.join(dir, 'src/collections-check.njk'), '{% for entry in collections.pages %}{{ entry.url }}\n{% endfor %}');
  const buildLog = execFileSync(path.join(app, 'node_modules/.bin/eleventy'), [], {
    cwd: dir,
    env: { ...process.env, CONTEXT: 'production', ELEVENTY_ENV: 'production' },
    encoding: 'utf8',
  });
  assert.doesNotMatch(buildLog, /Writing .*admin\/index\.html/);
  const html = read(path.join(dir, '_site/index.html'));
  assert.match(html, /<h1>Chi sono — prova<\/h1>/);
  assert.match(html, /<p>Una modifica isolata\.<\/p>/);
  assert.match(html, /rel="canonical" href="https:\/\/federicogranata\.dev\/"/);
  assert.ok(!fs.existsSync(path.join(dir, '_site/index/index.html')));
  assert.equal(read(path.join(dir, '_site/collections-check/index.html')).trim(), '/');
  assert.equal(read(entry), original);
});
