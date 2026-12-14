// Port of `GithubCache`: the farthest cache level, implementing `NextCache` over `github/repository.ts`.
// Doc meta lives in issues (a closed issue means a deleted doc), doc content in `documents/<id>.<format>`.
//
// This is a thin facade; the work is split by concern in `github/`:
//   docs.ts (files, history, create/delete), metas.ts (issue metas, list pages), labels.ts (tags),
//   search.ts (by tag, by text), context.ts (shared repository, clock, and the "which source first" rule).
import type { Label } from '../github/issues.ts';
import type { LabelData } from '../github/labels.ts';
import type { Commit } from '../github/model.ts';
import type { Repository } from '../github/repository.ts';
import { GithubContext, type GithubCacheOptions } from './github/context.ts';
import { GithubDocs } from './github/docs.ts';
import { GithubLabels } from './github/labels.ts';
import { GithubMetas } from './github/metas.ts';
import { GithubSearch, type SearchHit } from './github/search.ts';
import type { Doc, DocContent, DocMeta, NextCache } from './model.ts';

export { DOCUMENTS_FOLDER_NAME, FIRST_PAGE_REFRESH_MS, GITHUB_PAGE_SIZE, type GithubCacheOptions } from './github/context.ts';
export { pagesFor } from './github/metas.ts';
export type { SearchHit } from './github/search.ts';

export class GithubCache implements NextCache {
	readonly #docs: GithubDocs;
	readonly #metas: GithubMetas;
	readonly #labels: GithubLabels;
	readonly #search: GithubSearch;

	constructor(
		private readonly repo: Repository | (() => Promise<Repository>),
		options: GithubCacheOptions,
	) {
		const ctx = new GithubContext(repo, options);
		this.#metas = new GithubMetas(ctx);
		this.#docs = new GithubDocs(ctx, this.#metas);
		this.#labels = new GithubLabels(ctx);
		this.#search = new GithubSearch(ctx);
	}

	create(content: string, format: string): Promise<Doc> {
		return this.#docs.create(content, format);
	}
	readContent(id: number, format: string): Promise<DocContent> {
		return this.#docs.readContent(id, format);
	}
	update(docMeta: DocMeta, docContent: DocContent, changeLog: string): Promise<Doc> {
		return this.#docs.update(docMeta, docContent, changeLog);
	}
	delete(id: number): Promise<void> {
		return this.#docs.delete(id);
	}
	uploadFile(docId: number, subFolder: string, fileName: string, base64: string): Promise<string> {
		return this.#docs.uploadFile(docId, subFolder, fileName, base64);
	}
	readVersion(id: number, format: string, ref: string, signal?: AbortSignal): Promise<string> {
		return this.#docs.readVersion(id, format, ref, signal);
	}
	readCommit(sha: string): Promise<Commit> {
		return this.#docs.readCommit(sha);
	}
	history(id: number, format: string): Promise<Commit[]> {
		return this.#docs.history(id, format);
	}

	readBulkMeta(key: number | undefined, isBelowKey: boolean): Promise<DocMeta[]> {
		return this.#metas.readBulkMeta(key, isBelowKey);
	}
	readMeta(id: number): Promise<DocMeta> {
		return this.#metas.readMeta(id);
	}

	listLabels(): Promise<Label[]> {
		return this.#labels.listLabels();
	}
	createLabel(data: LabelData): Promise<Label> {
		return this.#labels.createLabel(data);
	}
	editLabel(name: string, data: Partial<LabelData> & { newName?: string }): Promise<Label> {
		return this.#labels.editLabel(name, data);
	}
	deleteLabel(name: string): Promise<void> {
		return this.#labels.deleteLabel(name);
	}

	docsWithTag(name: string): Promise<DocMeta[]> {
		return this.#search.docsWithTag(name);
	}
	forgetTag(name: string): void {
		this.#search.forgetTag(name);
	}
	search(query: string): Promise<SearchHit[]> {
		return this.#search.search(query);
	}
}
