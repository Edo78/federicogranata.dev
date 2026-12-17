'use strict';

const fs = require('node:fs');
const path = require('node:path');
const createSchema = require('./helpers/schema');

module.exports = function corePlugin(eleventyConfig, { settings } = {}) {
  const { resolveSchema } = createSchema(settings);
  eleventyConfig.addFilter('resolveSchema', (format, category) =>
    resolveSchema(format || '', category || ''));

  // Virtual template paths are relative to Eleventy's input directory.
  const templates = {
    layouts: ['base', 'post', 'page'],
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
