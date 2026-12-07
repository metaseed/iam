// State of the search page: runs a text search (local docs first, then GitHub) or a tag search, one at a time. No UI
// here, so it is unit tested with fakes. The old app debounced typing by 800 ms; that stays in the page.
import { state } from '@std-ui/core';
import type { GithubCache } from '../cache/github-cache.ts';
import type { DocStore } from '../store/doc-store.ts';
import { fromGithub, mergeResults, searchLocal, type LocalDoc, type SearchItem } from './search.ts';

export interface SearchDeps {
	store: DocStore;
	github: Pick<GithubCache, 'search' | 'docsWithTag'>;
}

export function createSearch({ store, github }: SearchDeps) {
	const results = state<SearchItem[]>([]);
	const searching = state(false);
	/** True after a search finished (so "nothing found" is not shown before the first search). */
	const searched = state(false);
	/** The last search failed on GitHub; `results` still holds what was found locally. */
	const error = state<unknown>(undefined);
	let run = 0;

	const localDocs = (): LocalDoc[] => store.metas.get({ depth: 1 }).map((meta) => ({ meta, content: store.contents.peekByKey(meta.id) }));

	/** Docs found by GitHub may come without a title (a file hit): take it from the store when the doc is known. */
	const withTitles = (items: SearchItem[]): SearchItem[] =>
		items.map((i) => (i.title ? i : { ...i, title: store.metas.peekByKey(i.id)?.title ?? `#${i.id}` }));

	/** What the current search found on GitHub so far, and how to redo its local part (see `refreshLocal`). */
	let remoteHits: SearchItem[] = [];
	let localPart: (() => SearchItem[]) | undefined;

	async function search(local: () => SearchItem[], remote: () => Promise<SearchItem[]>): Promise<void> {
		const mine = ++run;
		localPart = local;
		remoteHits = [];
		const first = local();
		searched.set(false);
		error.set(undefined);
		results.set(first);
		searching.set(true);
		try {
			const net = await remote();
			remoteHits = net;
			if (mine === run) results.set(withTitles(mergeResults(local(), net)));
		} catch (e) {
			if (mine === run) {
				error.set(e);
				results.set(withTitles(local()));
			}
		} finally {
			if (mine === run) {
				searching.set(false);
				searched.set(true);
			}
		}
	}

	return {
		results,
		searching,
		searched,
		error,

		/** Text search: the docs on this device show at once, GitHub's hits are added when they arrive. */
		text(keyword: string): Promise<void> {
			const query = keyword.trim();
			if (!query) {
				run++;
				localPart = undefined;
				remoteHits = [];
				results.set([]);
				searching.set(false);
				searched.set(false);
				error.set(undefined);
				return Promise.resolve();
			}
			return search(() => searchLocal(localDocs(), query), async () => fromGithub(await github.search(query)));
		},

		/** More docs reached the store (the list loaded after the search started): redo the local part of the search. */
		refreshLocal(): void {
			if (!localPart) return;
			results.set(withTitles(mergeResults(localPart(), remoteHits)));
		},

		/** The docs that carry a tag: those known here first, then GitHub's list. */
		tag(name: string): Promise<void> {
			const local = (): SearchItem[] =>
				store.metas
					.get({ depth: 1 })
					.filter((m) => !m.isDeleted && m.tag?.includes(name))
					.map((m) => ({ id: m.id, score: 1, title: m.title, textMatches: [], sources: ['store'] }));
			return search(local, async () =>
				(await github.docsWithTag(name)).map((m) => ({ id: m.id, score: 1, title: m.title, textMatches: [], sources: ['netIssue'] })),
			);
		},
	};
}

export type Search = ReturnType<typeof createSearch>;
