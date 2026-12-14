// The one door to a data source (a GitHub repository with its caches: store -> IndexedDB -> GitHub). Sessions and the doc
// pages talk to a `Repo` in terms of docs ("load this doc", "the history of that one"); only here is it known that a
// store, a store cache and a GitHub cache exist, and which of them answers.
import { computed, type ReadableSignal } from '@std-ui/core';
import type { Caches } from '../caches.ts';
import type { DocContent, DocMeta } from '../cache/model.ts';
import type { Commit } from '../github/model.ts';
import { createDocEdit, type DocEdit } from '../session/doc-edit.ts';
import { createMergedSearch, type MergedSearch } from '../search/merged-search.ts';
import { searchPart } from '../search/docs-search.ts';
import { createDocList } from '../pages/doc-list.ts';
import { createDocTree } from '../pages/doc-tree.ts';
import { createTagActions } from '../tags/tag-actions.ts';
import { NEW_DOC_ID } from '../store/const.ts';
import type { DocStatus, Tag } from '../store/doc-store.ts';

export class Repo {
	readonly #caches: Caches;
	#docSearch?: MergedSearch;

	constructor(caches: Caches) {
		this.#caches = caches;
	}

	/** Names the source (`user/repo`, lower case); how a merged list or search tells the sources apart. */
	get key(): string {
		return this.#caches.key;
	}

	// ---- reading what is in memory (reactive when read in a template) ----

	content(id: number): DocContent | undefined {
		return this.#caches.store.contents.getByKey(id);
	}

	meta(id: number): DocMeta | undefined {
		return this.#caches.store.metas.getByKey(id);
	}

	tag(name: string): Tag | undefined {
		return this.#caches.store.tags.getByKey(name);
	}

	/** Where a doc sits in the caches: not yet in IndexedDB, not yet on GitHub, or being sent. */
	status(id: number): DocStatus | undefined {
		return this.#caches.store.statusOf(id);
	}

	/** The meta of a doc as a signal. */
	metaSignal(id: number): ReadableSignal<DocMeta | undefined> {
		return computed(() => this.#caches.store.metas.getByKey(id));
	}

	// ---- loading (store -> IndexedDB -> GitHub) ----

	/** Reads a doc; a cached copy is usable at once, a newer one follows. Throws when the doc does not exist. */
	async loadContent(id: number, format: string): Promise<void> {
		for await (const _ of this.#caches.storeCache.readContent(id, format));
		if (!this.#caches.store.getContent(id)) throw new Error(`Doc ${id} was not found.`);
	}

	/** Reads the doc again; true when its text changed. */
	async reload(id: number, format: string): Promise<boolean> {
		const before = this.content(id)?.content;
		for await (const _ of this.#caches.storeCache.readContent(id, format));
		return this.content(id)?.content !== before;
	}

	/** Reads the metas of docs the store may not have yet; a failure is logged, not thrown. */
	async loadMetas(ids: readonly number[]): Promise<void> {
		await Promise.all(ids.map(async (id) => {
			try { for await (const _ of this.#caches.storeCache.readMeta(id)); } catch (e) { console.warn('meta', id, e); }
		}));
	}

	/** The text of a doc as of a commit. */
	readVersion(id: number, format: string, sha: string, signal?: AbortSignal): Promise<string> {
		return this.#caches.githubCache.readVersion(id, format, sha, signal);
	}

	readCommit(sha: string): Promise<Commit | undefined> {
		return this.#caches.githubCache.readCommit(sha);
	}

	/** The commits of a doc, newest first. */
	history(id: number, format: string): Promise<Commit[]> {
		return this.#caches.githubCache.history(id, format);
	}

	// ---- editing ----

	/** Starts a draft in memory (nothing is created remotely until it is saved). Returns its id. */
	createDraft(): number {
		this.#caches.storeCache.createDraft();
		return NEW_DOC_ID;
	}

	/** The editing logic of one doc (a draft or a doc already loaded). */
	edit(id: number): DocEdit {
		return createDocEdit({ store: this.#caches.store, storeCache: this.#caches.storeCache, id });
	}

	/** The repository's labels are the tags to pick from (and give the chips their colors). */
	prefetchLabels(): void {
		void this.#caches.githubCache.listLabels().catch((e) => console.warn('tags: labels', e));
	}

	/** What the tag manager may do for the docs of this source. */
	tagActions(src: string | undefined) {
		const { store, storeCache, githubCache } = this.#caches;
		return createTagActions({ store, storeCache, githubCache, src });
	}

	/** The search the add-subpage popup shows (one per repo). */
	docSearch(): MergedSearch {
		return (this.#docSearch ??= createMergedSearch([this.searchPart()]));
	}

	/** The paged list of docs of this source (home page). */
	docList() {
		return createDocList({ store: this.#caches.store, storeCache: this.#caches.storeCache });
	}

	/** The tree of sub pages under `rootId`. */
	docTree(rootId: number) {
		return createDocTree({ store: this.#caches.store, storeCache: this.#caches.storeCache, rootId });
	}

	/** This source's part of the merged search (search page). */
	searchPart() {
		return searchPart(this.#caches);
	}

	/** Stores an image next to a doc on GitHub; returns its url. */
	uploadImage(id: number, name: string, base64: string): Promise<string> {
		return this.#caches.githubCache.uploadFile(id, 'image', name, base64);
	}
}
