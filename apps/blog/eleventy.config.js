'use strict';

const fs = require('node:fs');
const path = require('node:path');
const corePlugin = require('@federicogranata/core');
const configureBlog = require('./eleventy-blog');

module.exports = function (eleventyConfig) {
  // Read a fresh snapshot on each configuration reset, including CMS saves.
  const settingsPath = path.join(__dirname, 'src/_data/settings.json');
  const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  eleventyConfig.addPlugin(corePlugin, { settings });
  configureBlog(eleventyConfig, settings);
  eleventyConfig.addGlobalData('siteShell', {
    icons: true, feed: true, social: true, profileUrl: '/about-me/', privacyUrl: '/privacy/', scripts: ['/js/site.js'],
  });

  eleventyConfig.addPassthroughCopy({ 'src/public': '/' });
  eleventyConfig.addPassthroughCopy({ 'src/assets/files': '/files' });
  // Keep the original media available at the URLs used by Decap's previews.
  eleventyConfig.addPassthroughCopy({ 'src/assets/images': '/img' });

  eleventyConfig.addWatchTarget('tailwind.css');
  eleventyConfig.addWatchTarget(settingsPath, { resetConfig: true });

  return {
    dir: {
      input: 'src',
      includes: '_includes', // namespace for core's virtual templates
      data: '_data',
      output: '_site',
    },
    templateFormats: ['njk', 'md', 'html'],
    markdownTemplateEngine: 'njk',
    htmlTemplateEngine: 'njk',
  };
};
