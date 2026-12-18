import { describe, expect, it, vi } from 'vitest';
import { handleTokenRequest, type ProxyEnv } from './proxy.ts';

const env: ProxyEnv = { CLIENT_ID: 'id', CLIENT_SECRET: 'secret', ALLOWED_ORIGINS: 'https://iam.example, http://localhost:5180' };
const ORIGIN = 'https://iam.example';

const call = (init: { method?: string; origin?: string | null; body?: unknown }, github?: (url: string, init: RequestInit) => Response | Promise<Response>) => {
	const fetchFn = vi.fn(async (url: string | URL | Request, i?: RequestInit) => (github ? github(String(url), i ?? {}) : Response.json({ access_token: 't', token_type: 'bearer', scope: 'repo', refresh_token: 'r' })));
	const headers = new Headers({ 'Content-Type': 'application/json' });
	if (init.origin !== null) headers.set('Origin', init.origin ?? ORIGIN);
	const request = new Request('https://proxy.test/', {
		method: init.method ?? 'POST',
		headers,
		body: init.method === 'OPTIONS' || init.method === 'GET' ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body ?? { code: 'abc' }),
	});
	return { fetchFn, response: handleTokenRequest(request, env, fetchFn as unknown as typeof fetch) };
};

describe('handleTokenRequest', () => {
	it('swaps a refresh token for a new pair with the secret and passes the pair on', async () => {
		const { fetchFn, response } = call(
			{ body: { refresh_token: 'ghr_old' } },
			() => Response.json({ access_token: 'ghu_new', expires_in: 28800, refresh_token: 'ghr_new', refresh_token_expires_in: 15724800, extra: 'x' }),
		);
		const res = await response;
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ access_token: 'ghu_new', expires_in: 28800, refresh_token: 'ghr_new', refresh_token_expires_in: 15724800 });
		expect(JSON.parse(String(fetchFn.mock.calls[0]![1]?.body))).toEqual({ client_id: 'id', client_secret: 'secret', grant_type: 'refresh_token', refresh_token: 'ghr_old' });
	});

	it('answers a refused refresh token (GitHub says 200 with an error) as 400', async () => {
		const res = await call({ body: { refresh_token: 'ghr_dead' } }, () => Response.json({ error: 'bad_refresh_token', error_description: 'The refresh token passed is incorrect or expired.' })).response;
		expect(res.status).toBe(400);
	});

	it('exchanges the code with the secret and hands back only the token fields', async () => {
		const { fetchFn, response } = call({ body: { code: 'abc', code_verifier: 'v', redirect_uri: 'https://iam.example/me' } });
		const res = await response;
		expect(res.status).toBe(200);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
		expect(await res.json()).toEqual({ access_token: 't', token_type: 'bearer', scope: 'repo', refresh_token: 'r' });
		const [url, init] = fetchFn.mock.calls[0]!;
		expect(String(url)).toBe('https://github.com/login/oauth/access_token');
		expect(JSON.parse(String(init?.body))).toEqual({ client_id: 'id', client_secret: 'secret', code: 'abc', code_verifier: 'v', redirect_uri: 'https://iam.example/me' });
	});

	it('refuses origins that are not listed or missing, without calling GitHub', async () => {
		for (const origin of ['https://evil.example', null]) {
			const { fetchFn, response } = call({ origin });
			const res = await response;
			expect(res.status).toBe(403);
			expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
			expect(fetchFn).not.toHaveBeenCalled();
		}
	});

	it('answers the preflight for an allowed origin, and only POST otherwise', async () => {
		const pre = await call({ method: 'OPTIONS' }).response;
		expect(pre.status).toBe(204);
		expect(pre.headers.get('Access-Control-Allow-Methods')).toContain('POST');
		expect((await call({ method: 'GET' }).response).status).toBe(405);
	});

	it('rejects a body without a usable code', async () => {
		for (const body of ['not json', {}, { code: '' }, { code: 42 }, { code: 'x'.repeat(201) }]) {
			const { fetchFn, response } = call({ body });
			expect((await response).status).toBe(400);
			expect(fetchFn).not.toHaveBeenCalled();
		}
	});

	it("passes on GitHub's refusal of a bad code as 400 with its description", async () => {
		const res = await call({}, () => Response.json({ error: 'bad_verification_code', error_description: 'The code passed is incorrect or expired.' })).response;
		expect(res.status).toBe(400);
		expect(await res.json()).toEqual({ error: 'bad_verification_code', error_description: 'The code passed is incorrect or expired.' });
	});

	it('reports GitHub being down as 502', async () => {
		expect((await call({}, () => new Response('x', { status: 503 })).response).status).toBe(502);
		expect((await call({}, () => { throw new TypeError('down'); }).response).status).toBe(502);
	});
});
