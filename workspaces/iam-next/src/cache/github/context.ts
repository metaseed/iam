// What the GitHub parts share: the (lazily opened) repository, the clock, the options, the index reader, and the rule
// for which source to ask first (`withFallbacks`).
import { credentials } from '../../github/auth.ts';
import type { Issue, Label } from '../../github/issues.ts';
import type { Repository } from '../../github/repository.ts';
import { HttpError } from '../../lib/http.ts';
import { issueToDocMeta } from '../doc-meta.ts';
import { IndexReader } from '../index-reader.ts';
import type { DocMeta } from '../model.ts';

export const DOCUMENTS_FOLDER_NAME = 'documents';
export const GITHUB_PAGE_SIZE = 50;
/** After this long the remembered highest id is dropped so the first page is read again. */
export const FIRST_PAGE_REFRESH_MS = 5 * 60 * 1000;

export interface GithubCacheOptions {
	/** Public url of a doc (stored in the issue body). */
	contentUrl: (id: number, title: string, format: string) => string;
	/** Receives the labels of issues that were read (feeds the tag cache). */
	onLabels?: (labels: Label[]) => void;
	/** Id range now known to be cached: `low` is exclusive, `high` inclusive. */
	onIdRange?: (range: { low?: number; high?: number }) => void;
	now?: () => number;
	/** Read doc files from the public raw endpoint (no API quota). Default: while signed out. */
	useRaw?: () => boolean;
}

export const is404 = (e: unknown): boolean => e instanceof HttpError && e.status === 404;
/** GitHub answers 403 (or 429) when the API quota is used up; anonymous callers get 60 calls per hour. */
export const isRateLimited = (e: unknown): boolean => e instanceof HttpError && (e.status === 403 || e.status === 429);

/** How long GitHub asks us to wait: `retry-after` (seconds), else `x-ratelimit-reset` (epoch seconds), else a minute. */
export function retryAfterMs(e: HttpError, now = Date.now()): number {
	const after = Number(e.headers.get('retry-after'));
	if (after > 0) return after * 1000;
	const reset = Number(e.headers.get('x-ratelimit-reset'));
	if (reset > 0) return Math.max(1000, reset * 1000 - now);
	return 60_000;
}

/** One way to get an answer; `undefined` means "this source has none", the next one is tried. */
export type Attempt<T> = () => Promise<T | undefined>;

export interface AccessPolicy<T> {
	/** Tried first while signed out (the raw endpoint and the index file cost no API quota). */
	signedOut?: Attempt<T>[];
	/** The normal way: the API. */
	api: () => Promise<T>;
	/** Tried when the API says the quota is used up; if none answers, the API error is thrown. */
	rateLimited?: Attempt<T>[];
}

export class GithubContext {
	constructor(
		readonly repoSource: Repository | (() => Promise<Repository>),
		readonly options: GithubCacheOptions,
	) {}

	/** A repository, or a function that opens it on first use (so the app can start offline). */
	async repo(): Promise<Repository> {
		return typeof this.repoSource === 'function' ? this.repoSource() : this.repoSource;
	}

	now = (): number => (this.options.now ?? Date.now)();

	usesRaw(): boolean {
		return (this.options.useRaw ?? (() => !credentials.peek()))();
	}

	/** Issue to meta; the labels it carried go to the tag cache. */
	toMeta(issue: Issue): DocMeta {
		const { meta, labels } = issueToDocMeta(issue);
		this.options.onLabels?.(labels);
		return meta;
	}

	/** The sharded index files through the raw endpoint, kept for the first-page refresh time. */
	#indexReader?: IndexReader;
	get index(): IndexReader {
		return (this.#indexReader ??= new IndexReader({
			read: async (path) => (await (await this.repo()).getContentsRaw(path)).content,
			now: () => this.now(),
			ttl: FIRST_PAGE_REFRESH_MS,
			pageSize: GITHUB_PAGE_SIZE,
		}));
	}

	/**
	 * The one place that says which source answers when: signed out, the free sources first; signed in, the API, and
	 * the free sources only when its quota is gone. An error that is not a rate limit is never hidden.
	 */
	async withFallbacks<T>(policy: AccessPolicy<T>): Promise<T> {
		if (this.usesRaw()) {
			for (const attempt of policy.signedOut ?? []) {
				const found = await attempt();
				if (found !== undefined) return found;
			}
		}
		try {
			return await policy.api();
		} catch (e) {
			if (!isRateLimited(e)) throw e;
			for (const attempt of policy.rateLimited ?? []) {
				const found = await attempt();
				if (found !== undefined) return found;
			}
			throw e; // the original error is the useful one
		}
	}
}
