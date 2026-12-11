// Turns an error into a sentence for the user. The main case is the GitHub quota: anonymous callers get
// 60 API calls an hour, search has its own 10 a minute, and the raw error ("HTTP 403 Forbidden for ...") says nothing.

import { HttpError, NetworkError } from './http.ts';

export interface DescribeOptions {
	signedIn?: boolean;
	now?: number;
	/** Whether the browser thinks it is online (default: `navigator.onLine`). */
	online?: boolean;
}

/** True for GitHub's "quota used up" answers (429, or 403 with no calls left or a rate-limit message). */
export function isRateLimit(e: unknown): e is HttpError {
	if (!(e instanceof HttpError)) return false;
	if (e.status === 429) return true;
	if (e.status !== 403) return false;
	if (e.headers.get('x-ratelimit-remaining') === '0') return true;
	const message = (e.body as { message?: unknown } | undefined)?.message;
	return typeof message === 'string' && /rate limit/i.test(message);
}

/** Milliseconds until GitHub accepts calls again: `retry-after`, else `x-ratelimit-reset`, else unknown. */
export function waitMs(e: HttpError, now = Date.now()): number | undefined {
	const after = Number(e.headers.get('retry-after'));
	if (after > 0) return after * 1000;
	const reset = Number(e.headers.get('x-ratelimit-reset'));
	if (reset > 0) return Math.max(0, reset * 1000 - now);
	return undefined;
}

function inMinutes(ms: number): string {
	const minutes = Math.ceil(ms / 60_000);
	return minutes <= 1 ? 'in about a minute' : `in about ${minutes} minutes`;
}

/** A failed request (not a code bug): our NetworkError, or the bare TypeError browsers throw for a failed fetch. */
export function isNetworkFailure(e: unknown): e is TypeError {
	return e instanceof NetworkError || (e instanceof TypeError && /fetch|network|load failed|failed to load/i.test(e.message));
}

/** Technical line for the screen: what exactly failed, so a report or a screenshot is enough to find the cause. */
export function errorDetail(e: unknown): string {
	if (e instanceof HttpError) return `HTTP ${e.status} ${e.statusText} for ${e.url}`.replace('  ', ' ');
	if (e instanceof NetworkError) return `Network error for ${e.url}: ${e.message}`;
	if (e instanceof Error) return `${e.name}: ${e.message}`;
	return String(e);
}

export function describeError(e: unknown, { signedIn = false, now = Date.now(), online = typeof navigator === 'undefined' || navigator.onLine !== false }: DescribeOptions = {}): string {
	if (isRateLimit(e)) {
		const wait = waitMs(e, now);
		const when = wait === undefined ? 'later' : inMinutes(wait);
		return signedIn
			? `GitHub's request limit is used up. Try again ${when}.`
			: `GitHub's limit for signed-out use is used up. Try again ${when}, or sign in on the Me page for a higher limit.`;
	}
	if (e instanceof HttpError && e.status === 401) return 'GitHub did not accept the token. Sign in again on the Me page.';
	if (e instanceof HttpError && e.status === 403) return 'GitHub refused the request (403). The token may lack permission for this repository: check its Contents and Issues access on the Me page.';
	if (e instanceof HttpError && e.status === 404) return 'Not found on GitHub. The document or repository may have been moved or deleted, or the repository name on the Me page may be wrong (for a private repository, sign in first).';
	if (e instanceof HttpError && e.status >= 500) return `GitHub is not answering properly (${e.status}). This is usually short: try again in a few minutes. Saved data stays available meanwhile.`;
	if (isNetworkFailure(e)) {
		if (!online) return 'You are offline, so GitHub cannot be reached. Saved data stays available; the list updates when the connection is back.';
		const host = e instanceof NetworkError ? e.host : 'GitHub';
		const github = /(^|\.)github(usercontent)?\.com$/.test(host);
		const limit = github
			? ` This can also be GitHub's request limit: over the limit, ${host} answers without the headers a browser needs, so the page only sees a failed request.${signedIn ? '' : ' Signed out the limit is low (60 calls an hour for the API); sign in on the Me page for a higher one.'} Wait some minutes and try again.`
			: '';
		return `Could not reach ${host}: the request got no answer.${limit} Otherwise check the connection (or a VPN, firewall or ad blocker that blocks it). Saved data stays available meanwhile.`;
	}
	return e instanceof Error ? e.message : String(e);
}
