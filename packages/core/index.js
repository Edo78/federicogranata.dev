'use strict';

const fs = require('node:fs');
const path = require('node:path');
const createSchema = require('./helpers/schema');

module.exports = function corePlugin(eleventyConfig, { settings } = {}) {
  const { resolveSchema } = createSchema(settings);
  eleventyConfig.addFilter('resolveSchema', (format, category) =>
    resolveSchema(format || '', category || ''));

  // Virtual template paths are relative to Eleventy's input directory.
  const baseLayout = path.join(__dirname, 'layouts/base.njk');
  eleventyConfig.addTemplate('_includes/layouts/base.njk', fs.readFileSync(baseLayout, 'utf8'));
  eleventyConfig.addWatchTarget(baseLayout, { resetConfig: true });
};
