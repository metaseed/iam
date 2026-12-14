import { describe, expect, it, vi } from 'vitest';
import { HttpError } from '../../lib/http.ts';
import type { Repository } from '../../github/repository.ts';
import { GithubContext } from './context.ts';

const err = (status: number) => new HttpError(status, 'x', 'u', undefined, new Headers());
const ctx = (signedOut: boolean) => new GithubContext({} as Repository, { contentUrl: () => '', useRaw: () => signedOut });

describe('withFallbacks', () => {
	it('signed out: the free source answers, the API is not called', async () => {
		const api = vi.fn();
		expect(await ctx(true).withFallbacks({ signedOut: [async () => 'free'], api })).toBe('free');
		expect(api).not.toHaveBeenCalled();
	});

	it('signed out: no answer from the free sources falls through to the API', async () => {
		expect(await ctx(true).withFallbacks({ signedOut: [async () => undefined], api: async () => 'api' })).toBe('api');
	});

	it('signed in: free sources are skipped', async () => {
		const free = vi.fn();
		expect(await ctx(false).withFallbacks({ signedOut: [free], api: async () => 'api' })).toBe('api');
		expect(free).not.toHaveBeenCalled();
	});

	it('rate limited: the fallbacks are tried in order', async () => {
		const result = await ctx(false).withFallbacks({
			api: async () => { throw err(403); },
			rateLimited: [async () => undefined, async () => 'second'],
		});
		expect(result).toBe('second');
	});

	it('rate limited and nothing answers: the API error is thrown', async () => {
		const e = err(429);
		await expect(ctx(false).withFallbacks({ api: async () => { throw e; }, rateLimited: [async () => undefined] })).rejects.toBe(e);
	});

	it('other errors are never hidden by a fallback', async () => {
		const fallback = vi.fn();
		await expect(ctx(false).withFallbacks({ api: async () => { throw err(500); }, rateLimited: [fallback] })).rejects.toMatchObject({ status: 500 });
		expect(fallback).not.toHaveBeenCalled();
	});
});
