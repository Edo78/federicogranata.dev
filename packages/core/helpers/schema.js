'use strict';

const { DateTime } = require('luxon');

// Allowed schema types — guards against free-text injection from front matter
const VALID_SCHEMAS = new Set([
  'BlogPosting', 'HowTo', 'Review', 'CreativeWork', 'ShortStory', 'WebPage'
]);

/**
 * Resolve structured data from an explicit content format. Topics stay
 * editorial and no longer silently change the machine-readable document type.
 *
 * @param {string} postFormat - Format from the post front matter
 * @param {string} categorySlug - The post's category slug
 * @param {object} [siteSettings] - Current settings snapshot for this build
 * @returns {string} Schema type name (e.g., "BlogPosting", "HowTo")
 */
function resolveSchema(postFormat, categorySlug, siteSettings) {
  const category = siteSettings.categories.find(c => c.slug === categorySlug);
  if (!category) return 'WebPage';

  const formatSchema = siteSettings.formats?.find(format => format.value === postFormat)?.schema;
  if (formatSchema && VALID_SCHEMAS.has(formatSchema)) return formatSchema;

  const def = category.defaultSchema;
  return VALID_SCHEMAS.has(def) ? def : 'BlogPosting';
}

function buildPerson(author, siteUrl) {
  const url = new URL('/about-me/', siteUrl).href;
  const person = {
    '@type': 'Person',
    '@id': `${url}#person`,
    url,
    name: author.name,
  };
  for (const field of ['alternateName', 'description', 'jobTitle']) {
    if (typeof author[field] === 'string' && author[field].trim()) person[field] = author[field].trim();
  }
  const knowsAbout = [...new Set((author.knowsAbout || []).map(value => value.trim()).filter(Boolean))];
  if (knowsAbout.length) person.knowsAbout = knowsAbout;
  const sameAs = [...new Set([
    ...Object.values(author.social || {}), ...(author.sameAs || []),
  ].filter(value => typeof value === 'string' && value.trim()).map(value => new URL(value.trim()).href))];
  if (sameAs.length) person.sameAs = sameAs;
  if (typeof author.image === 'string' && author.image.trim()) person.image = new URL(author.image.trim(), siteUrl).href;
  return person;
}

function buildProfilePageSchema({ siteUrl, author, ctx }) {
  return {
    '@type': 'ProfilePage',
    name: ctx.title,
    url: new URL(ctx.page.url, siteUrl).href,
    mainEntity: buildPerson(author, siteUrl),
  };
}

/**
 * Build the JSON-LD schema object for a post.
 *
 * @param {object} params
 * @param {string} params.schemaType - Resolved schema type (from resolveSchema)
 * @param {string} params.siteUrl - Base site URL
 * @param {string} [params.authorName] - Legacy author name fallback
 * @param {object} [params.author] - Central author settings, including the stable Person identity
 * @param {object} [params.siteSettings] - Current category and language settings for this build
 * @param {object} params.ctx - Template context (title, description, date, updated, cover, page, format, tags)
 * @returns {object} JSON-LD schema object (no @context — caller adds it)
 */
function buildJsonLdSchema({ schemaType, siteUrl, authorName, author, ctx, siteSettings }) {
  // Fall back to BlogPosting if required fields for structured types are absent
  if (schemaType === "HowTo" && (!ctx.steps || !ctx.steps.length)) {
    schemaType = "BlogPosting";
  }
  if (schemaType === "Review" && !ctx.reviewedItem) {
    schemaType = "BlogPosting";
  }

  const pageUrl = new URL(ctx.page?.url || '/', siteUrl).href;
  const contentTags = (ctx.tags || []).filter((tag) => tag !== "post");
  const primaryTag = contentTags[0] || null;
  const jsonldType = schemaType === "ShortStory" ? "CreativeWork" : schemaType;

  const schema = {
    "@type": jsonldType,
    author: author ? buildPerson(author, siteUrl) : { "@type": "Person", name: authorName },
  };

  if (schemaType === "ShortStory") {
    schema.additionalType = "https://schema.org/ShortStory";
  }

  const isoDate = (d) => {
    if (!d) return null;
    if (d instanceof Date) return DateTime.fromJSDate(d, { zone: "utc" }).toISO();
    if (typeof d === "string") return DateTime.fromISO(d, { zone: "utc" }).toISO();
    return String(d);
  };

  const effectiveModifiedDate = [ctx.date, ctx.updated, ctx.lastVerified]
    .filter(Boolean)
    .reduce((latest, value) => {
      const candidate = new Date(value);
      return !latest || candidate > latest ? candidate : latest;
    }, null);

  if (schemaType === "HowTo") {
    schema.name = ctx.title || "";
    schema.description = ctx.description || "";
    schema.url = pageUrl;
    if (ctx.steps && ctx.steps.length) {
      schema.step = ctx.steps.map(s => ({ "@type": "HowToStep", text: s }));
    }
  } else if (schemaType === "Review") {
    schema.name = ctx.title || "";
    schema.description = ctx.description || "";
    schema.datePublished = isoDate(ctx.date);
    schema.url = pageUrl;
    if (ctx.reviewedItem) {
      schema.itemReviewed = {
        "@type": ctx.reviewedItemType || "Thing",
        name: ctx.reviewedItem,
      };
    }
  } else if (schemaType === "WebPage") {
    schema.name = ctx.title || "";
    schema.description = ctx.description || "";
    schema.url = pageUrl;
  } else if (schemaType === "CreativeWork" || schemaType === "ShortStory") {
    schema.name = ctx.title || "";
    schema.description = ctx.description || "";
    schema.datePublished = isoDate(ctx.date);
    schema.dateModified = isoDate(effectiveModifiedDate || ctx.date);
    schema.url = pageUrl;
    if (primaryTag || ctx.category) {
      schema.genre = primaryTag || ctx.category;
    }
    if (ctx.coverUrl || ctx.cover) {
      schema.image = new URL(ctx.coverUrl || ctx.cover, siteUrl).href;
    }
  } else {
    // BlogPosting
    schema.headline = ctx.title || "";
    schema.description = ctx.description || "";
    schema.datePublished = isoDate(ctx.date);
    schema.dateModified = isoDate(effectiveModifiedDate || ctx.date);
    schema.url = pageUrl;
    schema.mainEntityOfPage = { "@type": "WebPage", "@id": pageUrl };
    const category = siteSettings.categories?.find(item => item.slug === ctx.category);
    if (category?.name) schema.articleSection = category.name;
    if (contentTags.length) schema.keywords = [...new Set(contentTags)];
    if (siteSettings.site?.language) schema.inLanguage = siteSettings.site.language;
    if (ctx.coverUrl || ctx.cover) {
      schema.image = new URL(ctx.coverUrl || ctx.cover, siteUrl).href;
    }
  }

  return schema;
}

module.exports = function createSchema(settings) {
  return {
    resolveSchema: (postFormat, categorySlug, siteSettings = settings) =>
      resolveSchema(postFormat, categorySlug, siteSettings),
    VALID_SCHEMAS,
    buildJsonLdSchema: ({ siteSettings = settings, ...params }) =>
      buildJsonLdSchema({ ...params, siteSettings }),
    buildPerson,
    buildProfilePageSchema,
  };
};
