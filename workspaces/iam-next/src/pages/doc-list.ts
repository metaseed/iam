// State of the home doc list: reads the metas through the caches, newest first, loads older pages on demand and
// refreshes the first page. No UI here, so it is unit tested with a fake store cache.
import { computed, state } from '@std-ui/core';
import type { DocStore } from '../store/doc-store.ts';
import type { StoreCache } from '../store/store-cache.ts';

export interface DocListDeps {
	store: DocStore;
	storeCache: Pick<StoreCache, 'readBulkMeta' | 'delete'>;
}

export function createDocList({ store, storeCache }: DocListDeps) {
	const loading = state(false);
	const loadingMore = state(false);
	const error = state<unknown>(undefined);
	/** True once an older page brought nothing new: there is nothing more to load. */
	const exhausted = state(false);
	const loaded = state(false);

	const docs = computed(() => store.metasByDate.get({ depth: 1 }).filter((m) => !m.isDeleted));

	/** Runs one read; the list shows what the cache levels yield while it runs. Returns true when it did not fail. */
	async function run(flag: typeof loading, read: () => AsyncGenerator<unknown>): Promise<boolean> {
		if (flag.peek()) return false;
		flag.set(true);
		error.set(undefined);
		try {
			for await (const _ of read());
			return true;
		} catch (e) {
			error.set(e);
			return false;
		} finally {
			flag.set(false);
		}
	}

	return {
		docs,
		loading,
		loadingMore,
		error,
		exhausted,
		loaded,

		/** First read: the cached list at once, then newer data. A later call is a refresh. */
		async load(): Promise<void> {
			if (await run(loading, () => storeCache.readBulkMeta(undefined))) loaded.set(true);
		},

		/** Re-reads the first page (pull to refresh). */
		async refresh(): Promise<void> {
			if (await run(loading, () => storeCache.readBulkMeta(Number.MAX_VALUE, false))) loaded.set(true);
		},

		/** Reads the page older than the oldest doc known. */
		async more(): Promise<void> {
			const low = store.idRangeLow.peek();
			if (low === undefined || exhausted.peek() || loading.peek()) return;
			if (low <= 1) return void exhausted.set(true);
			const before = store.metas.get({ depth: 1 }).length;
			const ok = await run(loadingMore, () => storeCache.readBulkMeta(low, true));
			if (ok && store.metas.get({ depth: 1 }).length === before) exhausted.set(true);
		},

		/** Deletes on GitHub, then from the store. The caller handles the error (e.g. signed out). */
		remove: (id: number): Promise<void> => storeCache.delete(id),
	};
}

export type DocList = ReturnType<typeof createDocList>;
