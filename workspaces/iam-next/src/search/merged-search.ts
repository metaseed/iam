// Search over several data sources: one `Search` per source, shown as one result list (best score first). A hit is
// named by its source and id, since ids are only unique inside a source. No UI here.
import { computed } from '@std-ui/core';
import type { Search } from './search-state.ts';
import type { SearchItem } from './search.ts';

export interface SourceSearch {
	/** `user/repo` of the source. */
	key: string;
	search: Search;
}

export interface MergedHit {
	src: string;
	item: SearchItem;
}

export function createMergedSearch(sources: readonly SourceSearch[]) {
	const all = <T>(read: (s: Search) => T) => sources.map((s) => read(s.search));

	return {
		sources: sources.map((s) => s.key),
		results: computed<MergedHit[]>(() =>
			sources
				.flatMap((s) => s.search.results.get().map((item) => ({ src: s.key, item })))
				.sort((a, b) => b.item.score - a.item.score),
		),
		searching: computed(() => all((s) => s.searching.get()).some(Boolean)),
		/** Every source finished its search. */
		searched: computed(() => all((s) => s.searched.get()).every(Boolean)),
		/** The first error of a source; the other sources still show what they found. */
		error: computed(() => all((s) => s.error.get()).find((e) => e !== undefined)),

		text: (keyword: string) => Promise.all(all((s) => s.text(keyword))).then(() => undefined),
		tag: (name: string) => Promise.all(all((s) => s.tag(name))).then(() => undefined),
		refreshLocal: () => all((s) => s.refreshLocal()),
	};
}

export type MergedSearch = ReturnType<typeof createMergedSearch>;
