import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authorization, credentials, expiresSoon, refreshCredentials, sessionExpired, setRefresher, signIn, signOut } from './auth.ts';
import { withRefreshOn401 } from './repository.ts';

const base = { name: 'n', email: 'e' };

describe('refreshing GitHub App tokens', () => {
	beforeEach(() => signOut());
	afterEach(() => setRefresher(undefined));

	it('expiresSoon is false for a pasted token and true inside the margin', () => {
		signIn({ ...base, token: 'pat' });
		expect(expiresSoon()).toBe(false);
		signIn({ ...base, token: 'ghu_a', refreshToken: 'ghr_a', expiresAt: 1_000_000 });
		expect(expiresSoon(60_000, 900_000)).toBe(false);
		expect(expiresSoon(60_000, 950_000)).toBe(true);
	});

	it('stores the new pair, keeps the user, and runs only one refresh at a time', async () => {
		signIn({ ...base, token: 'ghu_a', refreshToken: 'ghr_a', expiresAt: 1 });
		const refresher = vi.fn(async () => ({ token: 'ghu_b', refreshToken: 'ghr_b', expiresAt: 99 }));
		setRefresher(refresher);
		const [x, y] = await Promise.all([refreshCredentials(), refreshCredentials()]);
		expect(x && y).toBe(true);
		expect(refresher).toHaveBeenCalledTimes(1);
		expect(refresher).toHaveBeenCalledWith('ghr_a');
		expect(credentials.peek()).toMatchObject({ name: 'n', token: 'ghu_b', refreshToken: 'ghr_b', expiresAt: 99 });
	});

	it('does nothing without a refresh token or refresher, with an expired refresh token, or after a failure', async () => {
		const refresher = vi.fn(async () => ({ token: 'x' }));
		setRefresher(refresher);
		signIn({ ...base, token: 'pat' });
		expect(await refreshCredentials()).toBe(false);
		signIn({ ...base, token: 'ghu_a', refreshToken: 'ghr_a', refreshExpiresAt: 10 });
		expect(await refreshCredentials(undefined, 20)).toBe(false);
		expect(refresher).not.toHaveBeenCalled();
		signIn({ ...base, token: 'ghu_a', refreshToken: 'ghr_a' });
		setRefresher(async () => { throw new Error('refused'); });
		expect(await refreshCredentials()).toBe(false);
		expect(credentials.peek()?.token).toBe('ghu_a'); // still signed in
	});

	it('says yes without refreshing when another request already replaced the rejected token', async () => {
		signIn({ ...base, token: 'ghu_new', refreshToken: 'ghr_new' });
		const refresher = vi.fn();
		setRefresher(refresher);
		expect(await refreshCredentials('token ghu_old')).toBe(true);
		expect(refresher).not.toHaveBeenCalled();
	});

	it('retries an API call once with the new token after a 401', async () => {
		signIn({ ...base, token: 'ghu_a', refreshToken: 'ghr_a' });
		setRefresher(async () => ({ token: 'ghu_b', refreshToken: 'ghr_b' }));
		const seen: (string | null)[] = [];
		const fake = vi.fn(async (_: RequestInfo | URL, init?: RequestInit) => {
			const auth = new Headers(init?.headers).get('Authorization');
			seen.push(auth);
			return new Response('{}', { status: auth === 'token ghu_b' ? 200 : 401 });
		});
		const f = withRefreshOn401(fake as unknown as typeof fetch);
		const res = await f('https://api.github.com/user', { headers: { Authorization: authorization()! } });
		expect(res.status).toBe(200);
		expect(seen).toEqual(['token ghu_a', 'token ghu_b']);
	});

	it('returns the 401 when it cannot refresh, and leaves other hosts alone', async () => {
		signIn({ ...base, token: 'pat' });
		const fake = vi.fn(async () => new Response('{}', { status: 401 }));
		const f = withRefreshOn401(fake as unknown as typeof fetch);
		expect((await f('https://api.github.com/user', { headers: { Authorization: 'token pat' } })).status).toBe(401);
		expect((await f('https://example.com/x')).status).toBe(401);
		expect(fake).toHaveBeenCalledTimes(2);
	});

	it('marks the session as expired when a 401 cannot be fixed, and clears it on sign in and sign out', async () => {
		const fake = vi.fn(async () => new Response('{}', { status: 401 }));
		const f = withRefreshOn401(fake as unknown as typeof fetch);
		await f('https://api.github.com/user'); // no Authorization sent: not signed in, nothing to expire
		expect(sessionExpired.peek()).toBe(false);
		signIn({ ...base, token: 'ghu_a', refreshToken: 'ghr_a' });
		setRefresher(async () => { throw new Error('bad_refresh_token'); });
		await f('https://api.github.com/user', { headers: { Authorization: 'token ghu_a' } });
		expect(sessionExpired.peek()).toBe(true);
		signIn({ ...base, token: 'ghu_c', refreshToken: 'ghr_c' });
		expect(sessionExpired.peek()).toBe(false);
		await f('https://api.github.com/user', { headers: { Authorization: 'token ghu_c' } });
		expect(sessionExpired.peek()).toBe(true);
		signOut();
		expect(sessionExpired.peek()).toBe(false);
	});

	it('does not mark the session when the refresh worked', async () => {
		signIn({ ...base, token: 'ghu_a', refreshToken: 'ghr_a' });
		setRefresher(async () => ({ token: 'ghu_b', refreshToken: 'ghr_b' }));
		const fake = vi.fn(async (_: RequestInfo | URL, init?: RequestInit) =>
			new Response('{}', { status: new Headers(init?.headers).get('Authorization') === 'token ghu_b' ? 200 : 401 }));
		const f = withRefreshOn401(fake as unknown as typeof fetch);
		await f('https://api.github.com/user', { headers: { Authorization: 'token ghu_a' } });
		expect(sessionExpired.peek()).toBe(false);
	});
});
