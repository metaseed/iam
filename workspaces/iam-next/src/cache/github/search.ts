// Finding docs: by tag (with a short-lived memory) and by free text.
import { credentials } from '../../github/auth.ts';
import { HttpError } from '../../lib/http.ts';
import { Logger } from '../../lib/logger.ts';
import { parseDocumentName } from '../doc-meta.ts';
import type { DocMeta } from '../model.ts';
import { type GithubContext, isRateLimited, retryAfterMs } from './context.ts';

const log = Logger('github-cache');

const TAG_CACHE_MS = 30_000;

export interface SearchHit {
	id: number;
	score: number;
	title: string;
	text_matches?: unknown;
	source: 'netIssue' | 'netFile';
}

export class GithubSearch {
	#tagCache = new Map<string, { at: number; result: Promise<DocMeta[]> }>();
	/** The search API refuses calls until this time (ms) after a 403/429; its reset header says when. */
	#searchBlockedUntil = 0;

	constructor(private readonly ctx: GithubContext) {}

	/** The open docs that carry the tag (all pages), newest first. */
	docsWithTag(name: string): Promise<DocMeta[]> {
		const { ctx } = this;
		// Hopping between tags (or the cloud and the search page asking the same) must not repeat the calls.
		const hit = this.#tagCache.get(name);
		if (hit && ctx.now() - hit.at < TAG_CACHE_MS) return hit.result;
		const result = this.#docsWithTag(name);
		this.#tagCache.set(name, { at: ctx.now(), result });
		result.catch(() => this.#tagCache.delete(name)); // a failure is not worth remembering
		return result;
	}

	/** Forgets the remembered docs of a tag (a doc got or lost it), so the next read asks again. */
	forgetTag(name: string): void {
		this.#tagCache.delete(name);
	}

	async #docsWithTag(name: string): Promise<DocMeta[]> {
		const { ctx } = this;
		// The index lists the tags of every doc (all shards are read, once per refresh time), so signed out (or out of
		// quota) this needs no API call.
		const fromIndex = async () => (await ctx.index.all())?.filter((m) => !m.isDeleted && m.tag?.includes(name));
		const repo = await ctx.repo();
		// The search API has its own quota (10 requests per minute signed out), so it spares the 60 calls per hour of the
		// plain list. Up to 1000 results; a failure (e.g. the minute is used up) is not final, the caller tries the next way.
		const fromSearch = async (): Promise<DocMeta[]> => {
			if (ctx.now() < this.#searchBlockedUntil) throw new Error('search quota used up, waiting for its reset');
			const metas: DocMeta[] = [];
			try {
				for (let page = 1; page <= 10; page++) {
					const { items, total_count } = await repo.searchIssuesByLabel(name, page);
					metas.push(...items.map((i) => ctx.toMeta(i)));
					if (items.length < 100 || metas.length >= total_count) break;
				}
			} catch (e) {
				if (isRateLimited(e)) this.#searchBlockedUntil = ctx.now() + retryAfterMs(e as HttpError, ctx.now());
				throw e;
			}
			return metas;
		};
		const fromList = async (): Promise<DocMeta[]> => {
			const metas: DocMeta[] = [];
			for (let page = 1; ; page++) {
				const issues = await repo.issue.list({ state: 'open', labels: name, per_page: 100, page, sort: 'updated' });
				metas.push(...issues.map((i) => ctx.toMeta(i)));
				if (issues.length < 100) return metas;
			}
		};

		return ctx.withFallbacks({
			signedOut: [
				fromIndex,
				// no index: spend the search quota, not the 60 per hour
				() =>
					fromSearch().catch((e) => {
						log.warn('label search failed, trying the issue list', e);
						return undefined;
					}),
			],
			api: fromList,
			// the core quota is gone, the search one is separate
			rateLimited: [fromIndex, () => fromSearch().catch(() => undefined)],
		});
	}

	async search(query: string): Promise<SearchHit[]> {
		const repo = await this.ctx.repo();
		// GitHub's code search needs a signed-in user (401 otherwise), the issue search does not. One failing part must not
		// lose the other: only when every part fails is the error thrown.
		const [issuesR, filesR] = await Promise.allSettled([
			repo.searchIssue(query),
			credentials.peek() ? repo.searchCode(query) : Promise.resolve({ items: [] }),
		]);
		if (issuesR.status === 'rejected' && filesR.status === 'rejected') throw issuesR.reason;
		if (issuesR.status === 'rejected') log.warn('issue search failed', issuesR.reason);
		if (filesR.status === 'rejected') log.warn('code search failed', filesR.reason);
		const issues = issuesR.status === 'fulfilled' ? issuesR.value : { items: [] };
		const files = filesR.status === 'fulfilled' ? filesR.value : { items: [] };
		type Item = { number?: number; name?: string; score: number; title?: string; text_matches?: unknown };
		const fromFiles: SearchHit[] = (files.items as Item[]).map((item) => {
			const { id, sanitizedTitle } = parseDocumentName(item.name!);
			return { id, score: item.score, title: sanitizedTitle, text_matches: item.text_matches, source: 'netFile' };
		});
		for (const item of issues.items as Item[]) {
			const hit: SearchHit = { id: +item.number!, score: item.score, title: item.title!, text_matches: item.text_matches, source: 'netIssue' };
			const found = fromFiles.find((f) => f.id === hit.id);
			if (found) found.title = hit.title;
			else fromFiles.push(hit);
		}
		return fromFiles;
	}
}
