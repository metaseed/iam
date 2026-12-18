// Replaces net-storage/github AuthService + UserInfo + the GITHUB_AUTHENTICATION token.
//
// The Angular app shipped an XOR-obfuscated personal access token inside the bundle. That is not secret, so it is
// NOT copied here. Credentials are entered once (e.g. on the `me` page) and kept in localStorage; without them the
// app is read-only through the public raw endpoint.
import { computed, state, type ReadableSignal } from '@std-ui/core';

/** A token as the sign-in or a refresh gives it. Times are epoch milliseconds; a pasted token has neither. */
export interface TokenSet {
	/** GitHub personal access token, or a GitHub App user token (`ghu_`). */
	token: string;
	/** Only GitHub App user tokens that expire come with one. Using it replaces both tokens. */
	refreshToken?: string;
	expiresAt?: number;
	refreshExpiresAt?: number;
}

export interface Credentials extends TokenSet {
	name: string;
	email: string;
}

const KEY = 'iam.github.credentials';

function load(): Credentials | undefined {
	try {
		const raw = localStorage.getItem(KEY);
		if (!raw) return undefined;
		const c = JSON.parse(raw) as Partial<Credentials>;
		if (!c.name || !c.token) return undefined;
		const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
		return {
			name: c.name,
			email: c.email ?? '',
			token: c.token,
			refreshToken: typeof c.refreshToken === 'string' ? c.refreshToken : undefined,
			expiresAt: num(c.expiresAt),
			refreshExpiresAt: num(c.refreshExpiresAt),
		};
	} catch {
		return undefined;
	}
}

const current = state<Credentials | undefined>(load());

export const credentials: ReadableSignal<Credentials | undefined> = current;
/** Signed in with a token, so writes and the authenticated API are possible. */
export const signedIn: ReadableSignal<boolean> = computed(() => current.get() !== undefined);

const expired = state(false);

/**
 * True when GitHub refused the stored token and it could not be refreshed (the refresh token ran out, was used up, or
 * the token was pasted and has been revoked). The pages show "sign in again". Cleared by `signIn` and `signOut`.
 */
export const sessionExpired: ReadableSignal<boolean> = expired;

/** Called when a request got a 401 that a refresh could not fix. */
export function markSessionExpired(): void {
	if (current.peek()) expired.set(true);
}

export function signIn(c: Credentials): void {
	current.set(c);
	expired.set(false);
	localStorage.setItem(KEY, JSON.stringify(c));
}

export function signOut(): void {
	current.set(undefined);
	expired.set(false);
	localStorage.removeItem(KEY);
}

/** Value for the `Authorization` header, or undefined when signed out. */
export function authorization(): string | undefined {
	const c = current.peek();
	return c ? `token ${c.token}` : undefined;
}

/** Swaps a refresh token for a new token pair (the proxy call, see `oauth/login.ts` `refreshTokens`). */
export type Refresher = (refreshToken: string) => Promise<TokenSet>;

let refresher: Refresher | undefined;
let inflight: Promise<boolean> | undefined;

export function setRefresher(fn: Refresher | undefined): void {
	refresher = fn;
}

/** True when the token is known to run out within `skewMs` (never for a pasted token, which has no expiry). */
export function expiresSoon(skewMs = 60_000, now = Date.now()): boolean {
	const c = current.peek();
	return c?.expiresAt !== undefined && c.expiresAt - skewMs <= now;
}

/**
 * Gets a new token pair with the refresh token and stores it. One refresh at a time (the old pair dies at the first
 * use, so two parallel refreshes would lose one). `rejected` is the `Authorization` value that just got a 401: when the
 * stored token is already a different one, another request refreshed meanwhile and this just says yes.
 * False when there is nothing to refresh with or GitHub refused (the signed-in state is left as it is).
 */
export function refreshCredentials(rejected?: string, now = Date.now()): Promise<boolean> {
	const c = current.peek();
	if (!c?.refreshToken || !refresher) return Promise.resolve(false);
	if (rejected && rejected !== authorization()) return Promise.resolve(true);
	if (c.refreshExpiresAt !== undefined && c.refreshExpiresAt <= now) return Promise.resolve(false);
	const refreshToken = c.refreshToken;
	const run = refresher;
	inflight ??= (async () => {
		try {
			const t = await run(refreshToken);
			const latest = current.peek();
			if (!latest) return false; // signed out meanwhile
			signIn({ ...latest, ...t, refreshToken: t.refreshToken ?? latest.refreshToken });
			return true;
		} catch {
			return false;
		} finally {
			inflight = undefined;
		}
	})();
	return inflight;
}
