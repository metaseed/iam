// Turns an error into a sentence for the user. The main case is the GitHub quota: anonymous callers get
// 60 API calls an hour, search has its own 10 a minute, and the raw error ("HTTP 403 Forbidden for ...") says nothing.

import { HttpError } from './http.ts';

export interface DescribeOptions {
	signedIn?: boolean;
	now?: number;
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

export function describeError(e: unknown, { signedIn = false, now = Date.now() }: DescribeOptions = {}): string {
	if (isRateLimit(e)) {
		const wait = waitMs(e, now);
		const when = wait === undefined ? 'later' : inMinutes(wait);
		return signedIn
			? `GitHub's request limit is used up. Try again ${when}.`
			: `GitHub's limit for signed-out use is used up. Try again ${when}, or sign in on the Me page for a higher limit.`;
	}
	if (e instanceof HttpError && e.status === 401) return 'GitHub did not accept the token. Sign in again on the Me page.';
	if (e instanceof HttpError && e.status === 404) return 'Not found on GitHub.';
	if (e instanceof HttpError && e.status >= 500) return `GitHub is not answering properly (${e.status}). Try again later.`;
	if (e instanceof TypeError) return 'Could not reach GitHub. Check the connection.';
	return e instanceof Error ? e.message : String(e);
}
