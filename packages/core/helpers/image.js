'use strict';

const path = require('node:path');
const eleventyImage = require('@11ty/eleventy-img').default;

module.exports = function createImageRenderer(settings) {
  return async function renderImage(src, alt, preset = 'content', priority = false) {
    if (!src) return '';
    const imageSource = src.startsWith('/img/')
      ? path.join(process.cwd(), 'src/assets/images', path.basename(src))
      : src.startsWith('/src/')
        ? path.join(process.cwd(), src.slice(1))
        : src;
    const configuredWidths = {
      thumbnail: settings.site.images.thumbnail.width,
      header: settings.site.images.header.width,
      content: settings.site.images.content.width,
      feature: settings.site.images.feature?.width || settings.site.images.header.width,
    };
    const maxWidth = configuredWidths[preset] || configuredWidths.content;
    let widths = preset === 'feature'
      ? [...new Set([1 / 3, 1 / 2, 2 / 3, 5 / 6, 1].map(ratio => Math.max(1, Math.round(maxWidth * ratio))))]
      : [Math.max(200, Math.round(maxWidth / 2)), maxWidth];
    if (preset === 'feature') {
      const source = (await eleventyImage(imageSource, {
        widths: ['auto'], formats: ['jpeg'], statsOnly: true,
      })).jpeg[0];
      const cropWidth = Math.max(1, Math.min(maxWidth, source.width, Math.floor(source.height * 4 / 3)));
      widths = [...new Set([...widths.filter(width => width <= cropWidth), cropWidth])];
    }
    const sizes = {
      thumbnail: '(min-width: 768px) 240px, calc(100vw - 2rem)',
      header: '(min-width: 768px) 720px, calc(100vw - 3rem)',
      content: '(min-width: 768px) 720px, calc(100vw - 3rem)',
      // main: max 1152px with 32px padding; panel: 48/64px padding + 2px border;
      // media: 2px border. At >=1024px the media column gets 42.5% after a 24px gap.
      feature: '(min-width: 1152px) 435.75px, (min-width: 1024px) calc(42.5vw - 53.85px), (min-width: 640px) calc(100vw - 100px), calc(100vw - 84px)',
    };
    const imgAttributes = {
      alt: alt || '',
      loading: priority ? 'eager' : 'lazy',
      decoding: 'async',
      sizes: sizes[preset] || sizes.content,
    };
    if (priority) imgAttributes.fetchpriority = 'high';

    const result = await eleventyImage(imageSource, {
      widths,
      formats: ['avif', 'webp', 'jpeg'],
      outputDir: './_site/img/',
      urlPath: '/img/',
      returnType: preset === 'feature' ? 'object' : 'html',
      ...(preset === 'feature' ? {
        // Match the existing centered CSS crop and keep outputs separate from headers.
        manualCacheKey: 'feature-cover-4x3-v1',
        transform: (image, { width }) => image.resize({
          width,
          height: Math.round(width * 3 / 4),
          fit: 'cover',
          position: 'centre',
          withoutEnlargement: true,
        }),
      } : {}),
      htmlOptions: { imgAttributes },
    });
    if (preset !== 'feature') return result;

    // On a disk-cache hit, eleventy-img v7 may report the source aspect ratio.
    const cropped = Object.fromEntries(Object.entries(result).map(([format, images]) => [
      format, images.map(image => ({ ...image, height: Math.round(image.width * 3 / 4) })),
    ]));
    return eleventyImage.generateHTML(cropped, imgAttributes);
  };
};
