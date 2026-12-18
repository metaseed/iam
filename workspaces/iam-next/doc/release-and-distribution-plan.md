# Plan: Release, distribution, auth and sources

Status: proposal (Dec 14). Companion to [rewrite-with-std-ui-plan.md](./rewrite-with-std-ui-plan.md) (Phase 7, cutover) and [deployment-plan.md](./deployment-plan.md) (deploy, Worker, self-host, upgrades). Nothing here is built except what is marked as existing.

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

Findings from GitHub's docs (Dec 16; not yet run against a real App):
- `POST /user/repos`, `GET /search/code`, `GET /search/issues` and `GET /search/labels` are all on the list of endpoints a GitHub App user token can call. Repo creation needs the App permission `repository_creation:write` (new Oct 2026; avoid `repository_administration:write`, which also covers delete and transfer). An org owner must still approve it for orgs. Source for the new permission is a third-party article: confirm in GitHub's changelog.
- PKCE (`code_challenge` S256, `code_verifier`) is supported for GitHub Apps, so `src/oauth/login.ts` should work unchanged.
- User tokens last 8 h, refresh tokens 6 months. A refresh returns a new pair and kills the old one, so the client must always store the latest refresh token.
- **From 5 Jan 2027 newly registered GitHub Apps and OAuth Apps only support expiring user tokens.** So refresh handling (Worker and client) is needed on both routes; the "OAuth App needs no refresh" advantage is gone. Do not plan on non-expiring tokens.
- Device flow exists but still hits GitHub endpoints without CORS, so the Worker stays.
- Decision: GitHub App. Open point: whether a repo the App creates for the user is covered by an "Only select repositories" installation. If not, onboarding is: sign in, create repo, prompt "install the App on this repo" (check `GET /user/installations/{id}/repositories`).

