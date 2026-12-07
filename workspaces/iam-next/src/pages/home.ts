// Home: the doc list (newest first), as cards. The route is `keepAlive`: the same element instance is shown again
// when you come back, so the list, the loaded pages and the scroll position of the list survive navigation.
// The tags cloud opens in a dialog (loaded on first use). Not yet ported: the doc tree drawer, pull-to-refresh by touch (a button for now).
import '../ui/components.ts';
import { css, t, tag, state, UIElement } from '@std-ui/core';
import { pageStyles } from '../ui/page-styles.ts';
import { getCaches } from '../caches.ts';
import { snackbar } from '../ui/native-snackbar.ts';
import { createDocList, type DocList } from './doc-list.ts';
import type { DocMeta } from '../cache/model.ts';

const MORE_MARGIN = '400px';

@tag('iam-home')
export class HomePage extends UIElement {
	static override styles = [
		pageStyles,
		css`
			.home-bar { display: flex; align-items: center; justify-content: space-between; }
			.home-actions { display: flex; gap: var(--wa-space-xs); }
			.doc-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(18rem, 1fr)); gap: var(--wa-space-m); }
			.doc-card { --spacing: var(--wa-space-s); }
			.doc-row { display: flex; gap: var(--wa-space-2xs); align-items: flex-start; }
			.doc-link { flex: 1; min-width: 0; display: flex; gap: var(--wa-space-s); align-items: flex-start; color: inherit; text-decoration: none; }
			.doc-id { color: var(--wa-color-text-quiet); font-size: var(--wa-font-size-s); }
			.doc-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--wa-space-2xs); }
			.doc-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
			.doc-summary { color: var(--wa-color-text-quiet); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
			.doc-image { width: 5.5rem; height: 5.5rem; object-fit: cover; border-radius: var(--wa-border-radius-s); }
			.list-end { display: flex; justify-content: center; min-height: 3rem; padding: var(--wa-space-m); }
		`,
	];

	readonly #list = state<DocList | undefined>(undefined);
	readonly #tagsOpen = state(false);
	readonly #treeOpen = state(false);

	#openTree(): void {
		void import('./doc-tree-view.ts').then(() => this.#treeOpen.set(true));
	}

	#openTags(): void {
		void import('./tags-cloud.ts').then(() => this.#tagsOpen.set(true));
	}
	#started = false;
	#observer?: IntersectionObserver;

