// Search page at `/search`: `?q=<text>` or typing searches the docs (on this device first, then GitHub);
// `?tag=<name>` lists the docs with a tag (the link of a tag chip in a doc). The box and the results are `<iam-doc-search>`.
import { effect, state, t, tag, UIElement } from '@std-ui/core';
import { searchParam } from '@std-ui/router';
import { getAllCaches } from '../caches.ts';
import { createMergedSearch, type MergedSearch } from '../search/merged-search.ts';
import { searchPart } from '../search/docs-search.ts';
import '../search/doc-search.ts';
import { pageStyles } from '../ui/page-styles.ts';

@tag('iam-search')
export class SearchPage extends UIElement {
	static override styles = [pageStyles];

	@searchParam('q') readonly q?: string;
	@searchParam('tag') readonly tagFilter?: string;

	readonly #search = state<MergedSearch | undefined>(undefined);
	#stop?: () => void;

	#watch(search: MergedSearch): void {
		this.#search.set(search);
		// run the search the address asks for, again when the address changes
		this.#stop?.();
		this.#stop = effect(() => {
			const filter = this.tagFilter;
			const q = this.q;
			if (filter) void search.tag(filter);
			else if (q !== undefined) {
				void search.text(q);
			}
		});
	}

	protected override connect(): void {
		// keep-alive route: connect runs again on return, and the search with its results is still here
		const kept = this.#search.peek();
		if (kept) {
			this.#watch(kept);
			return;
		}
		void getAllCaches().then((all) => this.#watch(createMergedSearch(all.map(searchPart))), (e) => console.error('search: caches', e));
	}

	protected override disconnect(): void {
		this.#stop?.();
	}

	protected override template() {
		return () => {
			const search = this.#search.get();
			if (!search) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const filter = this.tagFilter;
			return t`<h1>${filter ? `Tag: ${filter}` : 'Search'}</h1><iam-doc-search .search=${search} .query=${this.q ?? ''} .hideInput=${!!filter}></iam-doc-search>`;
		};
	}
}
