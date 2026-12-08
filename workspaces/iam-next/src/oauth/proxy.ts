// The token-exchange proxy for "Sign in with GitHub". GitHub's token endpoint has no CORS headers and needs the app's
// client secret, so a browser cannot do the exchange itself: it sends the one-time `code` here, this adds the secret,
// asks GitHub and hands the token back. Nothing is stored or logged. Runs in a Cloudflare Worker (see /worker), and in
// vitest, because it only needs `Request`, `Response` and `fetch`.

export interface ProxyEnv {
	CLIENT_ID: string;
	CLIENT_SECRET: string;
	/** Comma separated list of origins that may call the proxy, e.g. `https://iam.example.com,http://localhost:5180`. */
	ALLOWED_ORIGINS: string;
}

const TOKEN_URL = 'https://github.com/login/oauth/access_token';

function allowed(origin: string | null, env: ProxyEnv): origin is string {
	if (!origin) return false;
	return env.ALLOWED_ORIGINS.split(',').some((o) => o.trim() === origin);
}

function reply(status: number, body: unknown, origin: string | null, env: ProxyEnv): Response {
	const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' });
	if (allowed(origin, env)) {
		headers.set('Access-Control-Allow-Origin', origin);
		headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
		headers.set('Access-Control-Allow-Headers', 'Content-Type');
		headers.set('Access-Control-Max-Age', '600');
	}
	return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
}

export async function handleTokenRequest(request: Request, env: ProxyEnv, fetchFn: typeof fetch = fetch): Promise<Response> {
	const origin = request.headers.get('Origin');
	if (!allowed(origin, env)) return reply(403, { error: 'origin_not_allowed' }, origin, env);
	if (request.method === 'OPTIONS') return reply(204, undefined, origin, env);
	if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' }, origin, env);

	let input: { code?: unknown; code_verifier?: unknown; redirect_uri?: unknown };
	try {
		input = (await request.json()) as typeof input;
	} catch {
		return reply(400, { error: 'bad_request', error_description: 'The body must be JSON.' }, origin, env);
	}
	const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined);
	const code = text(input.code, 200);
	if (!code) return reply(400, { error: 'bad_request', error_description: 'A code is required.' }, origin, env);

	const body: Record<string, string> = { client_id: env.CLIENT_ID, client_secret: env.CLIENT_SECRET, code };
	const verifier = text(input.code_verifier, 200);
	if (verifier) body.code_verifier = verifier;
	const redirect = text(input.redirect_uri, 500);
	if (redirect) body.redirect_uri = redirect;

	let github: Response;
	try {
		github = await fetchFn(TOKEN_URL, {
			method: 'POST',
			headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
			body: JSON.stringify(body),
		});
	} catch {
		return reply(502, { error: 'github_unreachable' }, origin, env);
	}
	const result = (await github.json().catch(() => undefined)) as
		| { access_token?: string; token_type?: string; scope?: string; error?: string; error_description?: string }
		| undefined;
	if (!github.ok || !result) return reply(502, { error: 'github_error', error_description: `GitHub answered ${github.status}.` }, origin, env);
	if (!result.access_token) {
		return reply(400, { error: result.error ?? 'no_token', error_description: result.error_description ?? 'GitHub gave no token.' }, origin, env);
	}
	// Only what the app needs: a refresh token or anything else GitHub sent is not passed on.
	return reply(200, { access_token: result.access_token, token_type: result.token_type, scope: result.scope }, origin, env);
}
