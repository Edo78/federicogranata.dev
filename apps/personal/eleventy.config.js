'use strict';

const fs = require('node:fs');
const path = require('node:path');
const corePlugin = require('@federicogranata/core');

module.exports = function (eleventyConfig) {
  const settingsPath = path.join(__dirname, 'src/_data/settings.json');
  const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));

  for (const { url } of settings.navigation) {
    if (typeof url !== 'string' || !/^\/(?!\/)/.test(url) || /[\\\s\u0000-\u001f\u007f]/.test(url)) {
      throw new Error('Personal navigation URLs must be local absolute paths');
    }
  }

  eleventyConfig.addWatchTarget(settingsPath, { resetConfig: true });
  eleventyConfig.addPlugin(corePlugin, { settings });
  eleventyConfig.addCollection('pages', api => api.getFilteredByTag('page'));
  eleventyConfig.addFilter('canonicalUrl', value => new URL(value, settings.site.url).href);
  eleventyConfig.addFilter('portraitPath', value =>
    typeof value === 'string' && /^\/img\/[\w%.-]+\.(?:avif|gif|jpe?g|png|webp)$/i.test(value) ? value : null);
  eleventyConfig.addFilter('profileContacts', profile => {
    const contacts = new Map();
    const add = (value, label) => {
      try {
        const url = new URL(value);
        if (url.protocol === 'https:' && !url.username && !url.password && !contacts.has(url.href)) {
          contacts.set(url.href, { href: url.href, label: label || url.hostname, rel: 'me' });
        }
      } catch { /* An empty or invalid editorial URL is omitted. */ }
    };
    for (const [field, label] of Object.entries({ github: 'GitHub', mastodon: 'Mastodon', linkedin: 'LinkedIn' })) {
      add(profile.social?.[field], label);
    }
    for (const url of profile.sameAs || []) add(url);
    if (typeof profile.email === 'string' && /^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/i.test(profile.email)) {
      const href = `mailto:${profile.email}`;
      contacts.set(href, { href, label: 'Email' });
    }
    return [...contacts.values()];
  });
  eleventyConfig.addGlobalData('env.INDEXING_ALLOWED', process.env.CONTEXT === 'production');
  eleventyConfig.setNunjucksEnvironmentOptions({ autoescape: true });
  if (fs.existsSync(path.join(__dirname, 'src/public'))) {
    eleventyConfig.addPassthroughCopy({ 'src/public': '/' });
  }
  if (fs.existsSync(path.join(__dirname, 'src/admin'))) {
    eleventyConfig.ignores.add('src/admin/index.html');
    eleventyConfig.addPassthroughCopy({ 'src/admin': 'admin' });
  }
  if (fs.existsSync(path.join(__dirname, 'src/assets/images'))) {
    eleventyConfig.addPassthroughCopy({ 'src/assets/images': 'img' });
  }

  eleventyConfig.addTemplate('_includes/layouts/personal.njk', `<!doctype html>
<html lang="{{ settings.site.language }}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="stylesheet" href="/css/style.css">
  {% if page.url == '/' %}<script defer src="/js/identity.js"></script>{% endif %}
  {% include "partials/seo.njk" %}
</head>
<body>
  <header class="site-header page-shell">
    <p>{{ settings.site.title }}</p>
    <nav aria-label="Navigazione principale">
      <ul>
        {% for item in settings.navigation %}
        <li><a href="{{ item.url }}"{% if page.url == item.url %} aria-current="page"{% endif %}>{{ item.label }}</a></li>
        {% endfor %}
        {% for entry in collections.pages %}
        {% if entry.data.showInNavigation and entry.url %}
        <li><a href="{{ entry.url }}"{% if page.url == entry.url %} aria-current="page"{% endif %}>{{ entry.data.title }}</a></li>
        {% endif %}
        {% endfor %}
      </ul>
    </nav>
  </header>
  <main class="page-shell">
    <article>
      <header class="article-header">
        <h1>{{ title }}</h1>
        {% if page.url == '/' %}
        {% set portrait = profile.image | portraitPath %}
        <div class="profile-identity">
          {% if portrait %}<img class="profile-portrait" src="{{ portrait }}" alt="Foto di {{ profile.name }}" width="320" height="320" decoding="async">{% endif %}
          <div>
            <p class="profile-name">{{ profile.name }}{% if profile.alternateName %} <span>({{ profile.alternateName }})</span>{% endif %}</p>
            {% if profile.jobTitle %}<p>{{ profile.jobTitle }}</p>{% endif %}
          </div>
        </div>
        {% endif %}
      </header>
      <div class="prose">
        {% if page.url == '/' %}
        {{ profile.description | markdownify | safe }}
        {% if profile.knowsAbout | length %}
        <h2>Di cosa mi occupo</h2>
        <ul>{% for topic in profile.knowsAbout %}<li>{{ topic }}</li>{% endfor %}</ul>
        {% endif %}
        {% endif %}
        {{ content | safe }}
        {% if page.url == '/' %}
        {% set contacts = profile | profileContacts %}
        {% if contacts | length %}
        <h2>Profili e contatti</h2>
        <ul>{% for contact in contacts %}<li><a href="{{ contact.href }}"{% if contact.rel %} rel="{{ contact.rel }}"{% endif %}>{{ contact.label }}</a></li>{% endfor %}</ul>
        {% endif %}
        {% endif %}
      </div>
    </article>
  </main>
</body>
</html>`);

  return {
    dir: { input: 'src', includes: '_includes', data: '_data', output: '_site' },
    templateFormats: ['njk', 'md', 'html'],
    markdownTemplateEngine: 'njk',
    htmlTemplateEngine: 'njk',
  };
};
