// Port of `GithubCache`: the farthest cache level, implementing `NextCache` over `github/repository.ts`.
// Doc meta lives in issues (a closed issue means a deleted doc), doc content in `documents/<id>.<format>`.
import { HttpError } from '../lib/http.ts';
import { Logger } from '../lib/logger.ts';
import type { Issue, Label } from '../github/issues.ts';
import type { LabelData } from '../github/labels.ts';
import type { Commit } from '../github/model.ts';
import { credentials } from '../github/auth.ts';
import type { Repository } from '../github/repository.ts';
import { uploadPath } from '../lib/upload.ts';
import { splitHeadMeta } from '../markdown/render.ts';
import { issueToDocMeta, metaFromContent, getTitle, parseDocumentName, sanitizeTitle } from './doc-meta.ts';
import { IndexReader } from './index-reader.ts';
import type { Doc, DocContent, DocMeta, NextCache } from './model.ts';

export const DOCUMENTS_FOLDER_NAME = 'documents';
export const GITHUB_PAGE_SIZE = 50;
/** After this long the remembered highest id is dropped so the first page is read again. */
export const FIRST_PAGE_REFRESH_MS = 5 * 60 * 1000;

const log = Logger('github-cache');

export interface SearchHit {
	id: number;
	score: number;
	title: string;
	text_matches?: unknown;
	source: 'netIssue' | 'netFile';
}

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

const commitMessage = (title: string, version?: string, change?: string): string =>
	`${title}${version ? `, ver: ${version}` : ''}${change ? `, change: ${change}` : ''}`;

const is404 = (e: unknown): boolean => e instanceof HttpError && e.status === 404;
/** GitHub answers 403 (or 429) when the API quota is used up; anonymous callers get 60 calls per hour. */
const TAG_CACHE_MS = 30_000;

/** How long GitHub asks us to wait: `retry-after` (seconds), else `x-ratelimit-reset` (epoch seconds), else a minute. */
function retryAfterMs(e: HttpError, now = Date.now()): number {
	const after = Number(e.headers.get('retry-after'));
	if (after > 0) return after * 1000;
	const reset = Number(e.headers.get('x-ratelimit-reset'));
	if (reset > 0) return Math.max(1000, reset * 1000 - now);
	return 60_000;
}

const isRateLimited = (e: unknown): boolean => e instanceof HttpError && (e.status === 403 || e.status === 429);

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

export class GithubCache implements NextCache {
	#highestId: number | undefined;
	#highestIdAt = 0;

	constructor(
		private readonly repo: Repository | (() => Promise<Repository>),
		private readonly options: GithubCacheOptions,
	) {}

