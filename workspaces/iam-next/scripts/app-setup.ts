// One-shot test harness for a GitHub App, driven by the browser.
//
//   node scripts/app-setup.ts [owner/repo] [--org <org>] [--name <app-name>] [--callback <url>] [--existing]
//   (repo default metasong/iam-test; the repo is only used for the checks after sign-in)
//
// 1. Serves a local page that posts an App manifest to GitHub (you log in and click "Create").
// 2. Converts the manifest code into the App's credentials (kept in .env.app.local, git-ignored).
// 3. Sends you to the install page (pick "Only select repositories" -> the data repo).
//    GitHub then redirects to /callback with a sign-in code (request_oauth_on_install).
// 4. Exchanges the code for a user token (expiring, with refresh token) and runs
//    check-app-token.ts: read checks, --write, --create, then --refresh.
// Nothing is deleted at the end except the test label; remove the App and the test repo by hand.

import { createServer } from 'node:http';
import { spawnSync, exec } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

// Options: --org <org>        register the App under an organization (you must be an owner)
//          --name <app-name>  App name (default iam-test-<random>); it also becomes the slug
//          --callback <url>   an extra sign-in callback URL (repeatable), e.g. the hosted origin + /me
const argv = process.argv.slice(2);
const opt = (name: string) => argv.flatMap((a, i) => (a === name && argv[i + 1] ? [argv[i + 1]!] : []));
const org = opt('--org')[0];
const repo = argv.find(a => /^[\w.-]+\/[\w.-]+$/.test(a)) ?? 'metasong/iam-test';
const PORT = 5199;
const origin = `http://localhost:${PORT}`;
const state = randomBytes(8).toString('hex');
const suffix = randomBytes(2).toString('hex');
const newAppUrl = org ? `https://github.com/organizations/${org}/settings/apps/new` : 'https://github.com/settings/apps/new';

const manifest = {
  name: opt('--name')[0] ?? `iam-test-${suffix}`,
  url: 'https://github.com/metaseed/iam',
  redirect_url: `${origin}/created`,
  callback_urls: [`${origin}/callback`, ...opt('--callback')],
  request_oauth_on_install: true,
  public: false,
  default_permissions: {
    contents: 'write',
    issues: 'write',
    metadata: 'read',
    repository_creation: 'write',
  },
  default_events: [],
};

const open = (url: string) => exec(`start "" "${url}"`);
const page = (body: string) => `<!doctype html><meta charset=utf-8><body style="font:16px system-ui;padding:2rem">${body}`;

let creds: { slug: string; client_id: string; client_secret: string; id: number } | undefined;

// --existing: do not register a new App; reuse the one in .env.app.local (install or re-install it, sign in, run the checks).
const existing = argv.includes('--existing');
if (existing) {
  const env = Object.fromEntries(readFileSync('.env.app.local', 'utf8').split(/\r?\n/).filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
  creds = { slug: env.GH_APP_SLUG!, client_id: env.GH_CLIENT_ID!, client_secret: env.GH_CLIENT_SECRET!, id: 0 };
}

async function exchangeCode(code: string) {
  const res = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { accept: 'application/json', 'content-type': 'application/json' },
    body: JSON.stringify({ client_id: creds!.client_id, client_secret: creds!.client_secret, code, redirect_uri: `${origin}/callback` }),
  });
  return (await res.json()) as any;
}

function run(args: string[], env: Record<string, string>) {
  console.log(`\n$ node scripts/check-app-token.ts ${args.join(' ')}`);
  return spawnSync(process.execPath, ['scripts/check-app-token.ts', ...args], { stdio: 'inherit', env: { ...process.env, ...env } }).status;
}

const done = new Promise<void>((resolve, reject) => {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, origin);
    try {
      if (url.pathname === '/' && existing) {
        res.statusCode = 302;
        res.setHeader('location', `https://github.com/apps/${creds!.slug}/installations/new`);
        res.end();
        console.log(`Waiting for you to install ${creds!.slug} on ${repo} ...`);
      } else if (url.pathname === '/') {
        res.setHeader('content-type', 'text/html');
        const m = JSON.stringify(manifest).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
        res.end(page(`Sending the App manifest to GitHub...<form id=f method=post action="${newAppUrl}?state=${state}"><input type=hidden name=manifest value="${m}"></form><script>f.submit()</script>`));
      } else if (url.pathname === '/created') {
        if (url.searchParams.get('state') !== state) throw new Error('state mismatch');
        const r = await fetch(`https://api.github.com/app-manifests/${url.searchParams.get('code')}/conversions`, {
          method: 'POST',
          headers: { accept: 'application/vnd.github+json' },
        });
        const j = (await r.json()) as any;
        if (!r.ok) throw new Error(`manifest conversion failed: ${r.status} ${j.message}`);
        creds = { slug: j.slug, client_id: j.client_id, client_secret: j.client_secret, id: j.id };
        writeFileSync('.env.app.local', `GH_APP_SLUG=${j.slug}\nGH_CLIENT_ID=${j.client_id}\nGH_CLIENT_SECRET=${j.client_secret}\n`);
        console.log(`App created: ${j.slug} (id ${j.id}); granted permissions: ${JSON.stringify(j.permissions)}`);
        res.statusCode = 302;
        res.setHeader('location', `https://github.com/apps/${j.slug}/installations/new`);
        res.end();
        console.log(`Waiting for you to install it on ${repo} ("Only select repositories")...`);
      } else if (url.pathname === '/callback') {
        const code = url.searchParams.get('code');
        if (!code || !creds) throw new Error('no code or app');
        res.setHeader('content-type', 'text/html');
        res.end(page('Signed in. You can close this tab; results are in the terminal.'));
        const t = await exchangeCode(code);
        if (!t.access_token) throw new Error(`token exchange failed: ${JSON.stringify(t)}`);
        console.log(`Token ok: prefix ${String(t.access_token).slice(0, 4)}, expires_in=${t.expires_in}, refresh=${t.refresh_token ? 'yes' : 'NO'}`);
        const env = { GH_TOKEN: t.access_token };
        run([repo], env);
        run([repo, '--write'], env);
        run([repo, '--create', `iam-app-check-${suffix}`], env);
        if (t.refresh_token) {
          run(['--refresh'], { GH_REFRESH_TOKEN: t.refresh_token, GH_CLIENT_ID: creds.client_id, GH_CLIENT_SECRET: creds.client_secret });
        }
        server.close();
        resolve();
      } else {
        res.statusCode = 404;
        res.end();
      }
    } catch (e) {
      res.statusCode = 500;
      res.end(page(`Error: ${(e as Error).message}`));
      server.close();
      reject(e);
    }
  });
  server.listen(PORT, () => {
    console.log(`Opening ${origin} ... log in to GitHub and click "Create GitHub App".`);
    open(origin);
  });
});

await done;
console.log(`\nDone. Clean up by hand: delete the App ${creds?.slug} (github.com/settings/apps) and the repo iam-app-check-${suffix}.`);
