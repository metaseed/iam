// Search page at `/search`: `?q=<text>` or typing searches the docs (on this device first, then GitHub);
// `?tag=<name>` lists the docs with a tag (the link of a tag chip in a doc).
import { css, effect, state, t, tag, UIElement } from '@std-ui/core';
import { searchParam } from '@std-ui/router';
import { getAllCaches } from '../caches.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { isSignedIn } from '../github/auth.ts';
import { createMergedSearch, type MergedHit, type MergedSearch } from '../search/merged-search.ts';
import { createSearch } from '../search/search-state.ts';
import type { TextMatch } from '../search/search.ts';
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
			input[type='search'] { width: 100%; box-sizing: border-box; margin-bottom: var(--iam-space-4); }
			ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--iam-space-3); }
			li > article { display: grid; gap: var(--iam-space-1); padding: var(--iam-space-3) var(--iam-space-4); background: var(--iam-surface-2); border-radius: var(--iam-radius-m); box-shadow: var(--iam-shadow-2); }
			.title { font-weight: 500; color: inherit; }
			.info { color: var(--iam-on-surface-muted); font-size: var(--iam-font-size-small); }
			.fragment { margin: 0; overflow-wrap: anywhere; }
			em { font-style: normal; background: color-mix(in srgb, var(--iam-warning) 30%, transparent); }
			.status { color: var(--iam-on-surface-muted); }
		`,
	];

	@searchParam('q') readonly q?: string;
	@searchParam('tag') readonly tagFilter?: string;

	readonly #search = state<MergedSearch | undefined>(undefined);
	readonly #typed = state('');
	#timer?: ReturnType<typeof setTimeout>;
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
				this.#typed.set(q);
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
		void getAllCaches().then((all) => {
			const parts = all.map(({ key, store, storeCache, githubCache }) => {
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
			});
			const search = createMergedSearch(parts);
			this.#watch(search);
		}, (e) => console.error('search: caches', e));
	}

	protected override disconnect(): void {
		clearTimeout(this.#timer);
		this.#stop?.();
	}

	#type(search: MergedSearch, value: string): void {
		this.#typed.set(value);
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void search.text(value), DEBOUNCE_MS);
	}

	#card(search: MergedSearch, { src, item }: MergedHit) {
		const many = search.sources.length > 1;
		return t`<li><article>
			<a class="title" href=${docHref('doc', item.id, 'md', src === search.sources[0] ? undefined : src)}>${item.title}</a>
			<span class="info">${many ? `${src} · ` : ''}Id ${String(item.id)} · score ${String(item.score)} · ${item.sources.map((s) => SOURCE_LABEL[s]).join(', ')}</span>
			${item.textMatches.map((m) => t`<p class="fragment">${pieces(m)}</p>`)}
		</article></li>`;
	}

	protected override template() {
		return () => {
			const search = this.#search.get();
			if (!search) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const results = search.results.get();
			const filter = this.tagFilter;
			return t`
				<h1>${filter ? `Tag: ${filter}` : 'Search'}</h1>
				${filter
					? null
					: t`<input type="search" placeholder="Search the docs" aria-label="Search the docs" .value=${this.#typed.get()}
						@input=${(e: Event) => this.#type(search, (e.target as HTMLInputElement).value)}
						@keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') { clearTimeout(this.#timer); void search.text(this.#typed.peek()); } }} />`}
				<p class="status" role="status">${search.searching.get() ? 'Searching…' : search.searched.get() ? (results.length ? `Found ${results.length} item${results.length === 1 ? '' : 's'}.` : 'Found nothing.') : ''}</p>
				${search.error.get() ? t`<p class="callout warning" role="status">GitHub search failed: ${describeError(search.error.get(), { signedIn: isSignedIn() })} Showing what is on this device.</p>` : null}
				<ul>${results.map((r) => this.#card(search, r))}</ul>`;
		};
	}
}
