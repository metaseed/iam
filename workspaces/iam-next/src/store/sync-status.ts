// Where a doc is on its way to GitHub, as named steps instead of hand-picked flag combinations.
//
//   edit in the store ──edited──> isStoreDirty
//   store -> IndexedDB ──storedInDb──> isDbDirty            (isStoreDirty off)
//   IndexedDB -> GitHub ──syncStarted──> isSyncing
//        success, from a forced save ──syncedAll──> nothing pending
//        success, from the background saver ──syncedFromDb──> isDbDirty and isSyncing off; edits typed meanwhile stay
//        failure ──syncFailed──> isSyncing off, the dirty flags stay (the doc is tried again)
//
// Every write of these flags goes through here, so the legal moves are in one place and tested together.
import type { DocStore } from './doc-store.ts';

export class SyncStatus {
	readonly #store: DocStore;

	constructor(store: DocStore) {
		this.#store = store;
	}

	/** The store holds text that IndexedDB does not have yet. */
	edited(id: number): void {
		this.#store.upsertStatus({ isStoreDirty: true }, id);
	}

	/** The text reached IndexedDB (not GitHub yet). */
	storedInDb(id: number): void {
		this.#store.upsertStatus({ isStoreDirty: false, isDbDirty: true }, id);
	}

	/** IndexedDB holds edits that are not on GitHub (found after a reload): show "save pending" again. */
	dbHasUnsynced(id: number): void {
		if (!this.#store.statuses.peekByKey(id)?.isDbDirty) this.#store.upsertStatus({ isDbDirty: true }, id);
	}

	/** The doc is being sent to GitHub. */
	syncStarted(id: number): void {
		this.#store.upsertStatus({ isSyncing: true }, id);
	}

	/** A forced save reached GitHub: nothing is pending any more. */
	syncedAll(id: number): void {
		this.#store.upsertStatus({ isStoreDirty: false, isDbDirty: false, isSyncing: false }, id);
	}

	/** The background saver (this or another tab) pushed the IndexedDB copy: edits typed since stay marked. */
	syncedFromDb(id: number): void {
		this.#store.upsertStatus({ isDbDirty: false, isSyncing: false }, id);
	}

	/** Sending failed: the doc stays dirty and is tried again. */
	syncFailed(id: number): void {
		this.#store.upsertStatus({ isSyncing: false }, id);
	}

	/** A doc made here starts editable. */
	created(id: number): void {
		this.#store.upsertStatus({ isEditable: true }, id);
	}
}
