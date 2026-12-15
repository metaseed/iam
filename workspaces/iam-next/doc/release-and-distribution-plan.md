# Plan: Release, distribution, auth and sources

Status: proposal (Dec 14). Companion to [rewrite-with-std-ui-plan.md](./rewrite-with-std-ui-plan.md) (Phase 7, cutover). Nothing here is built except what is marked as existing.

## 1. Decision

Run **one hosted instance** of the app as the default and the front door for community and commercial use. Offer a **self-host template** as the second option. Use a **GitHub App for sign-in and permissions only**, not as the way the app is delivered.

Why: the app is a static SPA and the user's data lives in the user's own repo (`iam-data`). Hosting costs almost nothing (static hosting plus one small Worker), you hold no user data, and a single URL with a single version is the easiest thing to support and to grow a community around.

| | Hosted by us | User deploys (template or any webhost) | GitHub App as the product |
|---|---|---|---|
| Upgrades | Automatic (service worker update prompt exists) | Hard: forks drift, hosts differ | App is only auth, delivers no code |
| Onboarding | Sign in, app creates `iam-data` (exists) | Fork, configure, deploy, set up OAuth | Install, still needs somewhere to serve the SPA |
| Community | Best: one URL, one version | Fragmented versions and support | Marketplace listing |
| Commercial | Easy to gate paid features | Hard to enforce | Billing via Marketplace |
| Our cost | Static hosting plus a Worker | None | Same as hosted |

## 2. Auth and rate limits

Three sign-in modes, all kept:

1. **Anonymous**: raw reads and the prebuilt `index*.json` (exists). Unauthenticated API is 60 calls/hour/IP.
2. **PAT** (exists): prefilled token link on the Me page. Fallback for self-hosters and power users.
3. **OAuth, then GitHub App** (OAuth code exists, not deployed or run against GitHub): "Sign in with GitHub" with PKCE through the token-exchange Worker (`src/oauth/`, `worker/`).

Why move from an OAuth App to a GitHub App:
- Installed on only the data repo, fine-grained permissions (contents, issues). An OAuth App's `repo` scope covers all private repos, a hard sell for teams.
- User tokens expire (about 8 h) and come with refresh tokens.
- 5,000 calls/hour per user (higher on Enterprise Cloud orgs).
- An org admin can approve it once for the whole team.

Private repos and teams:
- Works for private repos. The owner installs the App on "Only select repositories" (just the data repo) or all repos; the App sees only what it is installed on.
- User-to-server tokens act as the signed-in user, limited to what that user can access and what the App permits. A teammate without access to the data repo gets nothing.
- Teams: an org owner installs it on the org, or a member requests the install and an owner approves. Org policy can restrict third-party Apps; owners can review and revoke.
- Caveats: each team/org needs its own install (onboarding friction). If `iam-data` lives in a personal account, teammates must be added as collaborators, or the repo moved to an org.

Work items:
- [ ] Register a GitHub App (user-to-server flow, callback `<origin><BASE_URL>me`, permissions: Contents write, Issues write, Metadata read).
- [ ] Worker: today it strips the refresh token. Return it, add a refresh endpoint, keep storing and logging nothing.
- [ ] Client: store the refresh token, refresh before expiry and on 401, then retry once.
- [ ] Do **not** use installation tokens (App acting as itself): they need a private key on a server and would make us a backend.
- [ ] Verify with a real account: prefilled token parameters, that the permission set covers every call (labels, issue search, code search), and sign-in as another user.

## 3. Multiple sources (GitLab and others)

Introduce a thin provider interface before more GitHub-specific code lands: `read`, `write`, `list`, `labels`, `search`, `auth`. `GithubCache` (`src/cache/github/`) becomes the first implementation.

- GitLab supports OAuth with PKCE from a pure browser SPA (no secret, no proxy) and its REST API allows CORS. Gitea and Forgejo are similar.
- The index builder (`scripts/build-index.ts` plus the workflow) becomes one CI job per provider; the index format stays the same, so the viewer does not change.
- **Open design question:** docs are GitHub issues today (issue body, closed state, labels). Other providers map more cleanly to files plus an index. Decide whether docs become files with issues as optional metadata, and how that affects the `documents/<id>.<fmt>` layout and existing data.
- [ ] Define the interface from the calls the pages and sessions actually make.
- [ ] Second implementation (GitLab) behind the same tests.
- [ ] Provider choice in `config.json`.

