// `<iam-doc-search>`: the search box with its status and result list, used by the search page (results are links to the
// docs) and by the add-subpage popup (`pick` set: results are buttons). The caller owns the search itself.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { signedIn } from '../github/auth.ts';
import type { MergedHit, MergedSearch } from './merged-search.ts';
import type { TextMatch } from './search.ts';
import { progressBar, resultsSkeleton, skeletonStyles } from '../ui/skeleton/skeleton.ts';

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

@tag('iam-doc-search')
export class DocSearch extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = [skeletonStyles, css`
		:host { display: block; }
		/* in a dialog: the box and status stay, only the result list scrolls */
		:host([scroll]) { display: flex; flex-direction: column; max-height: calc(90vh - 9rem); }
		/* flex items do not collapse margins: the input's bottom margin and the status's top margin would add up */
		:host([scroll]) input[type='search'] { margin-bottom: 0; }
		/* page scrolling, the box stays under the app's top bar (its shadow covers the gap below, so results do not show through) */
		:host([sticky]) input[type='search'] { position: sticky; top: calc(var(--iam-bar-height, 3.5rem) + var(--iam-bar-offset, 0px)); z-index: 1; box-shadow: 0 var(--ui-space-4) 0 var(--ui-surface); }
		:host([scroll]) .status { margin: var(--ui-space-2) 0; }
		:host([scroll]) ul { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 2px var(--ui-space-1) var(--ui-space-2); }
		input[type='search'] { width: 100%; box-sizing: border-box; margin-bottom: var(--ui-space-4); font: inherit; padding: var(--ui-space-2); color: inherit; background: var(--ui-surface-2); border: 1px solid var(--ui-outline); border-radius: var(--ui-radius-s); }
		ul { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--ui-space-3); }
		article { display: grid; gap: var(--ui-space-1); padding: var(--ui-space-3) var(--ui-space-4); background: var(--ui-surface-2); border-radius: var(--ui-radius-m); box-shadow: var(--ui-shadow-2); }
		a.title, button.title { font: inherit; font-weight: 500; color: inherit; text-align: start; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: none; }
		.title:hover { color: var(--ui-primary); }
		.info { color: var(--ui-on-surface-muted); font-size: var(--ui-font-size-small); }
		.fragment { margin: 0; overflow-wrap: anywhere; }
		em { font-style: normal; background: color-mix(in srgb, var(--ui-warning) 30%, transparent); }
		.status { color: var(--ui-on-surface-muted); }
		.warning { color: var(--ui-warning); }
	`];

	/** The search to show (state, so the box draws when a page sets it after the element exists). */
	readonly search = state<MergedSearch | undefined>(undefined);
	/** The query from the address; typing in the box changes 	yped, not this. */
	readonly query = state<string | undefined>(undefined);
	readonly typed = state('');
	/** No input: the results come from elsewhere (a tag list). */
	readonly hideInput = state(false);
	/** Set: a result is a button that calls this, not a link to the doc. */
	readonly pick = state<((hit: MergedHit) => void) | undefined>(undefined);

	#timer?: ReturnType<typeof setTimeout>;

	#type(search: MergedSearch, value: string): void {
		this.typed.set(value);
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void search.text(value), DEBOUNCE_MS);
	}

	protected override connect(): void {
		this.effect(() => {
			const q = this.query.get();
			if (q !== undefined) this.typed.set(q);
		});
	}

	protected override disconnect(): void {
		clearTimeout(this.#timer);
	}

	#card(search: MergedSearch, hit: MergedHit) {
		const { src, item } = hit;
		const many = search.sources.length > 1;
		const pick = this.pick.get();
		const title = pick
			? t`<button type="button" class="title" @click=${() => pick(hit)}>${item.title}</button>`
			: t`<a class="title" href=${docHref('doc', item.id, 'md', src === search.sources[0] ? undefined : src)}>${item.title}</a>`;
		return t`<li><article>
			${title}
			<span class="info">${many ? `${src} · ` : ''}Id ${String(item.id)} · score ${String(item.score)} · ${item.sources.map((s) => SOURCE_LABEL[s]).join(', ')}</span>
			${item.textMatches.map((m) => t`<p class="fragment">${pieces(m)}</p>`)}
		</article></li>`;
	}

	protected override template() {
		return () => {
			const search = this.search.get();
			if (!search) return;
			const results = search.results.get();
			return t`
				${this.hideInput.get()
					? null
					: t`<input type="search" placeholder="Search the docs" aria-label="Search the docs" .value=${this.typed.get()}
						@input=${(e: Event) => this.#type(search, (e.target as HTMLInputElement).value)}
						@keydown=${(e: KeyboardEvent) => { if (e.key === 'Enter') { clearTimeout(this.#timer); void search.text(this.typed.peek()); } }} />`}
				<p class="status" role="status">${search.searching.get() ? (results.length ? 'Checking remote sources…' : 'Searching…') : search.searched.get() ? (results.length ? `Found ${results.length} item${results.length === 1 ? '' : 's'}.` : 'Found nothing.') : ''}</p>
				${search.error.get() ? t`<p class="warning" role="status">GitHub search failed: ${describeError(search.error.get(), { signedIn: signedIn.get() })} Showing what is on this device.</p>` : null}
				${search.searching.get() ? (results.length ? progressBar('Searching remote sources') : resultsSkeleton()) : null}
				<ul>${results.map((r) => this.#card(search, r))}</ul>`;
		};
	}
}
