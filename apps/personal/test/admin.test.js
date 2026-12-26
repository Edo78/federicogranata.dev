'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const yaml = require('js-yaml');

const app = path.resolve(__dirname, '..');
const repo = path.resolve(app, '../..');
const read = file => fs.readFileSync(file, 'utf8');
const built = file => read(path.join(app, '_site', file));
const config = () => yaml.load(built('admin/config.yml'));

test('Decap keeps the homepage fixed and enables independent personal pages', () => {
  const cms = config();
  assert.deepEqual(cms.backend, {
    name: 'github', repo: 'Edo78/federicogranata.dev', branch: 'main', auth_scope: 'public_repo',
    base_url: 'https://api.netlify.com', auth_endpoint: 'auth', site_domain: 'federicogranata-dev.netlify.app',
  });
  const [homepage, pages] = cms.collections;
  assert.equal(homepage.create, false);
  assert.equal(homepage.delete, false);
  assert.deepEqual(homepage.files.map(({ file }) => fs.realpathSync(path.resolve(repo, file))), [
    path.join(app, 'src/content/pages/index.md'),
  ]);
  assert.deepEqual(homepage.files[0].fields.map(({ name }) => name), ['title', 'body', 'permalink', 'profile']);
  assert.equal(pages.folder, 'apps/personal/src/content/pages/pagine');
  assert.equal(pages.create, true);
  assert.ok(pages.fields.every(field => field.name !== 'permalink'));
});

test('admin is copied verbatim, not indexed, and loads pinned Decap and the local validator', () => {
  for (const file of ['admin/index.html', 'admin/config.yml']) {
    assert.equal(built(file), read(path.join(app, 'src', file)));
  }
  const html = built('admin/index.html');
  assert.match(html, /<html lang="it">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.deepEqual([...html.matchAll(/<script\b[^>]*>/g)].map(([tag]) => tag), [
    '<script src="https://unpkg.com/decap-cms@3.18.0/dist/decap-cms.js" integrity="sha384-Vu0vdYOBhK+2KywHCtNZ9sCqpzkwx358AT6pCSg8om/clLoDzpWYF41jrtEk/WMM" crossorigin="anonymous">',
    '<script src="/js/markdown-it.min.js">',
    '<script src="/js/markdown-image-alt.js">',
    '<script src="/js/admin.js">',
  ]);
  assert.doesNotMatch(built('index.html'), /identity\.js|netlify-identity/);
  assert.equal(built('js/admin.js'), read(path.join(app, 'src/public/js/admin.js')));
});

test('Decap rejects blank image alt text in pages and in the nested biography', async () => {
  let preSave;
  const context = vm.createContext({
    CMS: { registerEventListener(event) { if (event.name === 'preSave') preSave = event.handler; } },
  });
  for (const script of ['markdown-it.min.js', 'markdown-image-alt.js', 'admin.js']) {
    vm.runInContext(built(`js/${script}`), context);
  }
  const makeDraft = fields => {
    const data = { get: key => fields[key], getIn: keys => keys.reduce((value, key) => value?.[key], fields) };
    return { data, entry: { get: () => data } };
  };
  await assert.rejects(preSave(makeDraft({ body: '![](/img/test.png)' })), /testo alternativo/);
  await assert.rejects(preSave(makeDraft({ profile: { description: '![   ](/img/test.png)' } })), /testo alternativo/);
  const valid = makeDraft({ profile: { description: '![Un ritratto](/img/test.png)' } });
  assert.equal(await preSave(valid), valid.data);
  const example = makeDraft({ body: '`![](/img/example.png)`' });
  assert.equal(await preSave(example), example.data);
});

test('CMS-shaped profile, homepage and page changes render independently', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'personal-cms-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { file, fields } = config().collections[0].files[0];
  const entry = path.resolve(repo, file);
  const rel = path.relative(app, entry);
  const original = read(entry);
  const originalFields = yaml.load(original.match(/^---\n([\s\S]*?)\n---\n/)[1]);
  const profile = structuredClone(originalFields.profile);
  profile.description = 'Una nuova biografia con **testo aggiornato**.';
  profile.jobTitle = 'Ruolo aggiornato da CMS';
  profile.knowsAbout = ['Competenza aggiornata da CMS'];
  profile.social.github = 'https://example.org/nuovo-profilo';
  profile.sameAs = ['javascript:void(0)', profile.social.github];
  const content = { ...originalFields, profile, title: 'Chi sono — prova', body: 'Una modifica isolata.' };
  const metadata = Object.fromEntries(fields.filter(field => field.name !== 'body').map(field => [
    field.name, content[field.name] ?? field.default,
  ]));
  assert.deepEqual(Object.keys(metadata).sort(), Object.keys(originalFields).sort());

  fs.cpSync(path.join(app, 'src'), path.join(dir, 'src'), { recursive: true });
  fs.copyFileSync(path.join(app, 'eleventy.config.js'), path.join(dir, 'eleventy.config.js'));
  fs.symlinkSync(path.join(app, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  fs.writeFileSync(path.join(dir, rel), `---\n${yaml.dump(metadata)}---\n\n${content.body}\n`);
  const pagesFolder = path.relative(app, path.resolve(repo, config().collections[1].folder));
  fs.writeFileSync(path.join(dir, pagesFolder, 'progetti.md'), '---\ntitle: Progetti\nshowInNavigation: true\n---\n\nUna scheda di progetto.\n');
  fs.writeFileSync(path.join(dir, 'src/collections-check.njk'), '{% for entry in collections.pages %}{{ entry.url }}\n{% endfor %}');
  const buildLog = execFileSync(path.join(app, 'node_modules/.bin/eleventy'), [], {
    cwd: dir,
    env: { ...process.env, CONTEXT: 'production', ELEVENTY_ENV: 'production' },
    encoding: 'utf8',
  });
  assert.doesNotMatch(buildLog, /Writing .*admin\/index\.html/);
  const html = read(path.join(dir, '_site/index.html'));
  assert.match(html, /<h1\b[^>]*>Chi sono — prova<\/h1>/);
  assert.match(html, /<p>Una modifica isolata\.<\/p>/);
  assert.match(html, /<p>Una nuova biografia con <strong>testo aggiornato<\/strong>\.<\/p>/);
  assert.match(html, /Ruolo aggiornato da CMS/);
  assert.match(html, /Competenza aggiornata da CMS/);
  assert.equal(html.match(/href="https:\/\/example\.org\/nuovo-profilo"/g)?.length, 1);
  assert.doesNotMatch(html, /href="javascript:/);
  assert.match(html, /href="\/pagine\/progetti\/"[^>]*>Progetti/);
  assert.match(html, /rel="canonical" href="https:\/\/federicogranata\.dev\/"/);
  assert.ok(!fs.existsSync(path.join(dir, '_site/index/index.html')));
  assert.deepEqual(read(path.join(dir, '_site/collections-check/index.html')).trim().split(/\s+/).sort(), ['/', '/pagine/progetti/']);
  const sibling = read(path.join(dir, '_site/pagine/progetti/index.html'));
  assert.match(sibling, /href="\/pagine\/progetti\/"[^>]* aria-current="page">Progetti/);
  assert.match(sibling, /Una scheda di progetto/);
  assert.doesNotMatch(sibling, /Ruolo aggiornato da CMS|Di cosa mi occupo|Profili e contatti/);
  assert.equal(read(entry), original);
});
