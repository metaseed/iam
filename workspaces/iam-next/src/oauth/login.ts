import type { TokenSet } from '../github/auth.ts';
import { sha256 } from '../lib/sha256.ts';
// Browser side of "Sign in with GitHub" (OAuth web flow with PKCE). The page sends the user to GitHub; GitHub comes
// back to the redirect page (`/me`) with `?code=...&state=...`; the code goes to the proxy (src/oauth/proxy.ts), which
// holds the client secret and returns the token. The result is a token like a pasted one, so everything after it
// (verify, sign in, storing) is the same.

export interface OAuthConfig {
	clientId: string;
	/** URL of the token-exchange proxy. */
	proxyUrl: string;
	/** OAuth App scope, e.g. `public_repo` or `repo`. Ignored by GitHub Apps (their permissions come from the app). */
	scope?: string;
}

const KEY = 'iam.oauth.pending';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const base64Url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function randomString(bytes = 32): string {
	return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function challengeFor(verifier: string): Promise<string> {
	return base64Url(await sha256(new TextEncoder().encode(verifier)));
}

export function authorizeUrl({ clientId, scope }: OAuthConfig, redirectUri: string, state: string, challenge: string): string {
	const p = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: 'S256' });
	if (scope) p.set('scope', scope);
	return `https://github.com/login/oauth/authorize?${p}`;
}

/** Remembers a fresh state and PKCE verifier for the return trip, then goes to GitHub. */
export async function startLogin(
	config: OAuthConfig,
	redirectUri: string,
	go: (url: string) => void = (u) => location.assign(u),
	store: Store = sessionStorage,
): Promise<void> {
	const state = randomString();
	const verifier = randomString(48);
	store.setItem(KEY, JSON.stringify({ state, verifier, redirectUri }));
	go(authorizeUrl(config, redirectUri, state, await challengeFor(verifier)));
}

/** True when the URL is GitHub's return trip (a code or an error with our state). */
export const isReturnTrip = (url: URL): boolean => url.searchParams.has('code') || url.searchParams.has('error');

/**
 * Completes the login from the return URL and gives the token. Throws an `Error` with a message for the user.
 * Always forgets the pending state, so a reload of the same URL does not try again.
 */
export async function finishLogin(url: URL, config: OAuthConfig, store: Store = sessionStorage, fetchFn: typeof fetch = fetch): Promise<TokenSet> {
	const raw = store.getItem(KEY);
	store.removeItem(KEY);
	const pending = raw ? (JSON.parse(raw) as { state: string; verifier: string; redirectUri: string }) : undefined;
	const error = url.searchParams.get('error');
	if (error) throw new Error(error === 'access_denied' ? 'Sign-in was cancelled on GitHub.' : `GitHub refused the sign-in (${error}).`);
	const code = url.searchParams.get('code');
	if (!code) throw new Error('GitHub sent no code.');
	if (!pending || pending.state !== url.searchParams.get('state')) throw new Error('This sign-in was not started here, or it is too old. Try again.');

	return callProxy(config.proxyUrl, { code, code_verifier: pending.verifier, redirect_uri: pending.redirectUri }, fetchFn);
}

/** Swaps a refresh token for a new token pair through the proxy. The old pair stops working, so store the new one. */
export function refreshTokens(config: OAuthConfig, refreshToken: string, fetchFn: typeof fetch = fetch): Promise<TokenSet> {
	return callProxy(config.proxyUrl, { refresh_token: refreshToken }, fetchFn);
}

async function callProxy(proxyUrl: string, payload: Record<string, string>, fetchFn: typeof fetch, now = Date.now()): Promise<TokenSet> {
	let response: Response;
	try {
		response = await fetchFn(proxyUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
	} catch {
		throw new Error('Could not reach the sign-in service. Check the connection and try again.');
	}
	const body = (await response.json().catch(() => undefined)) as
		| { access_token?: string; expires_in?: number; refresh_token?: string; refresh_token_expires_in?: number; error_description?: string; error?: string }
		| undefined;
	if (!response.ok || !body?.access_token) throw new Error(body?.error_description ?? body?.error ?? `The sign-in service answered ${response.status}.`);
	return {
		token: body.access_token,
		refreshToken: body.refresh_token,
		expiresAt: body.expires_in ? now + body.expires_in * 1000 : undefined,
		refreshExpiresAt: body.refresh_token_expires_in ? now + body.refresh_token_expires_in * 1000 : undefined,
	};
}