## 4. Upgrades

- **Hosted:** every release deploys automatically. The update prompt exists (Phase 7 first cut).
- **Self-host:**
  - Template repo whose workflow downloads a versioned release artifact and deploys to Pages (same pattern as `build-index.yml`, see [index-action.md](./index-action.md)).
  - User config (`config.json`) stays in the data repo, not in the bundle, so upgrades never touch content.
  - **Knowing:** each build ships a `version.json`. The app compares it with the latest release (GitHub Releases API or a static `latest.json`) and shows a dismissible "new version available" banner linking to the release notes. The check can be turned off in `config.json` (privacy). Users can also watch the repo's releases.
  - **Upgrading:** the workflow reads a version pin (`IAM_VERSION`, a number or `latest`). Default: a scheduled action opens a PR that bumps the pin, the user reviews and merges, and the workflow redeploys. Alternatives: change the pin by hand, or `latest` on a weekly cron (automatic, but breaking changes can land unannounced).
  - **After deploy:** visitors' service workers pick up the new files and show the existing "A new version is available. Reload" prompt.
  - Keep the template minimal so users rarely edit it; edits have to be merged by hand.
  - **GitHub features used:** template repository ("Use this template"), Actions (push, `schedule`, `workflow_dispatch`), Releases (the built app zip as a release asset, downloaded with `gh release download`), Pages ("Source: GitHub Actions", `actions/upload-pages-artifact` and `actions/deploy-pages`, permissions `pages: write`, `id-token: write`).
  - **Preferred upgrade mechanism:** the template's workflow calls our published reusable workflow by tag (`uses: <owner>/iam/.github/workflows/deploy.yml@v1`). Dependabot then opens the bump PR with no custom script. Fallback: a small scheduled workflow that compares `IAM_VERSION` with the latest release and runs `gh pr create`.
  - **Limits:** scheduled workflows in public repos are disabled after 60 days without repo activity; PRs created with `GITHUB_TOKEN` do not trigger other workflows (use a PAT or App token if checks must run); Pages from a private repo needs a paid plan; org policy can restrict allowed Actions.
  - **Hosts without the template** (own web server, Netlify, and so on): each release also publishes the app zip; users replace the files by hand or run their own CI script modelled on the template workflow.
  - `index.json` is already versioned; keep old and new app versions tolerant of each other.
- [ ] Release pipeline: tag, build, publish artifact, deploy hosted, bump the template.
- [ ] Decide how std-ui is consumed for release (open item in the rewrite plan) because the artifact build depends on it.

## 5. Community and commercial

- Pitch: your data stays in your own repo, you can leave any time, no database to run.
- Free for personal use and public repos. Paid layer for teams: private team wikis, org setup guidance, comments or permissions UI, AI search and summaries, custom domain or white-label, priority support.
  - **Permissions UI:** an in-app screen to see who has access to the data repo (role, invited or not, App installed or not) and invite or remove people through the GitHub API. It is a friendlier front end for GitHub's own access control; the app enforces nothing itself. Needs extra App permissions, so keep it opt-in.
  - **White-label:** the customer's own name, logo, colors and domain, with iam branding removed. Branding values come from `config.json`; the custom domain and sign-in callbacks are the hard part. The paid value is mostly the hosted setup and support, since a license is hard to enforce when self-hosted.
- Open-core: permissive core, paid hosted and team features. Self-hosting allowed, unsupported.
- GitHub Marketplace listing for the GitHub App; docs site, example data repo and a public changelog for the community.
- [ ] Pick a licence and the free/paid line before the public launch.

## 6. Security gate before multi-tenant hosting

The rewrite plan **trusts doc HTML** and runs doc scripts (fine when the author controls all docs). On a shared hosted origin, opening someone else's repo could run their code next to other users' tokens. Before opening the hosted app to arbitrary repos, do one of:
- sanitize the HTML,
- sandbox script run on a separate origin,
- serve each tenant from its own subdomain.

Also review token storage (refresh tokens in particular) and the Worker's `ALLOWED_ORIGINS`.

## 7. Order of work

1. Hosted by us: PAT plus OAuth with the Worker deployed, then the cutover from the Angular app.
2. Move auth to a GitHub App (refresh tokens), keeping PAT.
3. Provider interface, then GitLab.
4. Self-host template with automatic updates.
5. Sandbox or sanitize work, then team and paid features.
