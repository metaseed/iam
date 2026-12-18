// Checks what a GitHub App user token (ghu_...) can do against IAM's calls.
//
//   GH_TOKEN=ghu_... node scripts/check-app-token.ts <owner/repo> [--write] [--create <new-repo-name>]
//
// Default is GET only. Options:
//   --write            creates and deletes a label `iam-check` on <owner/repo> (needs Issues write).
//   --create <name>    creates a PRIVATE repo <name> under the signed-in user (needs
//                      repository_creation:write). It is NOT deleted (the App has no delete
//                      permission); remove it by hand.
//   Refresh test (rotates the tokens: the old pair stops working, the new pair is printed):
//   GH_REFRESH_TOKEN=ghr_... GH_CLIENT_ID=... GH_CLIENT_SECRET=... node scripts/check-app-token.ts --refresh
//
// Node 22.18+ runs the .ts as is.

export {};

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const repo = args.find(a => /^[\w.-]+\/[\w.-]+$/.test(a));
const createName = args[args.indexOf('--create') + 1];
const token = process.env.GH_TOKEN;

const API = 'https://api.github.com';
let failed = 0;

async function call(label: string, method: string, url: string, body?: unknown, auth = token) {
  try {
    const res = await fetch(url.startsWith('http') ? url : API + url, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(auth ? { authorization: `Bearer ${auth}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json: any;
    try { json = JSON.parse(text); } catch { json = text; }
    const ok = res.ok;
    if (!ok) failed++;
    const note = ok ? '' : ` ${json?.message ?? text.slice(0, 120)}`;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}  [${method} ${res.status}]${note}`);
    return { ok, status: res.status, json };
  } catch (e) {
    failed++;
    console.log(`FAIL  ${label}  network: ${(e as Error).message}`);
    return { ok: false, status: 0, json: undefined as any };
  }
}

if (flag('--refresh')) {
  const { GH_REFRESH_TOKEN: rt, GH_CLIENT_ID: id, GH_CLIENT_SECRET: secret } = process.env;
  if (!rt || !id || !secret) throw new Error('Set GH_REFRESH_TOKEN, GH_CLIENT_ID and GH_CLIENT_SECRET');
  const q = new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'refresh_token', refresh_token: rt });
  const r = await call('refresh token', 'POST', `https://github.com/login/oauth/access_token?${q}`);
  // GitHub answers 200 with an `error` field on failure
  if (r.json?.error) { failed++; console.log(`FAIL  refresh: ${r.json.error} ${r.json.error_description ?? ''}`); }
  else console.log(`      expires_in=${r.json.expires_in}s, refresh_expires_in=${r.json.refresh_token_expires_in}s\n      NEW access_token=${r.json.access_token}\n      NEW refresh_token=${r.json.refresh_token}  (save it: the old one is dead)`);
  process.exit(failed ? 1 : 0);
}

if (!token) throw new Error('Set GH_TOKEN to a GitHub App user token (ghu_...)');

const me = await call('GET /user', 'GET', '/user');
console.log(`      signed in as ${me.json?.login}`);

const inst = await call('list installations', 'GET', '/user/installations');
for (const i of inst.json?.installations ?? []) {
  const r = await call(`repos of installation ${i.id} (${i.account?.login}, ${i.repository_selection})`, 'GET', `/user/installations/${i.id}/repositories?per_page=100`);
  console.log(`      ${r.json?.total_count} repos, first: ${(r.json?.repositories ?? []).slice(0, 5).map((x: any) => x.full_name).join(', ') || '(none)'}`);
}

if (repo) {
  await call('read repo', 'GET', `/repos/${repo}`);
  await call('list labels', 'GET', `/repos/${repo}/labels?per_page=5`);
  await call('list issues', 'GET', `/repos/${repo}/issues?state=all&per_page=5`);
  await call('read contents', 'GET', `/repos/${repo}/contents/`);
  await call('search issues', 'GET', `/search/issues?q=${encodeURIComponent(`repo:${repo} is:issue`)}&per_page=1`);
  const code = await call('search code', 'GET', `/search/code?q=${encodeURIComponent(`repo:${repo} the`)}&per_page=1`);
  if (code.ok) console.log(`      code search total_count=${code.json?.total_count}`);
  await call('search labels', 'GET', `/search/labels?repository_id=${(await call('repo id', 'GET', `/repos/${repo}`)).json?.id}&q=a`);

  if (flag('--write')) {
    const made = await call('create label', 'POST', `/repos/${repo}/labels`, { name: 'iam-check', color: 'cccccc' });
    if (made.ok) await call('delete label', 'DELETE', `/repos/${repo}/labels/iam-check`);
  }
}

if (flag('--create') && createName) {
  const r = await call(`create private repo ${createName}`, 'POST', '/user/repos', { name: createName, private: true, auto_init: true });
  if (r.ok) {
    console.log(`      created ${r.json.full_name}. Not deleted: remove it by hand.`);
    // Key question for onboarding: does the existing installation cover the new repo?
    await call('new repo readable with this token (contents)', 'GET', `/repos/${r.json.full_name}/contents/`);
    const list = await call('installations after create', 'GET', '/user/installations');
    for (const i of list.json?.installations ?? []) {
      let has = false;
      for (let page = 1; page <= 20 && !has; page++) {
        const rr = await call(`repos of installation ${i.id} (page ${page})`, 'GET', `/user/installations/${i.id}/repositories?per_page=100&page=${page}`);
        const repos: any[] = rr.json?.repositories ?? [];
        has = repos.some(x => x.full_name === r.json.full_name);
        if (repos.length < 100) break;
      }
      console.log(`      installation ${i.id} ${has ? 'COVERS' : 'does NOT cover'} the new repo`);
    }
  }
}

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
