'use strict';

const fs = require('node:fs');
const path = require('node:path');
const corePlugin = require('@federicogranata/core');

const isLocalPath = value => typeof value === 'string'
  && /^\/(?!\/)/.test(value) && !/[\\\s\u0000-\u001f\u007f]/.test(value);

module.exports = function (eleventyConfig) {
  const settingsPath = path.join(__dirname, 'src/_data/settings.json');
  const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));

  if (settings.navigation.some(item => !isLocalPath(item.url))) {
    throw new Error('Personal navigation URLs must be local absolute paths');
  }

  eleventyConfig.addWatchTarget(settingsPath, { resetConfig: true });
  eleventyConfig.addPlugin(corePlugin, { settings });
  eleventyConfig.addCollection('pages', api => api.getFilteredByTag('page'));
  eleventyConfig.addFilter('navigationItems', (_, collections) => [
    ...settings.navigation,
    ...(collections.pages || []).filter(entry => entry.data.showInNavigation && isLocalPath(entry.url))
      .map(entry => ({ label: entry.data.title, url: entry.url })),
  ]);
  eleventyConfig.addFilter('isNavActive', (page, url) => page === url);
  eleventyConfig.addFilter('safeUrl', value => isLocalPath(value) ? value : '');
  eleventyConfig.addFilter('localImagePath', value => value);
  eleventyConfig.addFilter('personalProfile', profile => ({
    ...profile,
    image: typeof profile.image === 'string' && /^\/img\/[\w%.-]+\.(?:avif|gif|jpe?g|png|webp)$/i.test(profile.image)
      ? profile.image : null,
  }));
  eleventyConfig.addFilter('canonicalUrl', value => new URL(value, settings.site.url).href);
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
  eleventyConfig.addGlobalData('siteShell', { homeScript: '/js/identity.js' });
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

  return {
    dir: { input: 'src', includes: '_includes', data: '_data', output: '_site' },
    templateFormats: ['njk', 'md', 'html'],
    markdownTemplateEngine: 'njk',
    htmlTemplateEngine: 'njk',
  };
};
