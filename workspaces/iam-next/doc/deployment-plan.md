# Plan: Deployment

Status: proposal and checklist (Dec 18). Split out of [release-and-distribution-plan.md](./release-and-distribution-plan.md) (sections 4 and 7), which keeps the decisions on auth, sources, pricing and naming. Related: [rewrite-with-std-ui-plan.md](./rewrite-with-std-ui-plan.md) (Phase 7, cutover), [index-action.md](./index-action.md), `worker/README.md`.

## 1. What gets deployed

| Piece | What it is | Where | State |
|---|---|---|---|
| Hosted app | The static SPA, one URL and one version for everybody | Origin not decided (GitHub Pages, Cloudflare Pages or other) | Builds locally; not deployed |
| Token-exchange Worker | `src/oauth/proxy.ts` and `worker/`: swaps the sign-in code (or a refresh token) for tokens; holds the client secret; stores and logs nothing | Cloudflare Workers | Code and tests done; **never deployed or run against GitHub** |
| Domain | `sensume.com` | Cloudflare Registrar | Registered Dec 16 |
| GitHub App | Permanent App `sensume`, owned by the org `sensume`, public | github.com | Registered; secret in the git-ignored `.env.app.local` |
| Index Action | `build-index.yml` builds `index.json` shards in each data repo | The user's data repo | Exists |
| Self-host template | Template repo whose workflow deploys a versioned release | GitHub | Not built |

Decision recap (details in the release plan, section 1): one hosted instance is the front door; self-host is the second option; the GitHub App is for sign-in and permissions only, not for delivering the app.

## 2. Hosted deploy checklist

**Status (Dec 18): the Worker is deployed.** `sensume-login` on the custom domain **`https://auth.sensume.com`** (route in `worker/wrangler.toml`; Cloudflare created the DNS record), `ALLOWED_ORIGINS` = `http://localhost:5180` only, secrets `CLIENT_ID` and `CLIENT_SECRET` set from `.env.app.local`. Account workers.dev subdomain registered: `sensume` (one per account; fallback address `sensume-login.sensume.workers.dev`, its TLS handshake failed in the first minutes, recheck). Checked with curl: a fake code gives `400 bad_verification_code`, a fake refresh token `400 bad_refresh_token` (GitHub accepted the id and secret), another origin gives `403 origin_not_allowed`, the CORS preflight gives `204`. `public/config.json` now has `oauth: { clientId, proxyUrl }`. **Verified in the browser (Dec 18, `localhost:5180`, IDE browser):** (1) "Sign in with GitHub" goes to GitHub, comes back with the code, and the app exchanges it through `auth.sensume.com`; the stored credentials hold a `ghu_` access token (about 480 minutes), a `ghr_` refresh token (about 182 days) and the user name. (2) **Refresh:** with `expiresAt` set 5 s ahead, loading home refreshed through the Worker; both tokens changed, the new expiry was 480 minutes, and 50 doc cards loaded. (3) **401 retry:** with an invalid access token and a far expiry, loading home got a 401, the app refreshed and retried; the refresh token rotated and the 50 cards loaded with no notice. (4) **Write (Dec 18):** the App is installed on the org `sensume`; with the signed-in `ghu_` token, in the page, on `sensume/sensume`: label create and delete, file create and delete (Contents), issue create and close all succeeded (201/204/200). Left behind: closed issue #18 (the app reuses closed issues). **Still to do:** the "sign in again" prompt for a dead refresh token; the two-tabs refresh race; then add the hosted origin to `ALLOWED_ORIGINS` and the App callback once it exists. Note: the App is installed on `metasong` for `iam-test` only, and `iam-data` reads worked anyway (public repo); writes to `iam-data` need the App installed on it.
Notes from the deploy: run wrangler from a folder outside the app (`npx wrangler` switches to the app root and tries to auto-configure it as a Vite site; I installed it in a temp folder: `npm i wrangler@4` in an empty folder, then `<that folder>\node_modules\.bin\wrangler deploy` from `worker/`). On this Windows machine `curl` needs `--ssl-no-revoke` (the certificate revocation check fails on this network; the certificate itself is still verified).

