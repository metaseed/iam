import { describe, expect, it } from 'vitest';
import { NetworkError } from './http.ts';
import { describeError, isRateLimit } from './errors.ts';
import { HttpError } from './http.ts';

const err = (status: number, headers: Record<string, string> = {}, body: unknown = undefined) =>
	new HttpError(status, '', 'https://api.github.com/x', body, new Headers(headers));

describe('describeError', () => {
	it('recognises quota answers', () => {
		expect(isRateLimit(err(429))).toBe(true);
		expect(isRateLimit(err(403, { 'x-ratelimit-remaining': '0' }))).toBe(true);
		expect(isRateLimit(err(403, {}, { message: 'API rate limit exceeded' }))).toBe(true);
		expect(isRateLimit(err(403))).toBe(false);
		expect(isRateLimit(new Error('x'))).toBe(false);
	});

	it('says when to retry and hints at sign-in only when signed out', () => {
		const now = 1_000_000;
		const e = err(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String((now + 25 * 60_000) / 1000) });
		expect(describeError(e, { now })).toMatch(/signed-out.*in about 25 minutes.*sign in/);
		expect(describeError(e, { now, signedIn: true })).toBe("GitHub's request limit is used up. Try again in about 25 minutes.");
	});

	it('uses retry-after and falls back to "later"', () => {
		expect(describeError(err(429, { 'retry-after': '30' }))).toContain('in about a minute');
		expect(describeError(err(429))).toContain('Try again later');
	});

	it('describes other failures', () => {
		expect(describeError(err(401))).toMatch(/token/);
		expect(describeError(err(502))).toMatch(/502/);
		expect(describeError(new TypeError('Failed to fetch'), { online: true })).toMatch(/Otherwise check the connection/);
		expect(describeError(new TypeError('Failed to fetch'), { online: false })).toMatch(/offline/);
		const net = describeError(new NetworkError('https://raw.githubusercontent.com/a/b/HEAD/x.md', new TypeError('Failed to fetch')), { online: true, signedIn: false });
		expect(net).toMatch(/raw.githubusercontent.com/);
		expect(net).toMatch(/request limit/);
		expect(net).toMatch(/Me page/);
		expect(describeError(err(404))).toMatch(/Not found on GitHub/);
		expect(describeError(new Error('boom'))).toBe('boom');
	});
});
