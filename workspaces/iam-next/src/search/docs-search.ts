// One source's search for the docs: the local docs on this device first, then GitHub (see `createSearch`). Shared by the
// search page and the add-subpage popup.
import type { Caches } from '../caches.ts';
import { createSearch } from './search-state.ts';

export function searchPart({ key, store, storeCache, githubCache }: Caches) {
	const search = createSearch({ store, github: githubCache });
	// opened directly, the store has no docs yet: read the first page so local search has titles and summaries
	if (!store.metas.get({ depth: 1 }).length) {
		void (async () => {
			try {
				for await (const _ of storeCache.readBulkMeta(undefined)) search.refreshLocal(); // the search may already be running
			} catch (e) {
				console.warn(`search: doc list of ${key}`, e);
			}
		})();
	}
	return { key, search };
}