**Deploy the Worker and make it work** (it is the one piece never run against GitHub; it blocks the hosted cutover and the App sign-in):
0. Name: `sensume` chosen first (see above). **Decision (Dec 16): register only `sensume.com`, at Cloudflare Registrar** (at-cost: about $11.17 a year, same on renewal; Cloudflare also hosts the Worker). Skip `.io` (about $32 first year, $50 renewal; its long-term future is uncertain) and `.ai` (about $80 a year) unless a competitor shows up. Avoid GoDaddy (renewals about double). Prices of Dec 2026, confirm at checkout. **GitHub org `sensume` created (Dec 16, free plan; `metasong` is admin).** **`sensume.com` registered at Cloudflare (Dec 16, 2026; checked in the registry: expires 16 Dec 2027, Cloudflare nameservers, transfer lock on).** To do: after the Chase card is replaced (it expires 12/26), update the payment method in Cloudflare before the Dec 2027 renewal, and confirm the ICANN verification email within about 15 days (Dec 31). Next: register the permanent App under the org with `node scripts/app-setup.ts --org sensume --name sensume [--callback <hosted origin>/me]` (the script can run the checks against `metasong/iam-test` after sign-in; the install step then needs the App installed on the account that owns the test repo, so for a clean test use a repo under `sensume`).
1. Decide: the hosted origin (GitHub Pages, Cloudflare Pages, other; needed for the Worker's `ALLOWED_ORIGINS` and the App callback URL). If undecided, start with `http://localhost:5180` only. Which account owns the permanent App (`metasong` or an org).
2. Register the permanent GitHub App (manifest script can do it; callback `http://localhost:5180/me` plus the hosted origin; Contents and Issues write, Metadata read, `repository_creation:write`; expiring tokens on). Keep the client id and secret out of git.
3. Worker: check `wrangler` is installed, `wrangler login`, `wrangler secret put CLIENT_ID` and `CLIENT_SECRET`, set `ALLOWED_ORIGINS`, `wrangler deploy` (see `worker/README.md`).
4. Add `oauth: { clientId, proxyUrl }` to `public/config.json`.
5. Sign in on `http://localhost:5180/me`, then check: the login works through the Worker, a write (save a doc on `iam-test`) works, forcing an expiry (edit `expiresAt` in localStorage `iam.github.credentials`) refreshes, and a 401 retry works.
6. Then: add a file write (Contents write) to `check-app-token.ts`; a "sign in again" prompt when the refresh token is dead; the two-tabs refresh race (see the client work item).

## 3. Self-host and upgrades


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

## 3b. Controls we can add to the Worker later (Dec 18)

The Worker is the only server in the sign-in path. Today (`src/oauth/proxy.ts`) it has an exact-match `ALLOWED_ORIGINS`, `POST` only, size limits on the code and token fields, returns only the token fields the app needs, and stores and logs nothing.

**Limit:** after the Worker hands over a token, the browser talks to GitHub directly. The Worker cannot see or block those calls, and it cannot decide which repos a user can read or write (GitHub decides, from the App's permissions and installation). Proxying every GitHub call would change that, but it would make us a backend; avoid it.

Controls, cheapest first:

1. **Abuse protection.** Per-IP rate limits (Cloudflare rate limiting), a body size cap, optionally Turnstile on sign-in. No user data needed.
2. **Know who signed in.** After the exchange, call `GET /user` with the new token to get the GitHub user ID (store nothing unless we decide to). Unlocks a block list, a closed-beta allow list, per-user rate limits and simple counts.
3. **Entitlements.** Look the user or org up in a small store (D1 or KV) and return a short-lived signed entitlement token with the sign-in response (see the release plan, section 5). Reading the user's own data never depends on it.
4. **Organization control.** Check `GET /orgs/{org}/memberships/{user}` and seat counts for team plans. GitHub still enforces who can read or write the data.
5. **Safer refresh tokens (a partial gain).** Today the browser holds the refresh token (6 months), so a script that runs in a doc could steal it (the security gate, release plan section 6). Option: the Worker keeps the refresh token in an `HttpOnly` cookie on our own domain (for example `auth.sensume.com`), so page code never reads it, and the app asks the Worker for a fresh 8-hour token. Needs a custom domain on the same site as the app, and makes the Worker a session service instead of a stateless proxy.
   - **Limit:** script running on the app's own origin can still call the Worker (with the cookie) and get a fresh 8-hour access token, so it can use the session while the page is open. The cookie stops the theft of the 6-month token and its use from elsewhere; it does not stop the script itself.
   - **What really closes it:** no untrusted script on the app origin (release plan section 6). A sandboxed frame has a different `Origin`, so the Worker refuses it, and it cannot send the app's cookie.
   - **Where we are (checked in the code, Dec 18):** the **run button of js code blocks is already sandboxed**: `features/doc/code/run/script-run.ts` runs all blocks of a doc in one hidden iframe with `sandbox="allow-scripts"` and no `allow-same-origin`, so it has an opaque origin and no access to the app's DOM, storage, cookies or the GitHub token; code and output travel by `postMessage`. **Still open:** the doc's own HTML. `markdown/render.ts` uses `new MarkdownIt({ html: true })` and `pages/doc-view.ts` inserts the result with `unsafeHtml` into the app page, so raw HTML in a doc (for example an `<img onerror=...>` or an `<svg onload=...>`) runs with the app's origin and can read `localStorage` and call the Worker. `<script>` tags set through `innerHTML` do not run, but event-handler attributes do. So the remaining gap is the raw HTML, not the run button. Fix: sanitize the HTML (allow list), or render docs from other people's repos in a sandboxed frame. Not tested in a browser yet; check with a doc that contains an `onerror` image before relying on this.
   - **Worker-side limits:** `SameSite=Strict` and `Secure` cookie, exact-origin check, rate limit per session, and refresh-token rotation (an attacker using a copy makes the real user's next refresh fail, which signals the theft).
6. **Sign-out and revocation.** An endpoint that revokes the token at GitHub (`DELETE /applications/{client_id}/token`) so "sign out everywhere" works. A kill switch the app checks at start: a minimum client version and a signed plugin revocation list.
7. **Secret hygiene.** Rotate the client secret without downtime, and use separate GitHub Apps per environment.
   - **Rotation needs no Worker change.** A GitHub App can hold more than one client secret at once (two, from memory; confirm in the App settings page). GitHub accepts any valid one at the token endpoint, and the Worker uses one at a time (`CLIENT_SECRET`). Steps: (1) generate secret 2 in the App settings (secret 1 still works); (2) `wrangler secret put CLIENT_SECRET` with secret 2 and deploy; (3) test a sign-in and a refresh; (4) delete secret 1 in GitHub. If secret 1 leaked, do steps 1 to 4 quickly. Only the exchange stops accepting the old secret; user tokens already issued stay valid until they expire (8 hours) or are revoked.
   - **Separate Apps per environment.** Today one App (`sensume`) has `localhost` callbacks next to the future hosted one. Before launch, split: a **production** App whose callbacks are only the real origin, and a **dev** App with the `localhost` callbacks (and its own Worker or its own secrets). A leaked dev secret then cannot sign anyone in to production, and the production Worker's `ALLOWED_ORIGINS` has no `localhost`.
   - **Self-hosters** use their own App and Worker: a client secret is private to whoever owns the App, so ours cannot be shared. Our Worker serves only our origins (`ALLOWED_ORIGINS`), and the self-host template documents how to register an App and deploy `worker/`.
   - **Hygiene:** secrets only in Cloudflare (`wrangler secret put`) and in the git-ignored `.env.app.local`; never in `wrangler.toml`, the repo, chat or logs; a note of the rotation date; and a calendar reminder to rotate (for example once a year).
8. **Background jobs** (hosted reminders, capture by email, scheduled pages). These need a stored credential per user (encrypted refresh token or installation tokens). A large privacy and security step; write a separate design first.

**Suggested order:** 1 and 2 (cheap, no stored data), then 5 (tied to the launch blocker), then 3 and 4 when the paid plan starts, and 8 last.

**Open or private? (Dec 18)** Closing the sign-in code adds little security and costs trust:
- Client-side auth code (`login.ts`, `auth.ts`, token handling) runs in every visitor's browser, so it cannot be hidden. The Worker source is never sent to visitors anyway; what protects it is the client secret, kept as a Worker secret and never in git.
- Hiding code does not fix a design weakness (script that can use the session). Secrets, short-lived tokens, origin checks, sandboxing and revocation do.
- A small proxy that stores nothing is something users and reviewers can verify, which supports the privacy pitch. Self-hosters also need it to run their own sign-in.
- Split:
  - **Open:** the browser app and the basic token-exchange proxy (`src/oauth/proxy.ts`, `worker/`).
  - **Private repo:** the paid server logic (entitlements, billing webhooks, token and plugin signing, anti-abuse thresholds) once items 3 and later exist. Keys and client secrets live in Cloudflare secrets, never in either repo.
  - The plugin signing key stays off the plugin server (release plan, section 5).

## 4. Open items and blockers

- **Hosted origin:** not chosen. It is needed for the Worker's `ALLOWED_ORIGINS` and the App callback URL. Until then, `http://localhost:5180` only. Hosting the app on Cloudflare Pages (same account as the domain and the Worker) is the natural pick; GitHub's terms say Pages is not meant for running a commercial service (from memory, not re-read, check before choosing GitHub Pages for the paid product).
- **Security gate (launch blocker):** do not open the hosted origin to arbitrary repos until the doc HTML and script run problem is solved. See the release plan, section 6.
- **Cutover:** the move from the Angular app to this one is Phase 7 of the rewrite plan.
- **Release pipeline:** tag, build, publish artifact, deploy hosted, bump the template (the first item under section 3).
- **std-ui:** how it is consumed for release is an open item in the rewrite plan, and the artifact build depends on it.
- **Secrets:** the Worker's `CLIENT_ID` and `CLIENT_SECRET` go in with `wrangler secret put`, never in git. Back up `.env.app.local`; the secret cannot be shown again (a new one can be generated in the App settings).
- **Payment method:** update the card in Cloudflare before the Dec 2027 renewal (the current card expires 12/26) and confirm the ICANN verification email by about 31 Dec 2026.
