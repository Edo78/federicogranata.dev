'use strict';

const fs = require('node:fs');
const path = require('node:path');
const createSchema = require('./helpers/schema');

module.exports = function corePlugin(eleventyConfig, { settings } = {}) {
  const { resolveSchema } = createSchema(settings);
  eleventyConfig.addFilter('resolveSchema', (format, category) =>
    resolveSchema(format || '', category || ''));

  // Virtual template paths are relative to Eleventy's input directory.
  for (const name of ['base', 'post', 'page']) {
    const template = `layouts/${name}.njk`;
    const sourcePath = path.join(__dirname, template);
    eleventyConfig.addTemplate(`_includes/${template}`, fs.readFileSync(sourcePath, 'utf8'));
    eleventyConfig.addWatchTarget(sourcePath, { resetConfig: true });
  }
};