	/** A repository, or a function that opens it on first use (so the app can start offline). */
	async #repo(): Promise<Repository> {
		return typeof this.repo === 'function' ? this.repo() : this.repo;
	}

	#now = () => (this.options.now ?? Date.now)();

	#toMeta(issue: Issue): DocMeta {
		const { meta, labels } = issueToDocMeta(issue);
		this.options.onLabels?.(labels);
		return meta;
	}

	/** Creates the doc: an issue (a closed one is reused) for the id, the file, and the meta in the issue body. */
	async create(content: string, format: string): Promise<Doc> {
		const repo = await this.#repo();
		const title = getTitle(content);
		const closed = await repo.issue.list({ state: 'closed' });
		const reused = closed.length > 0;
		const issue = reused ? closed[closed.length - 1]! : await repo.issue.create({ title });
		log.debug(reused ? 'reused closed issue' : 'created issue', issue.number);
		const id = issue.number;
		try {
			const path = `${DOCUMENTS_FOLDER_NAME}/${id}.${format}`;
			const message = commitMessage(title, '1.0.0', 'create document');
			let file;
			try {
				file = await repo.newFile(path, content, message);
			} catch (e) {
				if (!(e instanceof HttpError) || e.status !== 422) throw e;
				// the file is already there (a reused issue number): overwrite it
				// a 422 for another reason must not turn into a confusing 404 from this lookup
				const { sha } = await repo.getSha(path).catch((err) => {
					throw err instanceof HttpError && err.status === 404 ? e : err;
				});
				file = await repo.updateFile(path, content, sha, message);
			}
			const url = this.options.contentUrl(id, title, format);
			const { meta, metaStr } = metaFromContent(id, content, url, format, new Date(issue.created_at), new Date(issue.updated_at));
			await repo.issue.edit(id, { title, state: 'open', body: metaStr });
			return { meta, content: { id, content, sha: file.content!.sha, format, isDeleted: false } };
		} catch (e) {
			await repo.issue.edit(id, { state: 'closed' }).catch((err) => log.error('could not close issue after failed create', err));
			throw e;
		}
	}

	/**
	 * Metas around `key` as one list (newest first, duplicates removed). `key` undefined or `Number.MAX_VALUE`
	 * reads from the first page. The old version emitted page by page; callers only need the union.
	 */
	async readBulkMeta(key: number | undefined, isBelowKey: boolean): Promise<DocMeta[]> {
		// Signed out: the index file lists every doc with no API call. Without one, the API is tried (anonymous quota).
		const fromIndex = async (): Promise<DocMeta[] | undefined> => {
			const page = await this.#index.page(key, isBelowKey);
			if (!page) return undefined;
			const labels = await this.#index.labels();
			if (labels) this.options.onLabels?.(labels);
			if (page.metas.length > 0) this.options.onIdRange?.(page.range);
			return page.metas;
		};
		if (this.#usesRaw()) {
			const metas = await fromIndex();
			if (metas) return metas;
		}
		try {
			return await this.#readBulkMetaApi(key, isBelowKey);
		} catch (e) {
			if (!isRateLimited(e)) throw e;
			const metas = await fromIndex(); // signed in but out of quota
			if (!metas) throw e;
			log.warn('API quota used up, listing docs from the index file');
			return metas;
		}
	}

	#usesRaw(): boolean {
		return (this.options.useRaw ?? (() => !credentials.peek()))();
	}

	/** The sharded index files through the raw endpoint, kept for the first-page refresh time. */
	#indexReader?: IndexReader;
	get #index(): IndexReader {
		return (this.#indexReader ??= new IndexReader({
			read: async (path) => (await (await this.#repo()).getContentsRaw(path)).content,
			now: () => this.#now(),
			ttl: FIRST_PAGE_REFRESH_MS,
			pageSize: GITHUB_PAGE_SIZE,
		}));
	}

	async #readBulkMetaApi(key: number | undefined, isBelowKey: boolean): Promise<DocMeta[]> {
		const repo = await this.#repo();
		const fresh = key === undefined || key === Number.MAX_VALUE;
		if (fresh || (this.#highestId !== undefined && this.#now() - this.#highestIdAt > FIRST_PAGE_REFRESH_MS)) this.#highestId = undefined;

		const getPage = async (page: number): Promise<DocMeta[]> => {
			// closed issues are included so they can be marked deleted
			const issues = await repo.issue.list({ state: 'all', page, per_page: GITHUB_PAGE_SIZE, sort: 'created' });
			if (page === 1 && issues.length > 0) {
				this.#highestId = issues[0]!.number;
				this.#highestIdAt = this.#now();
			}
			return issues.map((i) => this.#toMeta(i));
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
			this.options.onIdRange?.({ high: Math.max(...unique.map((m) => m.id)), low: Math.min(...unique.map((m) => m.id)) - 1 });
		}
		return unique;
	}

	/**
	 * The issue holds the full meta (dates, labels). When the API quota is used up, a meta is built from the doc file
	 * on the raw endpoint instead: title, summary, picture and head meta only; the dates are unknown (epoch), so any
	 * cached meta with real dates wins over it.
	 */
	async readMeta(id: number): Promise<DocMeta> {
		const repo = await this.#repo();
		// The index file has the real dates and labels and costs no API call: first choice signed out, fallback when limited.
		const fromIndex = () => this.#index.find(id);
		if (this.#usesRaw()) {
			const found = await fromIndex();
			if (found) return found;
		}
		try {
			return this.#toMeta(await repo.issue.get(id));
		} catch (e) {
			if (!isRateLimited(e)) throw e;
			const found = await fromIndex();
			if (found) return found;
			log.warn(`API quota used up, building the meta of ${id} from its file`);
			try {
				const { content } = await repo.getContentsRaw(`${DOCUMENTS_FOLDER_NAME}/${id}.md`);
				const { meta: head } = splitHeadMeta(content);
				const epoch = new Date(0);
				const old = { version: head.version, subPage: head.subPage, enable: head.enable, tag: head.tag } as DocMeta;
				return metaFromContent(id, content, this.options.contentUrl(id, getTitle(content), 'md'), 'md', epoch, epoch, old).meta;
			} catch {
				throw e; // the original error is the useful one
			}
		}
	}

	/**
	 * Reads `documents/<id>.<format>`. On 404 it asks the issue for the real format/title (and whether the doc was
	 * deleted), then tries `<Title>_<id>.<format>` and finally the bare `<id>`. Deleted docs return `isDeleted`.
	 */
	async readContent(id: number, format: string): Promise<DocContent> {
		const repo = await this.#repo();
		let state = 0;
		const useRaw = (this.options.useRaw ?? (() => !credentials.peek()))();
		// Signed out (or out of quota) reads the file from the raw endpoint, which has no API limit.
		const fetchFile = async (path: string): Promise<{ content?: string; sha: string }> => {
			if (useRaw) return repo.getContentsRaw(path);
			try {
				return (await repo.getContents(path)) as { content?: string; sha: string };
			} catch (e) {
				if (isRateLimited(e)) return repo.getContentsRaw(path);
				throw e;
			}
		};
		const get = async (fmt: string, isDeleted = false, title?: string): Promise<DocContent> => {
			if (isDeleted) return { id, content: '', sha: '', format: fmt, isDeleted: true };
			const path = `${DOCUMENTS_FOLDER_NAME}/${title ? `${sanitizeTitle(title)}_` : ''}${id}${fmt ? `.${fmt}` : ''}`;
			try {
				const c = await fetchFile(path);
				return { id, content: c.content ?? '', sha: c.sha, format: fmt, isDeleted: false };
			} catch (e) {
				if (!is404(e)) throw e;
				if (state === 0) {
					state = 1;
					let meta: DocMeta;
					try {
						meta = await this.readMeta(id); // someone may have renamed or deleted it
					} catch (metaError) {
						if (!isRateLimited(metaError)) throw metaError;
						state = 2; // cannot ask: only the bare name is left to try
						return get('');
					}
					return get(meta.format, meta.isDeleted, meta.title);
				}
				if (fmt && state === 1) {
					state = 2;
					return get('');
				}
				throw new Error(`could not get content of id: ${id}, format: ${format}`);
			}
		};
		return get(format);
	}

	/** Commits the file (needs the stored sha), then writes the new meta into the issue. */
	async update(docMeta: DocMeta, docContent: DocContent, changeLog: string): Promise<Doc> {
		const repo = await this.#repo();
		const { id, content, format, sha } = docContent;
		const title = docMeta.title;
		const message = commitMessage(title, splitHeadMeta(content).meta.version, changeLog);
		const file = await repo.updateFile(`${DOCUMENTS_FOLDER_NAME}/${id}.${format}`, content, sha, message);

		// remove the legacy `<Title>_<id>.<format>` file if there is one (best effort)
		const oldPath = `${DOCUMENTS_FOLDER_NAME}/${sanitizeTitle(title)}_${id}.${format}`;
		void repo.delFile(oldPath).catch((e) => {
			if (!is404(e)) log.warn('could not delete the legacy file', oldPath, e);
		});

		const url = this.options.contentUrl(id, title, format);
		const { meta, metaStr } = metaFromContent(id, content, url, format, docMeta.createDate, new Date(file.commit.committer.date), docMeta);
		await repo.issue.edit(meta.id, { title, body: metaStr, labels: meta.tag });
		return { meta, content: { id: meta.id, content, sha: file.content!.sha, format, isDeleted: false } };
	}

	/** Closes the issue and deletes the file (already gone elsewhere is fine). */
	async delete(id: number): Promise<void> {
		const repo = await this.#repo();
		const issue = await repo.issue.edit(id, { state: 'closed' });
		const { format } = this.#toMeta(issue);
		try {
			await repo.delFile(`${DOCUMENTS_FOLDER_NAME}/${id}.${format}`);
		} catch (e) {
			if (!is404(e)) throw e;
		}
	}

	/** Issue title search merged with file content search; titles from issues win. */
	/**
	 * Uploads a file (already base64) to `documents/<id>/<sub folder>/<date>-<name>` and returns the url to link to.
	 * Needs a signed-in user; a failure is thrown, nothing is retried.
	 */
	async uploadFile(docId: number, subFolder: string, fileName: string, base64: string): Promise<string> {
		const repo = await this.#repo();
		const path = uploadPath(DOCUMENTS_FOLDER_NAME, docId, subFolder, fileName);
		const result = await repo.newBinaryFile(path, base64, `upload ${subFolder} for doc ${docId}`);
		const url = result.content?.download_url;
		if (!url) throw new Error('GitHub did not return the address of the uploaded file.');
		return url;
	}

	/** The text of a doc's file as of a commit (read-only; goes through the raw endpoint, which has no API limit). */
	async readVersion(id: number, format: string, ref: string, signal?: AbortSignal): Promise<string> {
		const repo = await this.#repo();
		return (await repo.getContentsRaw(`${DOCUMENTS_FOLDER_NAME}/${id}.${format}`, ref, signal)).content;
	}

	/** One commit (message, date, author), for the banner of an old version. */
	async readCommit(sha: string): Promise<Commit> {
		return (await this.#repo()).getCommit(sha);
	}

	/** Commits that touched a doc's file, newest first. */
	async history(id: number, format: string): Promise<Commit[]> {
		const repo = await this.#repo();
		return repo.listCommits({ path: `${DOCUMENTS_FOLDER_NAME}/${id}.${format}` });
	}

	/** All labels of the repository (the tags), also handed to `onLabels` so the tag store learns them. */
	async listLabels(): Promise<Label[]> {
		if (this.#usesRaw()) {
			const labels = await this.#index.labels(); // signed out: the manifest carries the labels, no API call
			if (labels) {
				this.options.onLabels?.(labels);
				return labels;
			}
		}
		try {
			const labels = await (await this.#repo()).label.list();
			this.options.onLabels?.(labels);
			return labels;
		} catch (e) {
			const labels = isRateLimited(e) ? await this.#index.labels() : undefined;
			if (!labels) throw e;
			this.options.onLabels?.(labels);
			return labels;
		}
	}

	async createLabel(data: LabelData): Promise<Label> {
		const label = await (await this.#repo()).label.create(data);
		this.options.onLabels?.([label]);
		return label;
	}

	/** Renames and/or recolors a label; GitHub keeps it on the docs that have it. */
	async editLabel(name: string, data: Partial<LabelData> & { newName?: string }): Promise<Label> {
		const label = await (await this.#repo()).label.edit(name, data);
		this.options.onLabels?.([label]);
		return label;
	}

	/** Deletes the label, which also removes it from every doc that has it. */
	async deleteLabel(name: string): Promise<void> {
		await (await this.#repo()).label.delete(name);
	}

	/** The open docs that carry the tag (all pages), newest first. */
	docsWithTag(name: string): Promise<DocMeta[]> {
		// Hopping between tags (or the cloud and the search page asking the same) must not repeat the calls.
		const hit = this.#tagCache.get(name);
		if (hit && this.#now() - hit.at < TAG_CACHE_MS) return hit.result;
		const result = this.#docsWithTag(name);
		this.#tagCache.set(name, { at: this.#now(), result });
		result.catch(() => this.#tagCache.delete(name)); // a failure is not worth remembering
		return result;
	}

	/** Forgets the remembered docs of a tag (a doc got or lost it), so the next read asks again. */
	forgetTag(name: string): void {
		this.#tagCache.delete(name);
	}

	#tagCache = new Map<string, { at: number; result: Promise<DocMeta[]> }>();
	/** The search API refuses calls until this time (ms) after a 403/429; its reset header says when. */
	#searchBlockedUntil = 0;

	async #docsWithTag(name: string): Promise<DocMeta[]> {
		// The index lists the tags of every doc (all shards are read, once per refresh time), so signed out (or out of
		// quota) this needs no API call.
		const fromIndex = async () => (await this.#index.all())?.filter((m) => !m.isDeleted && m.tag?.includes(name));
		const repo = await this.#repo();
		// The search API has its own quota (10 requests per minute signed out), so it spares the 60 calls per hour of the
		// plain list. Up to 1000 results; a failure (e.g. the minute is used up) is not final, the caller tries the next way.
		const fromSearch = async (): Promise<DocMeta[]> => {
			if (this.#now() < this.#searchBlockedUntil) throw new Error('search quota used up, waiting for its reset');
			const metas: DocMeta[] = [];
			try {
				for (let page = 1; page <= 10; page++) {
					const { items, total_count } = await repo.searchIssuesByLabel(name, page);
					metas.push(...items.map((i) => this.#toMeta(i)));
					if (items.length < 100 || metas.length >= total_count) break;
				}
			} catch (e) {
				if (isRateLimited(e)) this.#searchBlockedUntil = this.#now() + retryAfterMs(e as HttpError, this.#now());
				throw e;
			}
			return metas;
		};
		const fromList = async (): Promise<DocMeta[]> => {
			const metas: DocMeta[] = [];
			for (let page = 1; ; page++) {
				const issues = await repo.issue.list({ state: 'open', labels: name, per_page: 100, page, sort: 'updated' });
				metas.push(...issues.map((i) => this.#toMeta(i)));
				if (issues.length < 100) return metas;
			}
		};

		if (this.#usesRaw()) {
			const found = await fromIndex();
			if (found) return found;
			try {
				return await fromSearch(); // no index: spend the search quota, not the 60 per hour
			} catch (e) {
				log.warn('label search failed, trying the issue list', e);
			}
			return fromList();
		}
		try {
			return await fromList();
		} catch (e) {
			if (!isRateLimited(e)) throw e;
			const found = await fromIndex();
			if (found) return found;
			try {
				return await fromSearch(); // the core quota is gone, the search one is separate
			} catch {
				throw e; // the original error is the useful one
			}
		}
	}

	async search(query: string): Promise<SearchHit[]> {
		const repo = await this.#repo();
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
