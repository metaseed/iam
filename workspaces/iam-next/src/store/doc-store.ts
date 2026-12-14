// Replaces `DocumentStore` (rx-store `EntityCacheStore`s + `StateSubject`s) with signals. One instance is shared by
// the app; tests create their own.
import { computed, state } from '@std-ui/core';
import type { DirtyDocument, DocContent, DocMeta } from '../cache/model.ts';
import type { SearchHit } from '../cache/github-cache.ts';
import { store } from '@std-ui/ext';
import { SyncStatus } from './sync-status.ts';

export interface DocStatus {
	id: number;
	/** The store has changes that are not in IndexedDB yet. */
	isStoreDirty?: boolean;
	/** IndexedDB has changes that are not on GitHub yet. */
	isDbDirty?: boolean;
	isSyncing?: boolean;
	isEditable?: boolean;
}

export interface Tag {
	name: string;
	description?: string;
	color?: string;
	default?: boolean;
}

/** Content waiting to be written to the db by the store saver (id and the user's change note). */
export type StoreDirtyDoc = Pick<DirtyDocument, 'id' | 'changeLog'>;

export class DocStore {
	/**
	 * Identifies this app instance (tab): IndexedDB is shared by all tabs of the origin, so when a doc was last
	 * saved to the db by this instance there is no need to overwrite the content being edited here.
	 */
	readonly instanceId = Math.random();

	// Keyed arrays of leaves: one signal per item, found by key (`getByKey`, `upsert`, `removeKey`), so a reader of
	// one doc is not woken by another. An item is replaced whole (`upsert` swaps in the new value).
	readonly metas = store<DocMeta[]>([], { depth: 1, key: (m) => m.id });
	/** `metas`, newest update first (a derived array that keeps the item nodes). */
	readonly metasByDate = this.metas.toSorted((a, b) => b.updateDate.getTime() - a.updateDate.getTime());
	readonly contents = store<DocContent[]>([], { depth: 1, key: (c) => c.id });
	readonly statuses = store<DocStatus[]>([], { depth: 1, key: (s) => s.id });
	readonly dirty = store<StoreDirtyDoc[]>([], { depth: 1, key: (d) => d.id });
	readonly tags = store<Tag[]>([], { depth: 1, key: (t) => t.name });

	/** Highest id of the list that is loaded (`Number.MAX_VALUE`: nothing newer); undefined: initial. */
	readonly idRangeHigh = state<number | undefined>(undefined);
	/** Lowest id that is loaded, exclusive (undefined: nothing older / not loaded). */
	readonly idRangeLow = state<number | undefined>(undefined);
	readonly searchResult = state<SearchHit[]>([]);

	/** The sync status of one doc (reactive); a doc open in a page reads it through its session, not through a global "current doc". */
	statusOf = (id: number): DocStatus | undefined => this.statuses.getByKey(id);
	/** The steps a doc goes through on its way to GitHub (see sync-status.ts). */
	readonly sync = new SyncStatus(this);

	getMeta = (id: number): DocMeta | undefined => this.metas.peekByKey(id);
	getContent = (id: number): DocContent | undefined => this.contents.peekByKey(id);

	/** Merges into the status of `id`; a new status starts editable. */
	upsertStatus(status: Partial<DocStatus>, id: number): void {
		const old = this.statuses.peekByKey(id);
		this.statuses.upsert({ ...(old ?? { id, isEditable: true }), ...status, id });
	}

	delete(id: number): void {
		this.metas.removeKey(id);
		this.contents.removeKey(id);
		this.statuses.removeKey(id);
	}

	deleteMany(ids: readonly number[]): void {
		this.metas.removeKeys(ids);
		this.contents.removeKeys(ids);
		this.statuses.removeKeys(ids);
	}
}
