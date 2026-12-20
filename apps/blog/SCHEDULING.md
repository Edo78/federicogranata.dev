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
can inspect them ahead of time. The local development server (`pnpm run dev`)
also shows unapproved drafts. `published: false` never schedules an article.

One build-time clock snapshot controls page output, archives, feeds, the
Mastodon manifest and the schedule. Future pages are not emitted at their
direct URLs in production. Crossing a deadline while rendering does not remove
a timestamp until a build actually makes the article visible.

`pnpm run build` removes the generated `apps/blog/_site` directory before creating CSS and
HTML. This prevents pages emitted by an earlier preview or development build
from remaining reachable in production when their permalink is now disabled.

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

The Cloudflare Worker in `workers/scheduled-publication/` has a Cron Trigger
every 15 minutes (UTC). It fetches `/scheduled.json` from the live site, checks
whether any entry has `at <= now`, and — only when something is due — triggers
the Netlify build hook `SCHEDULED_BUILD_HOOK`. The resulting rebuild regenerates
the site, the new article becomes reachable, and the next `/scheduled.json` no
longer contains that entry. No GitHub execution, repository checkout or
frontmatter scan is needed for the periodic check.
Several due timestamps still produce only one hook request per run. Until a
successful deploy updates the manifest, a later run can request another build.

Missing configuration, unavailable/invalid manifests and failed hooks fail the
Cron invocation visibly, without requesting additional builds. Hook responses
and secret URLs are not printed to the logs. Redirects are not followed. The
hook request explicitly selects `main`, regardless of its configured default
branch. Each HTTP operation has a 10-second timeout.

The Worker has no public HTTP endpoint: both `workers.dev` and version preview
URLs are disabled, and only the scheduled handler is exported by default.

## Timezones

Dates typed in the CMS carry an offset (`+01:00`, `+02:00` …). Eleventy
converts them to UTC when emitting `/scheduled.json`. The workflow compares
timestamps in UTC via `Date.parse`. In practice: pick the time you want the
article to appear in your local time — the system handles the conversion.

## Cloudflare configuration and activation

Use the **Workers Free** plan. This task uses one Cron Trigger and about 96
invocations/day, within the documented free limits (5 Cron Triggers/account and
100,000 requests/day). The Worker has no dependencies, storage bindings or paid
features. Network waits do not consume its CPU allowance. No domain/DNS
migration is needed; the blog stays on Netlify.

The configuration is `workers/scheduled-publication/wrangler.jsonc`:

- `SITE_URL` is the production site URL, not a Deploy Preview.
- `SCHEDULED_BUILD_HOOK` must be a **Cloudflare secret**, containing the dedicated
  Netlify build hook URL for this site. It is not stored in the repository.
  The existing GitHub secret is separate and cannot be read back or transferred
  automatically.

Run the following commands from the repository root with Node 22:

```sh
npx --yes wrangler@4.170.0 login
npx --yes wrangler@4.170.0 whoami
npx --yes wrangler@4.170.0 deploy --config workers/scheduled-publication/wrangler.jsonc --dry-run
```

After this PR has been merged and production serves `/scheduled.json`, deploy
the Worker and immediately configure its secret using the interactive prompt:

```sh
npx --yes wrangler@4.170.0 deploy --config workers/scheduled-publication/wrangler.jsonc
npx --yes wrangler@4.170.0 secret put SCHEDULED_BUILD_HOOK --config workers/scheduled-publication/wrangler.jsonc
```

If the Cron fires before the secret is configured, it fails explicitly without
making HTTP requests. Wrangler stores the secret on Cloudflare. If the account
contains multiple Cloudflare accounts, select the intended account before
deploying; an explicit `CLOUDFLARE_ACCOUNT_ID` may be used for that selection.
Do not paste the hook into shell arguments, commits or chat.

Inspect the configured Cron and invocation logs in **Workers & Pages →
federicogranata-scheduled-publication**. Cron changes can take up to 15 minutes
to propagate, and the Past Cron Events view may lag initially. Each invocation
logs `scheduledAt`, `startedAt`, `delayMs`, its decision (`no-due-posts`,
`build-requested`, or `failed`) and the manifest timestamp. Neither secret URLs
nor article titles are logged.

After propagation, observe several hours of operation: expect four invocations
per hour, inspect their delays and failures, and then test a scheduled article
through publication. Local tests and packaging alone do not verify the actual
production Cron frequency.

## GitHub manual fallback

`.github/workflows/publish-scheduled.yml` now exposes **workflow_dispatch only**;
its automatic GitHub cron is removed. It imports the same Worker implementation
and sparsely checks out only the Worker folder (plus Git root files). It needs
the existing GitHub secret `SCHEDULED_BUILD_HOOK` and optionally `SITE_URL`.
The manual fallback skips if its hook is missing; HTTP/manifest errors fail the
run visibly. This is an emergency/manual tool, not the publication clock.

## Interactions with the Mastodon bot

The Mastodon synchronizer reads the live production manifest and announces only
posts that are already online. A scheduled post stays invisible to it until a
rebuild makes the post public; after that, a Mastodon synchronization can announce
it using the existing registry.

The Worker controls publication timing. After the production deploy is actually
published, the Netlify `on-deploy` event function dispatches the existing
Mastodon workflow. It requires a separate `MASTODON_DISPATCH_TOKEN` secret in
Netlify (see MASTODON.md). The bot's credentials and registry writes stay in
GitHub Actions. The registry-driven follow-up deploy and repeated events reach
a stable no-op, without duplicate announcements or an endless build loop.

The old GitHub cron is retained only as a secondary recovery path; its delay
does not govern the primary deploy-to-announcement path. A successful old run
does not imply it has inspected a subsequently published article. Manual
workflow execution remains available for recovery.

## Verification

Tests build isolated sites before and at a deadline, check direct URLs and all
public indexes, verify preview behavior, and simulate a deadline crossing while
the schedule is rendered. The Worker tests cover the actual scheduled handler,
timing logs, delayed invocations, empty/future/due manifests, redirects, failures
and secret-safe logging. The manual fallback tests execute the actual YAML step
with mocked HTTP requests and the same Worker code. Neither suite calls a real
build hook.

References: [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/),
[scheduled handler](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/),
[Workers limits](https://developers.cloudflare.com/workers/platform/limits/).
