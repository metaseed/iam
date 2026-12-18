# Sign-in proxy (Cloudflare Worker)

> **Status: built, not deployed, postponed.** The app is token-only until this is set up. Decisions and what is left
> (GitHub App install check, repository creation, token expiry): `../doc/rewrite-with-std-ui-plan.md`, "POSTPONED (Dec 8)".

"Sign in with GitHub" needs a server for one step: swapping the one-time code for a token needs the app's client
secret, and GitHub's token endpoint has no CORS headers, so the browser cannot call it. This Worker does only that step.
It stores nothing and logs nothing; the logic is `src/oauth/proxy.ts` (tests in `src/oauth/proxy.test.ts`).

## Setup (once)

1. **GitHub app.** GitHub, Settings, Developer settings, either:
   - *OAuth Apps, New*: simple; the app asks for a scope (`public_repo` for a public data repo, `repo` for a private
     one) and the token can write to every repo that scope covers; or
   - *GitHub Apps, New*: narrower (only repositories where the user installs it; permissions Contents and Issues:
     read and write, plus Repository creation to let the app create the data repo); leave "Expire user authorization
     tokens" **on** (the default; the app refreshes tokens through this Worker), and tell users to install the app
     on their data repo.
   Callback URL: `https://<your site>/me` (and `http://localhost:5180/me` for development; a GitHub App takes several
   callback URLs, an OAuth App one). Copy the client id and create a client secret.
2. **Deploy the Worker** (needs a free Cloudflare account):
   ```
   cd workspaces/iam-next/worker
   # edit ALLOWED_ORIGINS in wrangler.toml: the origins of the app, e.g. https://iam.example.com
   npx wrangler login
   npx wrangler secret put CLIENT_ID
   npx wrangler secret put CLIENT_SECRET
   npx wrangler deploy
   ```
   Wrangler prints the Worker URL, e.g. `https://sensume-login.<account>.workers.dev` (the name comes from `name` in `wrangler.toml`).
3. **Tell the app.** In `public/config.json` add (the secret never goes here):
   ```json
   "oauth": { "clientId": "<client id>", "proxyUrl": "https://sensume-login.<account>.workers.dev", "scope": "public_repo" }
   ```
   The Me page then shows "Sign in with GitHub". Without `oauth` it shows only the token form.

## Check

`curl -i -X POST <worker url> -H "Origin: <allowed origin>" -H "Content-Type: application/json" -d '{"code":"x"}'`
answers `400` with `bad_verification_code` (GitHub refused the fake code, so the secret and the id work), and the same
call with another `Origin` answers `403`.
