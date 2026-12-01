# Scheduled publication

The blog can publish an article at a future date without further manual action.
This document explains what to configure and how the pieces fit together.

## Writing a scheduled article

In Decap CMS (or in the Markdown frontmatter) set:

- `published: true`
- `date` in the future (ISO 8601, with timezone offset — Decap writes this
  automatically when you pick a date in the editor)

Example frontmatter:

```yaml
---
title: "Un articolo che uscirà lunedì mattina"
published: true
date: 2027-01-13T08:00:00+01:00
---
```

Save and commit as usual. Netlify will build immediately, but **the article
will not appear on the public site** until its date has passed. In the
development server (`npm run dev`) the article is always visible, so you can
preview it.

## How the system knows when to rebuild

At build time Eleventy publishes `/scheduled.json`, a minimal manifest listing
only the ISO timestamps of every post that is published but still in the
future:

```json
{
  "generatedAt": "2027-01-10T09:00:00.000Z",
  "scheduled": [
    { "at": "2027-01-13T07:00:00.000Z" }
  ]
}
```

No titles, slugs, or URLs are exposed — only the moments at which something is
due to appear.

The `.github/workflows/publish-scheduled.yml` workflow runs every 15 minutes.
It fetches `/scheduled.json` from the live site, checks whether any entry has
`at <= now`, and — only when something is due — triggers the Netlify build
hook `SCHEDULED_BUILD_HOOK`. The resulting rebuild regenerates the site, the
new article becomes reachable, and the next `/scheduled.json` no longer
contains that entry.

If the workflow cannot reach `/scheduled.json` (temporary network issue), it
exits cleanly without triggering a build.

## Timezones

Dates typed in the CMS carry an offset (`+01:00`, `+02:00` …). Eleventy
converts them to UTC when emitting `/scheduled.json`. The workflow compares
timestamps in UTC via `Date.parse`. In practice: pick the time you want the
article to appear in your local time — the system handles the conversion.

## Required secrets and variables

Configured in GitHub **Settings → Secrets and variables → Actions**:

- Secret `SCHEDULED_BUILD_HOOK` — a Netlify build hook URL dedicated to the
  scheduled-publication workflow. Create it in Netlify under
  **Project configuration → Build & deploy → Build hooks**, branch `main`.
- Optional variable `SITE_URL` — overrides the default
  `https://blog.federicogranata.dev` used when fetching `/scheduled.json`.

If `SCHEDULED_BUILD_HOOK` is absent, the workflow logs a skip and exits
without errors.

## Interactions with the Mastodon bot

The Mastodon bot reads the live production manifest and announces only posts
that are already online. A scheduled post stays invisible to the bot until the
rebuild has made it public; once live, the bot will pick it up on its next
scheduled run. **No changes to the bot are required.**
