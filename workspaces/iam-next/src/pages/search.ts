// Search page at `/search`: `?q=<text>` or typing searches the docs (on this device first, then GitHub);
// `?tag=<name>` lists the docs with a tag (the link of a tag chip in a doc).
import '../ui/components.ts';
import { css, effect, state, t, tag, UIElement } from '@std-ui/core';
import { searchParam } from '@std-ui/router';
import { getCaches } from '../caches.ts';
import { createSearch, type Search } from '../search/search-state.ts';
import type { SearchItem, TextMatch } from '../search/search.ts';
import { pageStyles } from '../ui/page-styles.ts';

/** The old search waited this long after the last key. */
const DEBOUNCE_MS = 800;

/** A fragment as text and `<em>` pieces. Built as DOM parts, never as html: fragments are doc text. */
function pieces(m: TextMatch) {
	const out: ReturnType<typeof t>[] = [];
	let last = 0;
	for (const { indices: [from, to] } of [...m.matches].sort((a, b) => a.indices[0] - b.indices[0])) {
		if (from < last) continue;
		out.push(t`${m.fragment.slice(last, from)}<em>${m.fragment.slice(from, to)}</em>`);
		last = to;
	}
	out.push(t`${m.fragment.slice(last)}`);
	return out;
}

const SOURCE_LABEL = { store: 'this device', netFile: 'GitHub file', netIssue: 'GitHub issue' } as const;

@tag('iam-search')
export class SearchPage extends UIElement {
	static override styles = [
		pageStyles,
		css`
			wa-input { margin-bottom: var(--wa-space-m); }
			ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--wa-space-s); }
			li > wa-card::part(body) { display: grid; gap: var(--wa-space-2xs); }
			.title { font-weight: var(--wa-font-weight-bold); color: inherit; }
			.info { color: var(--wa-color-text-quiet); font-size: var(--wa-font-size-s); }
			.fragment { margin: 0; overflow-wrap: anywhere; }
			em { font-style: normal; background: color-mix(in srgb, var(--wa-color-warning-fill-loud, orange) 30%, transparent); }
			.status { color: var(--wa-color-text-quiet); }
		`,
	];

	@searchParam('q') readonly q?: string;
	@searchParam('tag') readonly tagFilter?: string;

	readonly #search = state<Search | undefined>(undefined);
	readonly #typed = state('');
	#timer?: ReturnType<typeof setTimeout>;
	#stop?: () => void;

	protected override connect(): void {
		void getCaches().then(({ store, storeCache, githubCache }) => {
			// opened directly, the store has no docs yet: read the first page so local search has titles and summaries
			const search = createSearch({ store, github: githubCache });
			if (!store.metas.get({ depth: 1 }).length) {
				void (async () => {
					try {
						for await (const _ of storeCache.readBulkMeta(undefined)) search.refreshLocal(); // the search may already be running
					} catch (e) {
						console.warn('search: doc list', e);
					}
				})();
			}
			this.#search.set(search);
			// run the search the address asks for, again when the address changes
			this.#stop?.();
			this.#stop = effect(() => {
				const filter = this.tagFilter;
				const q = this.q;
				if (filter) void search.tag(filter);
				else if (q !== undefined) {
					this.#typed.set(q);
					void search.text(q);
				}
			});
		}, (e) => console.error('search: caches', e));
	}

	protected override disconnect(): void {
		clearTimeout(this.#timer);
		this.#stop?.();
	}

	#type(search: Search, value: string): void {
		this.#typed.set(value);
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void search.text(value), DEBOUNCE_MS);
	}

	#card(item: SearchItem) {
		return t`<li><wa-card>
			<a class="title" href=${`/doc?id=${item.id}&f=md`}>${item.title}</a>
			<span class="info">Id ${String(item.id)} · score ${String(item.score)} · ${item.sources.map((s) => SOURCE_LABEL[s]).join(', ')}</span>
			${item.textMatches.map((m) => t`<p class="fragment">${pieces(m)}</p>`)}
		</wa-card></li>`;
	}

	protected override template() {
		return () => {
			const search = this.#search.get();
			if (!search) return t`<wa-spinner></wa-spinner>`;
			const results = search.results.get();
			const filter = this.tagFilter;
			return t`
				<h1>${filter ? `Tag: ${filter}` : 'Search'}</h1>
				${filter
					? null
					: t`<wa-input type="search" clearable placeholder="Search the docs" aria-label="Search the docs" .value=${this.#typed.get()}
						@input=${(e: Event) => this.#type(search, (e.target as HTMLInputElement).value)}
						@keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') { clearTimeout(this.#timer); void search.text(this.#typed.peek()); } }}></wa-input>`}
				<p class="status" role="status">${search.searching.get() ? 'Searching…' : search.searched.get() ? (results.length ? `Found ${results.length} item${results.length === 1 ? '' : 's'}.` : 'Found nothing.') : ''}</p>
				${search.error.get() ? t`<wa-callout variant="warning">GitHub search failed (${String((search.error.get() as Error)?.message ?? search.error.get())}). Showing what is on this device.</wa-callout>` : null}
				<ul>${results.map((r) => this.#card(r))}</ul>`;
		};
	}
}
