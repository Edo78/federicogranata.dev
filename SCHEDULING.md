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
title: "Un articolo programmato"
published: true
date: 2027-01-13T08:00:00+01:00
---
```

Save and commit as usual. Netlify will build immediately, but **the article
will not appear on the public site** until its date has passed.
Deploy Previews and branch deploys show approved future articles too, so you
can inspect them ahead of time. The local development server (`npm run dev`)
also shows unapproved drafts. `published: false` never schedules an article.

One build-time clock snapshot controls page output, archives, feeds, the
Mastodon manifest and the schedule. Future pages are not emitted at their
direct URLs in production. Crossing a deadline while rendering does not remove
a timestamp until a build actually makes the article visible.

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

The `.github/workflows/publish-scheduled.yml` workflow requests a run every
15 minutes. GitHub schedules can be delayed or dropped, so this is not a
guaranteed publication deadline.
It fetches `/scheduled.json` from the live site, checks whether any entry has
`at <= now`, and — only when something is due — triggers the Netlify build
hook `SCHEDULED_BUILD_HOOK`. The resulting rebuild regenerates the site, the
new article becomes reachable, and the next `/scheduled.json` no longer
contains that entry. No repository checkout or frontmatter scan is needed.
Several due timestamps still produce only one hook request per run. Until a
successful deploy updates the manifest, a later run can request another build.

If the workflow cannot reach `/scheduled.json` (temporary network issue), it
exits cleanly without triggering a build.
Invalid manifest data or a failed build hook instead fails the run visibly.
Hook responses and secret URLs are not printed to the logs. The hook request
explicitly selects `main`, regardless of the hook's configured default branch.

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

The same GitHub scheduling delay applies to announcements. A successful old
run does not imply it has inspected a subsequently published article. The
workflow can also be started manually to reconcile the current live manifest;
its registry prevents an already recorded article from being announced again.

## Verification

Tests build isolated sites before and at a deadline, check direct URLs and all
public indexes, verify preview behavior, and simulate a deadline crossing while
the schedule is rendered. The workflow tests execute the actual YAML step with
mocked HTTP requests: empty/future schedules make no POST, due schedules make
one POST for `main`, and failures never reveal the hook URL.