	/** The constructor-level one-time setup lives in `connect` guarded by `#started`: connect runs again on every return. */
	protected override connect(): void {
		if (this.#started) return;
		this.#started = true;
		void getCaches().then(({ store, storeCache }) => {
			const list = createDocList({ store, storeCache });
			this.#list.set(list);
			void list.load();
		}, (e) => console.error('home: caches', e));
	}

	protected override updated(): void {
		// load an older page when the end marker comes near the viewport (replaces the old scroll-margin check)
		const end = this.querySelector('.list-end');
		this.#observer?.disconnect();
		if (!end) return;
		this.#observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((e) => e.isIntersecting)) void this.#list.peek()?.more();
			},
			{ rootMargin: MORE_MARGIN },
		);
		this.#observer.observe(end);
	}

	protected override disconnect(): void {
		this.#observer?.disconnect();
	}

	/** Docs waiting out the delete countdown: hidden from the list, not yet deleted. Cancel brings them back. */
	readonly #pending = state<ReadonlySet<number>>(new Set());

	#setPending(id: number, on: boolean): void {
		const next = new Set(this.#pending.peek());
		on ? next.add(id) : next.delete(id);
		this.#pending.set(next);
	}

	/** Deleting asks nothing: the doc leaves the list at once and is really deleted when the 6 s countdown ends. */
	#remove(list: DocList, doc: DocMeta): void {
		this.#setPending(doc.id, true);
		snackbar(`Deleting "${doc.title}"`, {
			countdown: {
				seconds: 6,
				cancelLabel: `Cancel deleting ${doc.title}`,
				onCancel: () => this.#setPending(doc.id, false),
				onExpire: async () => {
					try {
						await list.remove(doc.id);
						this.#setPending(doc.id, false);
						snackbar('Doc deleted.');
					} catch (e) {
						console.error('delete doc', doc.id, e);
						this.#setPending(doc.id, false);
						snackbar('Could not delete the doc. Are you signed in?', { variant: 'danger' });
					}
				},
			},
		});
	}

	#card(list: DocList, doc: DocMeta) {
		const href = `/doc?id=${doc.id}&f=${encodeURIComponent(doc.format || 'md')}`;
		return t`
			<wa-card class="doc-card">
				<div class="doc-row">
					<a class="doc-link" href=${href}>
						<span class="doc-id">${String(doc.id)}</span>
						<span class="doc-info">
							<strong class="doc-title">${doc.title}</strong>
							<span class="doc-summary">${doc.summary}</span>
						</span>
						${doc.imageData ? t`<img class="doc-image" src=${doc.imageData} alt="" loading="lazy" decoding="async" @error=${(e: Event) => ((e.target as HTMLImageElement).hidden = true)} />` : null}
					</a>
					<wa-button appearance="plain" size="small" aria-label=${`Delete ${doc.title}`} @click=${() => this.#remove(list, doc)}>
						<wa-icon name="trash" label="Delete"></wa-icon>
					</wa-button>
				</div>
			</wa-card>`;
	}

	protected override template() {
		return () => {
			const list = this.#list.get();
			if (!list) return t`<wa-spinner style="font-size: 2rem"></wa-spinner>`;
			const hidden = this.#pending.get();
			const docs = list.docs.get().filter((d) => !hidden.has(d.id));
			const failed = list.error.get();
			return t`
				<div class="home-bar">
					<h1>Home</h1>
					<span class="home-actions">
						<wa-button size="small" appearance="outlined" @click=${() => this.#openTree()}>Tree</wa-button>
						<wa-button size="small" appearance="outlined" @click=${() => this.#openTags()}>Tags</wa-button>
						<wa-button size="small" .loading=${list.loading.get()} @click=${() => void list.refresh()}>Refresh</wa-button>
					</span>
				</div>
				<wa-drawer label="Doc tree" placement="start" .open=${this.#treeOpen.get()} @wa-after-hide=${(e: Event) => e.target === e.currentTarget && this.#treeOpen.set(false)}
					@click=${(e: Event) => (e.target as Element).closest?.('a') && this.#treeOpen.set(false)}>
					${this.#treeOpen.get() ? t`<iam-doc-tree></iam-doc-tree>` : null}
				</wa-drawer>
				<wa-dialog label="Tags" light-dismiss .open=${this.#tagsOpen.get()} @wa-after-hide=${(e: Event) => e.target === e.currentTarget && this.#tagsOpen.set(false)}
					@click=${(e: Event) => (e.target as Element).closest?.('a') && this.#tagsOpen.set(false)}>
					${this.#tagsOpen.get() ? t`<iam-tags-cloud></iam-tags-cloud>` : null}
				</wa-dialog>
				${failed ? t`<wa-callout variant="warning" role="status">Could not load the list${docs.length ? ', showing the saved one' : ''}: ${String((failed as Error)?.message ?? failed)}</wa-callout>` : null}
				<div class="doc-cards">${docs.map((d) => this.#card(list, d))}</div>
				${list.loaded.get() && !docs.length && !failed ? t`<p>No docs yet.</p>` : null}
				<div class="list-end">
					${list.loadingMore.get() || (list.loading.get() && !docs.length)
						? t`<wa-spinner></wa-spinner>`
						: list.exhausted.get() || !docs.length
							? null
							: t`<wa-button size="small" appearance="plain" @click=${() => void list.more()}>Load more</wa-button>`}
				</div>`;
		};
	}
}
