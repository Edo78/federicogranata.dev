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
    <p>{{ settings.site.author.name }}</p>
    <nav aria-label="Navigazione principale">
      <ul>
        {% for item in settings.navigation %}
        <li><a href="{{ item.url }}"{% if page.url == item.url %} aria-current="page"{% endif %}>{{ item.label }}</a></li>
        {% endfor %}
      </ul>
    </nav>
  </header>
  <main class="page-shell">
    <article>
      <header class="article-header"><h1>{{ title }}</h1></header>
      <div class="prose">
        {% if page.url == '/' %}
        {{ settings.site.author.description | markdownify | safe }}
        {% endif %}
        {{ content | safe }}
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