**Verified against real GitHub (Dec 16, `scripts/app-setup.ts` + `scripts/check-app-token.ts`, test App registered through the manifest flow, installed on "All repositories" of `metasong`):**
- Passed with a GitHub App user token: `GET /user`, list installations and their repos, read repo, labels, issues, contents, search issues, search code (works; 0 hits on `iam-test`, so it proves access, not quality), search labels, create and delete a label.
- **Repo creation works** (`POST /user/repos`, private, with `repository_creation:write`; the manifest accepted that permission) and the new repo was readable and listed under the installation. **Caveat:** the install was "All repositories", so this does not answer the question for "Only select repositories" (likely not covered; still to test).
- Sign-in with the code from `request_oauth_on_install` gave `ghu_` token, `expires_in=28800`, refresh token present. Refresh works and rotates both tokens (new refresh lifetime 15 724 800 s, about 6 months).
- **Second run, "Only select repositories" with only `iam-test` (App `iam-test-897c`): everything passed again, and the installation (`repository_selection: selected`, 1 repo) COVERED the repo the App then created** (`iam-app-check-897c`). So onboarding can be: sign in, the app creates `iam-data`, no extra install step for it. This was seen once with a user-owned repo; it may differ for org accounts (owner approval is needed for repo creation there).
- **Permanent App registered (Dec 17): `sensume`, owned by the org `sensume`** (App id 6267434, made public the same day, redirect URIs `localhost:5199/callback` and `localhost:5180/me`, Homepage `https://github.com/sensume`; **do not delete it: the script's "Clean up" line only applies to throwaway Apps**; first created private, expiring tokens, permissions Contents and Issues write, Metadata read, `repository_creation:write`, callback `http://localhost:5199/callback`). Installed on the org, "Only select repositories": `sensume/iam-test`. Everything passed (reads, searches, label write, sign-in with refresh token, refresh) **except `POST /user/repos`: 403 "Resource not accessible by integration".** Likely cause (not yet proven): the App is installed on the org, not on the signed-in user's account (`metasong`), and a private App cannot be installed on other accounts; creating a repo under a user needs an installation on that account. In the earlier runs the throwaway Apps were installed on `metasong` itself, and creation worked.
  - **What this means for onboarding:** for real users the App must be **public** ("Any account" in its settings) and installed on the user's account before the app can create their data repo. So the onboarding is: install the App, then sign in. Whether the install can be done with "Only select repositories" before the data repo exists (GitHub may require choosing at least one repo, or "All repositories") is **still to test**; if not, the user creates `<name>-data` first, or the app asks for "All repositories".
  - **Proven (Dec 17):** after making the App public and installing it on `metasong` (Only select repositories: `iam-test`), `POST /user/repos` worked (private repo created, readable with the token) and **the "selected" installation on the user's account covered the new repo** (the org installation did not, as expected). So: the App must be public and installed on the user's own account; with that, a repo the app creates is usable at once, no second install step. The install page lists every account and org the user can install on. The App's `metasong` installation 194091057 and the org's 194086080 both stayed "selected, 1 repo".
  - **Docs check (Dec 17):** GitHub's install docs say "If the app creates any repositories, the app will automatically be granted access to those repositories as well" (matches the test), and that the install page offers "All repositories" or "Only select repositories" when the app requests repository permissions. The changelog of 13 Oct 2026 confirms `repository_creation:write` for `POST /user/repos` and `POST /orgs/{org}/repos` with GitHub App user tokens (an org owner must install an App that has it, and approve it). **The docs do not say whether "Only select repositories" can be saved with zero repositories**, and a search found no statement either way, so a brand-new user with no repository is still unproven.
  - **Still open for onboarding:** a brand-new user has no repo yet; GitHub's install page needs repositories chosen ("Only select repositories" may require at least one, or "All repositories"). Test with an account that has an empty repo list, or define the onboarding as "create `<name>-data` on GitHub first (or from a template), then install". Also test `POST /orgs/<org>/repos` for org-owned data repos.
- **Keep `.env.app.local`: it now holds the permanent App's client id and secret**, needed for `wrangler secret put CLIENT_ID` / `CLIENT_SECRET`. Do not delete it with the test leftovers.
- Not yet verified: `Contents` write on a file (only label write was tried), the Worker route (the test exchanged the code locally with the secret), org accounts.
- Test leftovers to remove by hand: Apps `iam-test-a7da` and `iam-test-897c` (github.com/settings/apps) and repos `metasong/iam-app-check-a7da` and `metasong/iam-app-check-897c` (the `gh` token has no `delete_repo` scope). Credentials are in the git-ignored `.env.app.local`.

Work items:
- [ ] Register a GitHub App (user-to-server flow, expiring tokens, callback `<origin><BASE_URL>me`, permissions: Contents write, Issues write, Metadata read, `repository_creation:write`).
- [x] Worker (Dec 16, code + tests, not deployed): `src/oauth/proxy.ts` passes on `expires_in`, `refresh_token`, `refresh_token_expires_in`, and accepts `{ refresh_token }` (grant `refresh_token`) next to `{ code }`; still stores and logs nothing.
- [x] Client (Dec 16, code + tests, 486 pass, `tsc` clean, not run against the deployed Worker): `github/auth.ts` keeps `refreshToken` / `expiresAt` / `refreshExpiresAt`; `refreshCredentials` does one refresh at a time; the GitHub interceptor refreshes a minute before expiry and `withRefreshOn401` retries a 401 once; `oauth/session.ts` wires it to `config.json` `oauth.proxyUrl` at startup. Not handled: two browser tabs refreshing at the same moment (the second one's old refresh token is dead; the user signs in again), and a dead refresh token shows only as 401 errors (no "sign in again" prompt yet).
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

## 4. Upgrades (moved)

The hosted and self-host upgrade design (template repo, version pin, reusable workflow plus Dependabot, release pipeline) now lives in [deployment-plan.md](./deployment-plan.md), section 3.

## 5. Community and commercial

- Pitch: your data stays in your own repo, you can leave any time, no database to run.
- Free for personal use and public repos. Paid layer for teams: private team wikis, org setup guidance, comments or permissions UI, AI search and summaries, custom domain or white-label, priority support.
  - **Permissions UI:** an in-app screen to see who has access to the data repo (role, invited or not, App installed or not) and invite or remove people through the GitHub API. It is a friendlier front end for GitHub's own access control; the app enforces nothing itself. Needs extra App permissions, so keep it opt-in.
  - **White-label:** the customer's own name, logo, colors and domain, with iam branding removed. Branding values come from `config.json`; the custom domain and sign-in callbacks are the hard part. The paid value is mostly the hosted setup and support, since a license is hard to enforce when self-hosted.
- Open-core: permissive core, paid hosted and team features. Self-hosting allowed, unsupported.
- **Decisions on pricing and control (Dec 17):**
  - **Do not gate privacy.** The data repo is the user's own on GitHub, private repos are free there, and a check in the browser app can always be removed. **Visibility is the user's choice at creation (decided Dec 17):** the first-run screen asks "Private" or "Public" (public = anyone can read it signed out, which is what makes anonymous access and shared links work); no warning text, no silent default. Open: whether one option is pre-selected (the risk of public: it cannot be taken back once copied, and issues, history and comments are public too). Changing it later is done on GitHub, since the App has no administration permission. Default repo name `sensume` (fall back to `iam-data` for existing data; the app's own source repo must not be named `sensume`, or forks collide with users' data repos; check that the name is free before creating).
  - **Do not close the source.** The app is a static bundle that every visitor downloads, so closing the repo does not stop edits, and a life log needs users to be able to check where their data goes. Control comes from (1) paid things running on a server of ours and (2) the licence (source-available such as FSL or BSL, to stop competing hosted copies; choose before launch; not legal advice).
  - **How a paid feature is controlled:** it must need our server. The server knows who the user is (the GitHub token is verified with `GET /user`, or a short session token from the Worker), looks up an **entitlement** (user or org, plan, seats, expiry) and answers only if it is active. Entitlements live in a small store next to the Worker (Cloudflare D1 or KV), written by the billing webhook (Stripe, or GitHub Marketplace `marketplace_purchase` events for the GitHub App). Reads of the user's own data never depend on it (fail open for reading; a lapsed plan only turns off the paid extras).
  - **Sync:** the basic sync (browser to the user's GitHub repo, offline queue, auto save, the index Action) stays free; it is GitHub doing the work. Paid sync = what needs a server: instant cross-device updates (push from a Durable Object or similar instead of polling), snapshots and backups stored outside the repo, conflict help, scheduled jobs. Without the server these simply do not exist, so there is nothing to bypass.
  - **Team features:** control at the organization level. The server checks that the caller is a member of the paying org (`GET /orgs/{org}/memberships/{user}` with the user's token) and that seats are free, then serves shared search across repos, shared AI, notifications, comments, audit log and SSO help. GitHub itself enforces who can read or write the data, so a UI in the browser (such as the permissions screen) that is skipped gives no access: it is a convenience, not the lock.
  - **Free forever:** reading and writing your own repo, signed out reading of public repos, the PWA, self-hosting. **Paid:** server-side extras, team features, white-label and support.
  - **Market survey (Dec 17, vendor pages and review sites):** Obsidian: app free, Sync $4/user/month, Publish $8/site/month, optional Commercial licence $50/user/year, Catalyst $25 once. Logseq: free, open source, early real-time sync for $5/month backers. Notesnook: free sync, paid storage from about $2/month. Standard Notes: free sync, $90 and $120 a year for rich notes, history and storage. Bear: $2.99/month. Notion: $10 and $20 per member/month, AI mostly on the $20 tier. Evernote: $99 and $249.99/year (capacity, devices, AI). Craft: $10/month, Team $6/member/month. Patterns: sync, publish, AI and per-seat teams are the paid items; nobody charges for privacy; some apps take optional supporter licences.
  - **What does NOT work for us (the model removes it):** *Publish* (the app is already the website, public repos are readable by anyone, and users can self-host on GitHub Pages at `username.github.io` or their own domain for free); *custom domain* (same, GitHub Pages does it free); *search* (GitHub's search, free); *sync and backup* (the data is a git repo on GitHub, with history); *teams and permissions* (a GitHub org already decides who can edit); *easy setup* (the click-through onboarding is part of the free product). Anything the browser does, or GitHub does, is free by design, and the source is open.
  - **What is left that costs real money or work:** (1) **AI** (search, summaries, "make sense of my year"): model usage per request, cannot be self-hosted for free; the clearest paid tier. (2) **Supporter licences and sponsorship** (Obsidian-style Catalyst and Commercial, GitHub Sponsors, Open Collective): voluntary, fits the open pitch. (3) **Paid support, onboarding and white-label for organizations**: companies pay for help, SSO set-up advice, custom branding, a hosted instance under their domain, not for features. (4) Small optional items: private share links for single private notes (needs a server-held token), analytics.
  - **Correction (Dec 17): in-app features can be paid on the hosted app without closing the source.** The owner prefers features inside the app over server features, and does not want closed source (kills trust, and does not stop a patched copy anyway). Mechanism: after payment a small Worker issues a **signed entitlement token** (plan, expiry, user or org id; private key only on our side); the hosted app verifies the signature in the browser with the public key and switches the premium features on, with no server call per feature and offline use; the token is refreshed at sign-in. Limits, accepted: anyone who forks, removes the check and hosts their own copy gets the features free (effort and upkeep are the price); the source-available licence (FSL or BSL) forbids selling a competing hosted copy but cannot stop private patched ones. Works best for substantial, ongoing features (power editing tools, extra views such as graph or timeline, templates, export formats, advanced search filters, AI hooks), not small unlocks. Open: which features go behind the token, the free/paid line, key management and rotation, how self-hosters buy a token.
  - **Decision (Dec 17): paid features are closed-source first-party plugins.** A plugin is a separate ES module, built and reviewed by us, loaded with `import()` only when the app presents a valid entitlement token to our plugin Worker (hosted app and self-hosters alike, so self-hosting can also be a sale). The app uses the open `Feature` contract (see the rewrite plan) as the plugin contract. **First-party plugins have the same capabilities as the core** (no sandbox); safety comes from the release process: (1) the app verifies a **signature** on the module with a public key built into the open core before running it; (2) the **signing key is not on the plugin server** (offline or in a protected CI job); (3) each core release **pins** the accepted plugin versions and hashes; (4) plugins are reviewed and built reproducibly from tagged commits, with the hash published in the changelog; (5) staged rollout plus a signed **revocation list** (kill switch); (6) CSP allows scripts only from our origin and the plugin origin; (7) few, locked, scanned dependencies; (8) disclose that the premium plugin is closed code with full app access (users who must audit everything use the free core). Not removed: a compromised signing key or build pipeline reaches all paying users, and a paying user can copy the downloaded file (signatures give integrity, not secrecy). A **sandbox** (iframe or Worker with a `postMessage` API, no token access) is only needed if third-party plugins are ever allowed. Build it when the first paid feature (probably AI) is ready; ship the core and the hosted free app first.
  - **Third-party plugins (decided in principle, Dec 17): allowed, but only reviewed by us and listed in our marketplace.** Review is one layer, not the guarantee (a reviewed plugin can ship a bad update, and reviewers miss obfuscated or delayed behaviour), so: (1) **we sign the exact build we reviewed**, and the app runs only files signed by us, so an author cannot swap code afterwards; (2) third-party plugins run in a **sandbox** (iframe or Worker) with a narrow `postMessage` API and a **permission manifest** (read docs, write docs, allowed network hosts) shown at install; the GitHub token is never given to them; (3) **every version is re-reviewed**, pinned by hash, and can be pulled everywhere with the signed revocation list; (4) verified publishers, visible review status, a report button, a removal policy; (5) network limited to declared hosts; (6) a security contact and a fast response process. Paid third-party plugins can go through our billing with a revenue share (the percentage is open). Costs: reviewers, support, abuse handling. **Stages:** core and hosted free app first; then first-party paid plugins (full capability); third-party plugins and the marketplace later.
  - **Accepted leakage (Dec 17):** every local-feature app has this problem (Sublime, Typora, Ulysses are licence-key or honour based; Obsidian and Logseq charge only for server-backed Sync/Publish; Joplin sells hosting, not features). Once a paying user has a plugin it runs locally and can be copied. We do not try to make piracy impossible; we make paying the easy, trusted path. Mitigations:
    - the plugin code is only delivered after a valid entitlement token, so non-payers never receive it;
    - tokens are short-lived and refreshed against the Worker, so a shared token dies quickly;
    - tokens are bound to the GitHub user ID;
    - keep some value server-side where it can be enforced (AI proxy, hosted services);
    - accept the rest, since most people who would pirate would not have paid.
  - **Candidate paid plugins (Dec 17):** value is polish and convenience, not access.
    - Appearance: premium theme packs, fonts and layouts, per-page themes (a public page can look different from private notes), theme editor with live preview. Themes are CSS and tokens, so they are the safest first third-party plugin type.
    - Convenience: templates (daily log, review, habit tracker), quick capture (shortcut, mobile share target), memory resurfacing ("this day last year"), saved searches and timeline view, import from Obsidian/Notion/Evernote, PDF/book export, calendar/heatmap/graph views.
    - Server-backed (cannot be copied): AI summaries and reflection, hosted reminders and email digests, shared theme/template gallery.
    - First paid pack: premium themes, templates, memory resurfacing. Reminders and AI come after the Worker and entitlements exist.
  - **Do not cap core structure (Dec 17):** no limits on the number of tags, subpages or notes. A cap cannot be enforced in open code that runs locally, the storage is the user's own repo (we pay nothing for it), and structure caps are the most disliked limit in note apps. If a cap is ever needed, apply it only to server-side resources (for example AI usage per month).
  - **Consequence:** hosting costs are tiny (static hosting plus one Worker on the free tier), so little revenue is needed to run it, but a business needs AI or organization services to bring in more. Decide the goal first: sustainable open project (sponsorship and supporter licences), or a business (AI plus organization services). Check the AI cost per user before setting a price.
  - Open: which billing (GitHub Marketplace is simplest for the App but takes a cut and needs a webhook endpoint; Stripe is more flexible), entitlement store, price points, how self-hosters buy a licence key for the server extras.
- GitHub Marketplace listing for the GitHub App; docs site, example data repo and a public changelog for the community.
- [ ] Pick a licence and the free/paid line before the public launch.

## 5a. Similar products that use a user's GitHub repo as the store (Dec 17)

Source: web search on Dec 17. Items marked (memory) are from general knowledge and are not verified. Pricing details were not checked and must be confirmed before we copy any of them.

| Product | What it does | Auth | Where it is similar to us | How it earns money |
|---|---|---|---|---|
| **Pages CMS** | Edits Markdown, data files and media in the user's repo; every save is one commit; drafts stay in the browser; shows a field-by-field conflict view. | A GitHub App, listed on the GitHub Marketplace. | Closest precedent: a commercial App that commits to the user's repo. Collaborators are invited by email and do not need a GitHub account; their saves go through the App. | Open source and self-hostable. Hosted Pro adds custom roles, granular permissions and cloud storage per repository. |
| **Decap CMS** (was Netlify CMS) | Git-based CMS; the user signs in with GitHub and edits content in the repo. | GitHub OAuth through an auth proxy; every user needs push access. | Same job as our Worker (token exchange). Does not support git-lfs on GitHub. | Free and open source. Decap Turbo is a hosted GitHub auth plus request proxy that shields the API rate limit. |
| **TinaCMS** | Saves and deletes content in a GitHub repo, through a database layer. | A personal access token for the self-hosted provider. | Same storage idea. | Hosted TinaCloud (memory: paid tiers). |
| **GitJournal** | Mobile-first Markdown notes stored in a Git repo of the user's choice (GitHub, GitLab, custom). | Git credentials. | Closest in audience: a personal notes app, with privacy and data portability as the pitch. | Open source (AGPL). Revenue model not checked. |
| **Obsidian GitHub sync plugins** (memory) | Community plugins that sync a vault to a repo. | The user's own token or a user-created App with device flow. | Same "your notes are in your repo" idea. | Free community plugins. Obsidian itself charges for its own Sync and Publish. |

**Confirmed against GitHub and the Marketplace (Dec 17)**

Repo facts come from the GitHub API. Marketplace facts come from the listing pages.

| Product | Confirmed | Money |
|---|---|---|
| Pages CMS | GitHub repo, MIT, about 4.4k stars; Marketplace App | Hosted Pro tier |
| Decap CMS | MIT, about 19.5k stars | Free; hosted Turbo proxy |
| TinaCMS | Apache-2.0, about 13.9k stars | Hosted cloud (memory) |
| GitJournal | AGPL-3.0, about 4.3k stars, last push May 2026 | Not checked |
| **Cerveau** | Marketplace App, by one developer, 422 installs. Plain-Markdown Zettelkasten notes in a Git repo with two-way sync, web editor with live preview. | Free |
| **NotesHub** | Marketplace App, verified publisher, 1,149 installs. Cross-platform Markdown notes with GitHub repos as notebooks, offline, auto-sync, collaborator invites, kanban boards, PDF export. | Free, every plan $0 |
| **GitBook** | Marketplace App, verified, 88,995 installs. Syncs Markdown with GitHub, rich-text editor, branches (change requests), PR previews, custom domains. | Free for users; paid team plans (memory) |
| **HackMD Hub** | Marketplace App, 30,397 installs. Real-time Markdown collaboration synced with GitHub, push and pull with merge UI. | Free personal tier; paid tiers (memory) |
| **Sveltia CMS** | Git-based CMS, MIT, GitHub/GitLab/Gitea/Forgejo backends, no server. Optional "Additions" add user management and real-time collaboration, free on Cloudflare. | Free, no plan to subscribe |

**NotesHub in detail (checked Dec 17, noteshub.app and its GitHub org)**
- It is not desktop-only. It has native apps for iOS, macOS, Android and Windows, Linux builds, and a free web app.
- It is closed source. Its public repo only hosts Linux releases (about 27 stars).
- It earns money from the native apps. Its FAQ answers "why pay for the native app if the web version is free?" with: native adds iCloud Drive support, system integration and better security, and the web version limits the size of Git/GitHub notebooks (over about 5 MB). So the Marketplace "Free" label hides the real price of the native apps. Exact prices were not checked.
- Native apps sign in with the GitHub device flow and talk to GitHub directly, with no backend. The web version has to send requests through its own CORS proxy and use the standard web flow, which calls its backend to get the token. Its FAQ tells privacy-minded users to prefer the native app.
- It also offers whiteboards (Excalidraw), Kanban, Mermaid and LaTeX, an ABC music notation player, and an AI agent skill for editing notes.
- **Web version:** https://noteshub.app/ . It is a Progressive Web App: local-first, offline-first, installable, free (the author said so on Hacker News, Oct 2024, 147 points).
- **Price:** one-time purchase per platform, no subscription. iOS/iPad/Mac/Vision $4.99 (App Store), Android about 400 INR or 4.59 EUR (Google Play), Windows about 21 CNY (Microsoft Store). No free trial (a reviewer asked for one). Users compare it to Obsidian Sync at about $50 a year.
- **Scale signals:** Android has 500+ downloads, 73 reviews, 5.0 stars; iOS has 40 ratings, 4.7 stars. That is small. It is one developer; he cannot be self-hosted, and one reviewer complained that support emails go unanswered.
- Why it matters to us:
  - It is the closest competitor: a Markdown notes app on the user's GitHub repo with a free web version.
  - Its web app has the same constraints as ours (CORS proxy, web token exchange), and it chose to be upfront about the privacy cost.
  - Its paid line is the native app, not features. That works for them because they ship native apps; we are a web app, so the equivalent for us would be an installable PWA or desktop wrapper, which is a later idea.
  - It shows that a long-running one-person project can survive on a free Marketplace listing plus paid native apps.

**Pages CMS pricing (from the pricing page, Dec 17)**
- Free, $0 forever: content editing, search, Git media, version history, API/MCP/AI setup allowances, basic collaborators.
- Pro, $24 per project per month billed yearly: everything in Free plus custom collaborator roles, branch permissions, collection/file/media permissions, cloud storage, higher API/MCP/AI allowances.
- Business, "soon" (waitlist): multiple client repositories, client branding, consolidated billing.
- Branch permissions (my reading, docs not read): limit which branches a custom role may save to, for example a client role that can only edit a drafts branch. It needs a service because collaborators without GitHub accounts commit through the App, so GitHub cannot enforce their rights. People with GitHub accounts already get this free from GitHub branch protection and repo or org roles.
- Meaning for us: the price is a team or agency price (per project), far above what a personal notes plan could ask. Charging for permissions only makes sense for people without GitHub accounts (clients, family, a shared life-log). A notes app for ordinary people should use simpler wording ("can edit", "can suggest changes") than "branch".

**How Sveltia CMS and Decap CMS fund themselves (sveltiacms.app support, FAQ and compare pages, GitHub discussion #762, Dec 17)**
- Sveltia CMS: one developer (Kohei Yoshino, Toronto). MIT licence, no paid service, no SaaS. Income is GitHub Sponsors (8 public sponsors per its own compare page; donations opened May 2026) plus the maintainer's own freelance consulting (paid migration, setup, customisation, support). Free support is community only, and free setup help is refused. It was first built for his freelance clients. It says its main monthly cost is a US$100 Claude subscription; hosting is free because it is not SaaS (GitHub, npm, UNPKG, Cloudflare Pages). A hosted version "may be considered" if demand exists. It reports 200+ showcase sites and users including a US government agency.
- Decap CMS (as described by Sveltia, a competitor, so read with care): funded by its maintainer company, the paid Decap Turbo hosting service, a EUR 60,000 public grant from Slovenia (target 150 Turbo subscribers in year one), and small sponsorship (3 GitHub sponsors, about $1.3k total on Open Collective). Sveltia claims Decap's roadmap lists three features, all for Turbo.
- Lesson for us: a free open project can stay alive with near-zero hosting cost, sponsors and paid consulting, but it is a one-person income, not a company. The paid hosted service (Turbo) shows the other route, and it has already led to the criticism that the open core is neglected for the paid part. We should decide in advance what always stays in the free core.

**What the new finds add**
- Personal note apps on the GitHub Marketplace already exist (Cerveau, NotesHub), and both are free. That is a warning: a free personal-notes app on the Marketplace has not produced a visible business here, and the listing install counts are small (hundreds to about a thousand).
- The big installs are team or documentation tools (GitBook about 89k, HackMD about 30k). Money is in team collaboration and documentation, not in personal notes.
- Sveltia CMS shows the same architecture as ours (static app, GitHub OAuth, a Cloudflare Worker for auth and collaboration) offered completely free, so free competitors with a similar setup exist.
- NotesHub shows a free app can still do offline use, kanban, PDF export and collaborator invites, so those features cannot be our paid line.
- Marketplace installs do not show revenue; none of these listings states how much they earn.

**Patterns across them**
- Storing content in the user's repo, with commits made by an App or OAuth token, is established and accepted. Pages CMS is a Marketplace-listed commercial App doing exactly this.
- Everyone keeps the core open and free, and charges for hosting, roles and permissions, hosted auth or proxy, and cloud storage. None charges for the storage itself.
- Almost all are CMS tools for developer content. Only GitJournal targets personal notes, so the ordinary-person life-log market is open, but also unproven.
- A hosted auth proxy is a product on its own (Decap Turbo), which confirms the Worker is worth having and could be a paid or free service.
- Acting for users while they are away (webhooks, scheduled jobs) exists in Pages CMS through its installation and webhooks, so the pattern is possible.

**What this means for us**
- The architecture is a known pattern, so the main risk is not "is it allowed" but "will ordinary people want it".
- Our money should come from the same places: convenience on top of free storage (hosted jobs, capture, AI, roles), not from storage or core structure.
- Team features can follow Pages CMS: roles and permissions for collaborators, with email invites as a paid extra.
- Our difference is the target user (everyone logging their life) and the plugin and theme marketplace.
- Still to do: read GitHub's Terms of Service, Acceptable Use Policies, API terms and Pages terms, and check the real prices of Pages CMS Pro, TinaCloud and Decap Turbo.

## 5b. Proposed profit model (Dec 17, proposal, not decided)

Based on the competitor review in 5a. The goal question below is still open and changes the order of work.

**Open goal question:** a sustainable open project (steps 1 to 3 are enough) or a business (step 5 is needed and should be planned earlier)?

**Steps, in order**
1. **Free and open core, near-zero running cost.** Static site plus one Worker on the free tier. No income pressure, so no pressure to build the wrong features.
2. **Supporter plan (low price, one-time preferred).** Premium theme and template pack, memory resurfacing. Sold as supporting the project plus polish. Expect few buyers and tiny cost. NotesHub sells native apps for a one-time $4 to $5 and users compare that favourably with Obsidian Sync at about $50 a year, so a small one-time price (or a cheap yearly option) fits what users expect from this kind of app. Subscription is reserved for steps 3 and 4, which have running costs.
3. **AI reflection, charged by usage.** The one feature with a real per-use cost, so the price is easy to justify, and it matches "sense to make sense". Opt-in, say exactly what is sent, check the cost per user before pricing.
4. **Services where we act for the user.** Capture by email or chat bot, scheduled review pages, hosted reminders. They cost us to run and cannot be copied. Put them in the AI plan or a higher tier. Needs the credential design (stored refresh token or installation token) written up first.
5. **Teams and organizations, only after we have users.** Use GitHub orgs for access and charge for the extras around them: roles, email invites for people without GitHub accounts, review workflow, audit history. This is where GitBook, HackMD and Pages CMS earn money. It is also the most competitive area.
6. **Marketplace revenue share, last.** Only matters once third-party plugins exist and people buy them.

**Do not charge for:** storage, publishing, search, sync, tags, subpages, notes (see "Do not cap core structure"), offline use, kanban, export (NotesHub gives these away).

**Honest expectation**
- Income will probably start small: a few supporters plus AI usage fees.
- Business-sized income likely needs the team route, which is a different audience from "everyone logs their life".
- Free Marketplace personal-notes apps have only hundreds to about a thousand installs, and none shows revenue.

## 6. Security gate before multi-tenant hosting

The rewrite plan **trusts doc HTML** (`markdown/render.ts` uses `html: true` and `pages/doc-view.ts` inserts it with `unsafeHtml`, so event-handler attributes such as `onerror` run on the app origin). The run button of js code blocks is already sandboxed (`script-run.ts`: iframe `sandbox="allow-scripts"`, opaque origin; checked Dec 18), so the open gap is the doc HTML itself. This is fine when the author controls all docs. On a shared hosted origin, opening someone else's repo could run their code next to other users' tokens. Before opening the hosted app to arbitrary repos, do one of:
- sanitize the HTML,
- sandbox script run on a separate origin,
- serve each tenant from its own subdomain.

Also review token storage (refresh tokens in particular) and the Worker's `ALLOWED_ORIGINS`.

## 7. Where we stopped, and what to do next (Dec 16)

**Done in code (nothing committed; 486 tests pass, `tsc` clean):** refresh-token support in the Worker (`src/oauth/proxy.ts`), the client (`github/auth.ts`, `github/repository.ts`, `oauth/login.ts`, `oauth/session.ts`, `pages/me.ts`) and the test scripts `scripts/app-setup.ts` (registers a throwaway App through the manifest flow, installs, signs in, runs the checks) and `scripts/check-app-token.ts`. GitHub App behaviour is verified against real GitHub (section 2).

**Product name (open, decide before registering the permanent App).** The App name and slug are public (shown on GitHub's authorize screen, install links, Marketplace) and the slug changes if the App is renamed, and the Worker URL, domain and template repo follow it. "iam" is a poor public name: it means identity and access management, so search, the App name and domains are crowded and it sounds like a security product. The idea behind the product: log your life, remember what matters, and make sense of it ("sense to make sense"; Latin *sensus* means both feeling and meaning).
- Checked Dec 16: plain and combined words (`sensus`, `sensible`, `sensemaker`, `makesense`, `sentia`, ...) are all taken as GitHub accounts, and a GitHub App cannot share its name with an existing user or org. Of 47 coined variants only these were free as GitHub accounts: `sensari`, `sensyl`, `sensevo`, `sensala`, `sensume`, `sensoulo`, `sensano`, `senseia`, `sennsa`, `sensitu`, `sensonia`, `sensuva`.
- Domains (registry RDAP, direct, controls checked): **`sensume` is free as `.com`, `.io` and `.ai`**; `sensano`, `sensevo`, `sensonia`, `sensyl` are free only as `.io` and `.ai`; `sensari` is taken on all three.
- **Chosen first (Dec 16): `sensume`.** Meaning: sense + résumé + me (a living résumé of your own life), from *sensus*. Intended pronunciation **sen-SYOOM** (stress on the second syllable, like *assume*; "sen-SOOM" in US English is fine).
  - **The owner's own reading (Dec 17): sense + u (you) + me.** "Feel the world (you) and feel yourself, deeply." Outward and inward in one word: *sense* the world and the people around you (u), and sense yourself (me). It sits next to the résumé reading above, so the name carries two ideas: a living résumé of your life, and a habit of sensing the world and yourself. Use this reading in the tagline, onboarding and the about page.
  - **Decision (Dec 17): `sensume` is the product name.** `sensevo` stays only as a fallback if the trademark or sound checks fail.
  - Checks done: free as GitHub account, npm, PyPI, and `.com` / `.io` / `.ai` (registry RDAP); web search finds no product with this exact name. Nearest name: **Sensum**, a Belfast emotion-AI company in liquidation since 2021 (different business). No dictionary or slang meaning in the main languages searched; the root *sensus* reads as "sense" in Romance languages. Possible faint echo of "sensual".
  - Not done: trademark search (software classes), a native-speaker check of how it sounds in the languages of the first users, and a registrar check that the names are not reserved or premium.
- **Considering (second choice): `sensevo`** (sense + *evo*, growth). Free as GitHub account, npm, PyPI, `.io` and `.ai`; `.com` is taken. Conflicts: an IT-services firm at `sensevo.eu` (Hungary), a Hong Kong company incorporated Nov 2026, and a dissolved UK IT firm that used `sensevo.com`. Keep as a fallback if `sensume` fails the trademark or sound checks.
- "Free" means not registered: it may be reserved or a premium name, so confirm at a registrar. The DNS lookups of this machine answer for any name and cannot be used; use RDAP.
- Order: choose the name; register the domain(s) and the GitHub account or org; then the permanent App and the Worker under that name. Keep the internal names (`iam-data`, `iam.*` storage keys, code) until then, and rename once with a migration that reads both.

**Next: deploy the Worker and make it work.** The checklist (name and domain status, hosted origin, permanent App, `wrangler` steps, `config.json`, the sign-in and refresh checks) moved to [deployment-plan.md](./deployment-plan.md), section 2. It is the one piece never run against GitHub, and it blocks the hosted cutover and the App sign-in.

**Cleanup by hand (leftovers of the tests):** Apps `iam-test-a7da` and `iam-test-897c` at github.com/settings/apps; repos `metasong/iam-app-check-a7da` and `metasong/iam-app-check-897c` (the `gh` token lacks `delete_repo`); **do not delete the git-ignored `.env.app.local` any more: since Dec 17 it holds the secret of the permanent `sensume` App** (back it up somewhere safe, it cannot be shown again; a new secret can be generated in the App settings). The leftover repo `sensume/iam-test` is the test repo for the permanent App; the failed `--create` run made no repo. Also the access and refresh tokens printed in terminal output of the test runs are dead or belong to the test Apps.

**Before commit:** run `npm run typecheck`, `npx vitest run`, review `git status`.

## 8. Order of work

Revised Dec 16:

1. Hosted by us, for the signed-in user's own repo only: PAT plus the Worker deployed, then the cutover from the Angular app.
2. Auth via a GitHub App with refresh tokens (register before or after 5 Jan 2027, expiring tokens either way), keeping PAT. Test it with a real App first (labels, issue and code search, repo creation, refresh, install check).
3. Security gate (section 6) before any other user's repo opens on the hosted origin: sanitize, or open foreign repos in a no-script mode. Treat as a launch blocker, and note it protects the refresh tokens stored in the browser.
4. Pick the licence, then the self-host template using the reusable workflow plus Dependabot. Skip `version.json`, the banner and the cron fallback until asked for.
5. Provider interface and GitLab only on real demand; first decide docs as files versus issues.
6. Team and paid features.
