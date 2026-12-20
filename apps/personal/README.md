# Personal site

The public site's stylesheet and self-hosted fonts come from `packages/core`.
Run `pnpm --filter @federicogranata/personal run check` to check the generated
homepage and verify that every font face resolves to a published local file.

## Reviewing on Netlify

Use the **deploy permalink** (`<deploy-id>--<project>.netlify.app`) to review the
site with its production-style Content Security Policy. The regular Deploy
Preview URL can receive Netlify Drawer markup after deployment, including an
inline style and a script that attempts to load a Netlify iframe. Those are
separate from the site's generated HTML and CSS.

To remove the Drawer from the regular Deploy Preview URL, use **Project
configuration → Developer settings → Continuous deployment → Collaboration
tools** in Netlify. See [Netlify's troubleshooting guide](https://docs.netlify.com/deploy/review-deploys/netlify-drawer-for-feedback/troubleshoot-the-netlify-drawer/).
Keep the public CSP restrictive rather than adding exceptions for the overlay.

## Decap CMS login

The personal editor uses the same GitHub OAuth flow as the blog, but identifies
its own Netlify project (`federicogranata-dev.netlify.app`). In the personal
project, open **Project configuration → Access & security → OAuth →
Authentication Providers**, then install the GitHub provider with a GitHub OAuth
App's Client ID and Client Secret. Set the OAuth App callback to
`https://api.netlify.com/auth/done`. Enter the secret in Netlify only.

After deploying the new configuration, sign in at `https://federicogranata.dev/admin/`
with a GitHub account that can write to the repository's `main` branch. The
editor's collections point only to personal-site content; write access itself
is governed by GitHub repository permissions.
