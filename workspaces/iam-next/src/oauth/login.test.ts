import { beforeEach, describe, expect, it, vi } from 'vitest';
import { authorizeUrl, challengeFor, finishLogin, isReturnTrip, refreshTokens, startLogin, type OAuthConfig } from './login.ts';

const config: OAuthConfig = { clientId: 'cid', proxyUrl: 'https://proxy.test/', scope: 'public_repo' };
const redirect = 'https://iam.example/me';

const memory = () => {
	const m = new Map<string, string>();
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};

describe('login', () => {
	let store: ReturnType<typeof memory>;
	beforeEach(() => (store = memory()));

	it('computes the RFC 7636 S256 challenge', async () => {
		expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
	});

	it('builds the authorize url with state, PKCE and the scope', () => {
		const p = new URL(authorizeUrl(config, redirect, 's1', 'c1')).searchParams;
		expect(Object.fromEntries(p)).toEqual({ client_id: 'cid', redirect_uri: redirect, state: 's1', code_challenge: 'c1', code_challenge_method: 'S256', scope: 'public_repo' });
		expect(new URL(authorizeUrl({ ...config, scope: undefined }, redirect, 's', 'c')).searchParams.has('scope')).toBe(false);
	});

	it('startLogin remembers state and verifier and goes to GitHub', async () => {
		const go = vi.fn();
		await startLogin(config, redirect, go, store);
		const pending = JSON.parse(store.getItem('iam.oauth.pending')!);
		const url = new URL(go.mock.calls[0]![0]);
		expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
		expect(url.searchParams.get('state')).toBe(pending.state);
		expect(url.searchParams.get('code_challenge')).toBe(await challengeFor(pending.verifier));
	});

	it('finishLogin checks the state, sends code and verifier to the proxy and returns the token', async () => {
		store.setItem('iam.oauth.pending', JSON.stringify({ state: 'S', verifier: 'V', redirectUri: redirect }));
		const fetchFn = vi.fn(async () => Response.json({ access_token: 'tok' }));
		const token = await finishLogin(new URL('https://iam.example/me?code=C&state=S'), config, store, fetchFn as unknown as typeof fetch);
		expect(token).toEqual({ token: 'tok', refreshToken: undefined, expiresAt: undefined, refreshExpiresAt: undefined });
		expect(fetchFn).toHaveBeenCalledWith('https://proxy.test/', expect.objectContaining({ method: 'POST', body: JSON.stringify({ code: 'C', code_verifier: 'V', redirect_uri: redirect }) }));
		expect(store.getItem('iam.oauth.pending')).toBeNull();
	});

	it('keeps the refresh token and turns lifetimes into times, for sign-in and for a refresh', async () => {
		store.setItem('iam.oauth.pending', JSON.stringify({ state: 'S', verifier: 'V', redirectUri: redirect }));
		const reply = { access_token: 'ghu_a', expires_in: 28800, refresh_token: 'ghr_a', refresh_token_expires_in: 15724800 };
		const fetchFn = vi.fn(async () => Response.json(reply));
		const before = Date.now();
		const t = await finishLogin(new URL('https://iam.example/me?code=C&state=S'), config, store, fetchFn as unknown as typeof fetch);
		expect(t.token).toBe('ghu_a');
		expect(t.refreshToken).toBe('ghr_a');
		expect(t.expiresAt! - before).toBeGreaterThanOrEqual(28800_000);
		expect(t.refreshExpiresAt! - before).toBeGreaterThanOrEqual(15724800_000);

		const r = await refreshTokens(config, 'ghr_a', fetchFn as unknown as typeof fetch);
		expect(r.token).toBe('ghu_a');
		expect(fetchFn).toHaveBeenLastCalledWith('https://proxy.test/', expect.objectContaining({ body: JSON.stringify({ refresh_token: 'ghr_a' }) }));
	});

	it('refuses a wrong or missing state, and a second use of the same return', async () => {
		const fetchFn = vi.fn();
		store.setItem('iam.oauth.pending', JSON.stringify({ state: 'S', verifier: 'V', redirectUri: redirect }));
		await expect(finishLogin(new URL('https://iam.example/me?code=C&state=OTHER'), config, store, fetchFn)).rejects.toThrow(/not started here/);
		await expect(finishLogin(new URL('https://iam.example/me?code=C&state=S'), config, store, fetchFn)).rejects.toThrow(/not started here/); // pending was cleared
		expect(fetchFn).not.toHaveBeenCalled();
	});

	it('explains a cancelled sign-in and proxy failures', async () => {
		await expect(finishLogin(new URL('https://iam.example/me?error=access_denied'), config, store)).rejects.toThrow(/cancelled/);
		store.setItem('iam.oauth.pending', JSON.stringify({ state: 'S', verifier: 'V', redirectUri: redirect }));
		const bad = (async () => Response.json({ error_description: 'The code passed is incorrect or expired.' }, { status: 400 })) as unknown as typeof fetch;
		await expect(finishLogin(new URL('https://iam.example/me?code=C&state=S'), config, store, bad)).rejects.toThrow('incorrect or expired');
		store.setItem('iam.oauth.pending', JSON.stringify({ state: 'S', verifier: 'V', redirectUri: redirect }));
		const down = (async () => { throw new TypeError('x'); }) as unknown as typeof fetch;
		await expect(finishLogin(new URL('https://iam.example/me?code=C&state=S'), config, store, down)).rejects.toThrow(/reach/);
	});

	it('recognises the return trip', () => {
		expect(isReturnTrip(new URL('https://iam.example/me?code=C&state=S'))).toBe(true);
		expect(isReturnTrip(new URL('https://iam.example/me?error=access_denied'))).toBe(true);
		expect(isReturnTrip(new URL('https://iam.example/me'))).toBe(false);
	});
});
