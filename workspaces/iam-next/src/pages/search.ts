// Search page at `/search`: `?q=<text>` or typing searches the docs (on this device first, then GitHub);
// `?tag=<name>` lists the docs with a tag (the link of a tag chip in a doc). The box and the results are `<iam-doc-search>`.
import { css, effect, state, t, tag, UIElement } from '@std-ui/core';
import { searchParam } from '@std-ui/router';
import { getAllCaches } from '../caches.ts';
import { createMergedSearch, type MergedSearch } from '../search/merged-search.ts';
import { searchPart } from '../search/docs-search.ts';
import '../search/doc-search.ts';
import { pageStyles } from '../ui/page-styles.ts';
import '@std-ui/components';
import '../ui/icons.ts';
import { openTagsDialog } from '../tags/tag-dialog.ts';

@tag('iam-search')
export class SearchPage extends UIElement {
	static override styles = [
		pageStyles,
		css`
			/* page actions sit in the app's top bar (fixed over its right side, left of search and theme), as on the home page */
			.head { position: fixed; top: 0; right: calc(2 * var(--ui-touch) + 3 * var(--ui-space-2)); z-index: 9; transform: translateY(var(--iam-bar-offset, 0px)); transition: var(--iam-bar-transition, none); display: flex; align-items: center; gap: 0.25rem; height: calc(var(--ui-touch) + 2 * var(--ui-space-1)); }
		`,
	];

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

	/** The tags manager with the tag of this page selected (its editor is open). */
	#openTags(name: string): void {
		void openTagsDialog({ select: name }).then((sheet) => {
			this.#sheet = sheet;
			void sheet.closed.then(() => { if (this.#sheet === sheet) this.#sheet = undefined; });
		});
	}

	#sheet?: { close(): void };

	protected override disconnect(): void {
		this.#sheet?.close();
		this.#stop?.();
	}

	protected override template() {
		return () => {
			const search = this.#search.get();
			if (!search) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const filter = this.tagFilter;
			return t`${filter ? t`<div class="head"><ui-icon-button icon="tag" label="Tags"><button type="button" @click=${() => this.#openTags(filter)}></button></ui-icon-button></div>` : null}<h1>${filter ? `Tag: ${filter}` : 'Search'}</h1><iam-doc-search sticky .search=${search} .query=${this.q ?? ''} .hideInput=${!!filter}></iam-doc-search>`;
		};
	}
}
