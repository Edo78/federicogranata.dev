'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DateTime } = require('luxon');
const syntaxHighlight = require('@11ty/eleventy-plugin-syntaxhighlight');
const pluginRss = require('@11ty/eleventy-plugin-rss').default;
const createSchema = require('./helpers/schema');
const createImageRenderer = require('./helpers/image');

module.exports = function corePlugin(eleventyConfig, { settings } = {}) {
  eleventyConfig.addPassthroughCopy({ [path.join(__dirname, 'fonts')]: '/fonts' });
  const markdownDist = path.join(path.dirname(require.resolve('markdown-it/package.json')), 'dist');
  eleventyConfig.addPassthroughCopy({ [path.join(markdownDist, 'markdown-it.min.js')]: '/js/markdown-it.min.js' });
  eleventyConfig.addPassthroughCopy({ [path.join(__dirname, 'helpers/markdown-image-alt.js')]: '/js/markdown-image-alt.js' });
  eleventyConfig.addPlugin(syntaxHighlight);
  eleventyConfig.addPlugin(pluginRss);

  const { resolveSchema, VALID_SCHEMAS, buildJsonLdSchema, buildProfilePageSchema } = createSchema(settings);
  eleventyConfig.addFilter('resolveSchema', (format, category) =>
    resolveSchema(format || '', category || ''));

  // Date filters accept JS Dates and ISO strings (e.g. post update dates).
  function toDateTime(value) {
    const dateTime = typeof value === 'string'
      ? DateTime.fromISO(value, { setZone: true })
      : DateTime.fromJSDate(value);
    return dateTime.setZone(settings.site.timezone);
  }
  eleventyConfig.addFilter('readableDate', value => toDateTime(value).setLocale('it').toFormat('dd LLLL yyyy'));
  eleventyConfig.addFilter('isoDate', value => toDateTime(value).toISO());
  eleventyConfig.addFilter('limit', (arr, count) => arr.slice(0, count));
  eleventyConfig.addFilter('excludePost', (arr, post) => arr.filter(p => p.inputPath !== post.inputPath));
  eleventyConfig.addFilter('basename', (str) => {
    if (!str) return '';
    return String(str).replace(/\\/g, '/').split('/').filter(Boolean).pop() || str;
  });
  eleventyConfig.addFilter('getCategoryData', slug => settings.categories.find(c => c.slug === slug) || null);
  eleventyConfig.addFilter('taxonomyJson', (categories) => {
    const taxonomy = {};
    (categories || []).forEach(cat => {
      taxonomy[cat.slug] = (cat.tags || []).map(t => t.name);
    });
    return JSON.stringify(taxonomy);
  });

  let markdown;
  eleventyConfig.amendLibrary('md', (mdLib) => {
    markdown = mdLib;
    mdLib.set({ html: false, linkify: false });
    mdLib.renderer.rules.image = function (tokens, idx) {
      const src = escapeAttribute(tokens[idx].attrGet('src') || '');
      const alt = escapeAttribute(mdLib.utils.unescapeAll(tokens[idx].content || ''));
      return `<img src="${src}" alt="${alt}" loading="lazy" decoding="async">`;
    };
  });
  eleventyConfig.addFilter('markdownify', value => value && markdown ? markdown.render(String(value)) : value || '');

  eleventyConfig.addShortcode('image', createImageRenderer(settings));

  // Emit the script as a shortcode so Nunjucks does not HTML-escape the JSON.
  eleventyConfig.addShortcode('jsonld', function () {
    const ctx = this.ctx;
    const { url: siteUrl, author } = settings.site;
    const resolved = resolveSchema(ctx.format || '', ctx.category || '');
    const schemaType = ctx.tags?.includes('post') ? 'BlogPosting'
      : VALID_SCHEMAS.has(resolved) ? resolved : 'BlogPosting';

    const schema = {
      '@context': 'https://schema.org',
      ...(ctx.page?.url === '/about-me/'
        ? buildProfilePageSchema({ siteUrl, author, ctx })
        : buildJsonLdSchema({ schemaType, siteUrl, authorName: author.name, author, ctx, siteSettings: settings })),
    };
    const json = JSON.stringify(schema, null, 2)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    return `<script type="application/ld+json">\n${json}\n</script>`;
  });

  // Virtual template paths are relative to Eleventy's input directory.
  const templates = {
    layouts: ['base', 'post', 'page', 'personal'],
    partials: ['author-profile', 'author-sig', 'empty-state', 'hero', 'jsonld',
      'mastodon-comments', 'pagination', 'pinned', 'seo', 'topics'],
  };
  const virtualSources = new Map();
  for (const [directory, names] of Object.entries(templates)) {
    for (const name of names) {
      const template = `${directory}/${name}.njk`;
      const sourcePath = path.join(__dirname, template);
      const src = fs.readFileSync(sourcePath, 'utf8');
      const virtualPath = `_includes/${template}`;
      eleventyConfig.addTemplate(virtualPath, src);
      virtualSources.set(template, { src, path: virtualPath });
      eleventyConfig.addWatchTarget(sourcePath, { resetConfig: true });
    }
  }

  // Eleventy resolves virtual layouts itself, but Nunjucks includes go through
  // its loaders. Give the same registered sources to Nunjucks as a fallback.
  eleventyConfig.amendLibrary('njk', (environment) => {
    environment.loaders.push({
      cache: Object.create(null),
      pathsToNames: Object.create(null), // Eleventy checks this on watch updates.
      getSource: name => virtualSources.get(name),
    });
  });
};

function escapeAttribute(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
