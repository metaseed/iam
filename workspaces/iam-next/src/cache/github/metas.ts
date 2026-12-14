// Doc metas: the list pages (newest first) and a single doc's meta. They live in issues; the index file is the free
// alternative signed out or when the API quota is gone.
import { Logger } from '../../lib/logger.ts';
import { splitHeadMeta } from '../../markdown/render.ts';
import { getTitle, metaFromContent } from '../doc-meta.ts';
import type { DocMeta } from '../model.ts';
import { DOCUMENTS_FOLDER_NAME, FIRST_PAGE_REFRESH_MS, GITHUB_PAGE_SIZE, type GithubContext } from './context.ts';

const log = Logger('github-cache');

/** Which GitHub pages (1 based) hold the ids around `id`; mirrors the old page heuristics. */
export function pagesFor(id: number, highestId: number, isBelowKey: boolean): number[] {
	const ratio = (highestId - id + 1) / GITHUB_PAGE_SIZE;
	const page = Math.ceil(ratio);
	const nearFloor = ratio % 1 < 0.5;
	const first = page === 1;
	const last = page === Math.ceil(highestId / GITHUB_PAGE_SIZE);
	if (first && (!isBelowKey || nearFloor)) return [1];
	if (last && (isBelowKey || !nearFloor)) return [page];
	if (isBelowKey && !nearFloor) return [page, page + 1];
	if (!isBelowKey && nearFloor) return [page - 1, page];
	return [page];
}

export class GithubMetas {
	#highestId: number | undefined;
	#highestIdAt = 0;

	constructor(private readonly ctx: GithubContext) {}

	/**
	 * Metas around `key` as one list (newest first, duplicates removed). `key` undefined or `Number.MAX_VALUE`
	 * reads from the first page. The old version emitted page by page; callers only need the union.
	 */
	async readBulkMeta(key: number | undefined, isBelowKey: boolean): Promise<DocMeta[]> {
		const { ctx } = this;
		const fromIndex = async (): Promise<DocMeta[] | undefined> => {
			const page = await ctx.index.page(key, isBelowKey);
			if (!page) return undefined;
			const labels = await ctx.index.labels();
			if (labels) ctx.options.onLabels?.(labels);
			if (page.metas.length > 0) ctx.options.onIdRange?.(page.range);
			return page.metas;
		};
		return ctx.withFallbacks({
			signedOut: [fromIndex],
			api: () => this.#readBulkMetaApi(key, isBelowKey),
			rateLimited: [
				async () => {
					const metas = await fromIndex(); // signed in but out of quota
					if (metas) log.warn('API quota used up, listing docs from the index file');
					return metas;
				},
			],
		});
	}

	/**
	 * The issue holds the full meta (dates, labels). When the API quota is used up, a meta is built from the doc file
	 * on the raw endpoint instead: title, summary, picture and head meta only; the dates are unknown (epoch), so any
	 * cached meta with real dates wins over it.
	 */
	async readMeta(id: number): Promise<DocMeta> {
		const { ctx } = this;
		// The index file has the real dates and labels and costs no API call: first choice signed out, fallback when limited.
		const fromIndex = () => ctx.index.find(id);
		return ctx.withFallbacks({
			signedOut: [fromIndex],
			api: async () => ctx.toMeta(await (await ctx.repo()).issue.get(id)),
			rateLimited: [
				fromIndex,
				async () => {
					log.warn(`API quota used up, building the meta of ${id} from its file`);
					try {
						const { content } = await (await ctx.repo()).getContentsRaw(`${DOCUMENTS_FOLDER_NAME}/${id}.md`);
						const { meta: head } = splitHeadMeta(content);
						const epoch = new Date(0);
						const old = { version: head.version, subPage: head.subPage, enable: head.enable, tag: head.tag } as DocMeta;
						return metaFromContent(id, content, ctx.options.contentUrl(id, getTitle(content), 'md'), 'md', epoch, epoch, old).meta;
					} catch {
						return undefined; // the original error is the useful one
					}
				},
			],
		});
	}

	async #readBulkMetaApi(key: number | undefined, isBelowKey: boolean): Promise<DocMeta[]> {
		const { ctx } = this;
		const repo = await ctx.repo();
		const fresh = key === undefined || key === Number.MAX_VALUE;
		if (fresh || (this.#highestId !== undefined && ctx.now() - this.#highestIdAt > FIRST_PAGE_REFRESH_MS)) this.#highestId = undefined;

		const getPage = async (page: number): Promise<DocMeta[]> => {
			// closed issues are included so they can be marked deleted
			const issues = await repo.issue.list({ state: 'all', page, per_page: GITHUB_PAGE_SIZE, sort: 'created' });
			if (page === 1 && issues.length > 0) {
				this.#highestId = issues[0]!.number;
				this.#highestIdAt = ctx.now();
			}
			return issues.map((i) => ctx.toMeta(i));
		};

		const metas: DocMeta[] = [];
		let loadedFirst: DocMeta[] | undefined;
		if (this.#highestId === undefined) {
			loadedFirst = await getPage(1);
			metas.push(...loadedFirst);
		}
		const highestId = this.#highestId;
		if (highestId === undefined) return metas; // no issues at all

		const id = fresh ? highestId : key!;
		for (const page of pagesFor(id, highestId, isBelowKey)) {
			if (page === 1 && loadedFirst) continue;
			if (page < 1) continue;
			try {
				metas.push(...(await getPage(page)));
			} catch (e) {
				if (metas.length === 0) throw e;
				// Keep what was read so far (the old version had stored earlier pages already).
				log.warn(`page ${page} failed, returning the pages read so far`, e);
				break;
			}
		}

		const seen = new Set<number>();
		const unique = metas.filter((m) => !seen.has(m.id) && !!seen.add(m.id));
		if (unique.length > 0) {
			ctx.options.onIdRange?.({ high: Math.max(...unique.map((m) => m.id)), low: Math.min(...unique.map((m) => m.id)) - 1 });
		}
		return unique;
	}
}
