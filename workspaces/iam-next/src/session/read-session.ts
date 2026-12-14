// One open doc, as a page and its widgets see it. A session owns everything that is about the doc and not about the
// page drawing it: where it is read from, which version it shows, its text, meta and commits. The doc page uses a
// `ReadSession`; the editor uses an `EditSession` (which extends this), so a widget written against a `ReadSession`
// works in both modes and the two cannot drift apart.
import { computed, state, type ReadableSignal } from '@std-ui/core';
import type { Repo } from '../repo/repo.ts';
import type { DocMeta } from '../cache/model.ts';
import type { Commit } from '../github/model.ts';
import type { Tag } from '../store/doc-store.ts';
import type { EditActions } from './edit-actions.ts';
import { docHref } from '../lib/doc-link.ts';

/** Names a doc: ids are only unique inside a source (`src`, absent for the default one). */
export interface DocKey {
	/** Absent for a doc that is not saved yet. */
	id: number | undefined;
	format: string;
	src?: string;
	/** A commit sha: the session shows the doc as of that commit, read-only. */
	ver?: string;
}

export interface SessionDeps {
	repo: Repo;
	/** Goes to an app url through the router. */
	navigate: (url: string) => void;
}

export class ReadSession {
	readonly repo: Repo;
	readonly key: DocKey;
	protected readonly navigate: (url: string) => void;

	/** The text of the doc at `key.ver`; the store keeps only the newest version. */
	readonly versionText = state<string | undefined>(undefined);
	/** The commit at `key.ver`, for the banner (best effort: the doc shows without it). */
	readonly versionCommit = state<Commit | undefined>(undefined);
	/** Where the doc sits in the caches: not yet in IndexedDB (isStoreDirty), not yet on GitHub (isDbDirty), or being sent (isSyncing). */
	readonly status = computed(() => {
		const id = this.storeId;
		return id === undefined ? undefined : this.repo.status(id);
	});
	/** True while a refresh is running. */
	readonly refreshing = state(false);

	/** The text to show (undefined until it is loaded). */
	readonly text: ReadableSignal<string | undefined> = computed(() => this.currentText());

	constructor({ repo, navigate }: SessionDeps, key: DocKey) {
		this.repo = repo;
		this.navigate = navigate;
		this.key = key;
	}

	/** The id the doc has in the store (a draft has one before it has a real id). */
	protected get storeId(): number | undefined {
		return this.key.id;
	}

	get isOldVersion(): boolean {
		return !!this.key.ver;
	}

	/** Where `text` comes from. */
	protected currentText(): string | undefined {
		const { id, ver } = this.key;
		if (ver) return this.versionText.get();
		return id === undefined ? undefined : this.repo.content(id)?.content;
	}

	/** Reads the doc (store -> IndexedDB -> GitHub); a cached copy is usable at once, a newer one follows. */
	async load(signal?: AbortSignal): Promise<void> {
		const { id, format, ver } = this.key;
		if (id === undefined) throw new Error('This doc is not saved yet.');
		if (ver) {
			void this.repo.readCommit(ver).then((c) => this.versionCommit.set(c), (e) => console.warn('commit', e));
			void this.repo.loadMetas([id]); // for "Created", which the old text does not carry
			this.versionText.set(await this.repo.readVersion(id, format, ver, signal));
			return;
		}
		await this.repo.loadContent(id, format); // cached copy first, then a newer one
	}
	/** Reads the doc again (cached copy, then GitHub); true when a newer version came. */
	async refresh(): Promise<boolean> {
		const { id, format } = this.key;
		if (this.refreshing.peek() || id === undefined) return false;
		this.refreshing.set(true);
		try {
			return await this.repo.reload(id, format);
		} finally {
			this.refreshing.set(false);
		}
	}
	/** The commits of the doc, newest first. A doc that is not saved yet has none. */
	history(): Promise<Commit[]> {
		const { id, format } = this.key;
		return id === undefined ? Promise.resolve([]) : this.repo.history(id, format);
	}

	/** The app url of the doc as of a commit (an empty sha: the newest version). */
	versionHref(sha: string): string {
		return docHref('doc', this.key.id ?? '', this.key.format, this.key.src, undefined, sha || undefined);
	}

	/** Shows the doc as of a commit in the doc page. */
	openVersion(sha: string): void {
		this.navigate(this.versionHref(sha));
	}

	/** The meta a widget shows for a doc: on an old version "updated" is when that version was saved, not when the newest one was. */
	metaFor(id: number, meta: DocMeta | undefined): DocMeta | undefined {
		if (!meta || !this.key.ver || id !== this.key.id) return meta;
		const commit = this.versionCommit.get();
		const saved = commit ? new Date(commit.commit.committer.date) : undefined;
		// no known save date yet (or the lookup failed): show no date, never the newest version's
		return { createDate: meta.createDate, updateDate: saved && !Number.isNaN(saved.getTime()) ? saved : undefined } as unknown as DocMeta; // the widgets read only these two
	}

	/** What only the editor may do to the doc; absent when reading. */
	get actions(): EditActions | undefined {
		return undefined;
	}

	/** Finds the label of a tag (color, description); reactive when read in a template. */
	tag(name: string): Tag | undefined {
		return this.repo.tag(name);
	}

	/** The meta of any doc (dates, titles) as stored; reactive when read in a template. */
	docMeta(id: number): DocMeta | undefined {
		return this.repo.meta(id);
	}

	/** The meta of a doc as a signal, as this session shows it (see `metaFor`). */
	metaSignal(id: number): ReadableSignal<DocMeta | undefined> {
		return computed(() => this.metaFor(id, this.repo.meta(id)));
	}

	/** Reads the metas of docs the store may not have yet (sub pages); the widget updates as they arrive. */
	loadMetas(ids: readonly number[]): void {
		void this.repo.loadMetas(ids);
	}
}
