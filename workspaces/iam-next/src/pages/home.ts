// Home: the doc list (newest first), as cards. The route is `keepAlive`: the same element instance is shown again
// when you come back, so the list, the loaded pages and the scroll position of the list survive navigation.
// The tags and doc tree buttons live in the app's top bar (all pages). Not yet ported:
// pull-to-refresh by touch (a button for now).
//
// UI: the in-house layer (`@std-ui/components` tokens and base styles, native `<dialog>`), no Web Awesome in this page. The card
// follows the old `doc-item.component.scss`: max 400px wide, title 22px (3 lines), summary 16px (6 lines), the id small
// and grey in the top right corner, the delete button shown on hover.
import { css, t, tag, state, UIElement } from '@std-ui/core';
import { query } from '@std-ui/ext';
import { pageStyles } from '../ui/page-styles.ts';
import { repos } from '../services/repos.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { signedIn } from '../github/auth.ts';
import { snackbar, undoable, type PullRefreshEvent } from '@std-ui/components';
import '../ui/icons.ts';
import '../ui/page-actions.ts';
import '../ui/buttons/new-doc-button.ts';
import '../ui/doc-card.ts';
import { sourceLabel } from '../lib/source-label.ts';
import { createMergedDocList, docRef, type MergedDoc, type MergedDocList } from './merged-doc-list.ts';
import { cardsSkeleton, pageSkeleton, skeletonStyles } from '../ui/skeleton/skeleton.ts';

const MORE_MARGIN = '400px';

@tag('iam-home')
export class HomePage extends UIElement {
	static override styles = [
		skeletonStyles,
		pageStyles,
		css`
			:host { max-width: 90rem; }
			/* touch screens refresh by pulling down (<ui-pull-refresh>); the button is for mouse and keyboard */
			@media (pointer: coarse) and (hover: none) { .head .refresh-btn { display: none; } }
			.head button.icon:disabled svg { animation: ui-spin 0.8s linear infinite; }
			.doc-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: var(--ui-space-4); margin-block: var(--ui-space-4); }
			.list-end { display: flex; justify-content: center; min-height: 3rem; padding: var(--ui-space-4); }
		`,
	];

	readonly #list = state<MergedDocList | undefined>(undefined);
	/** Docs waiting out the delete countdown (`src#id`): hidden from the list, not yet deleted. Cancel brings them back. */
	readonly #pending = state<ReadonlySet<string>>(new Set());

	#started = false;
	#observer?: IntersectionObserver;

	/** The constructor-level one-time setup lives in `connect` guarded by `#started`: connect runs again on every return. */

	protected override connect(): void {
		this.classList.add('ui-root');
		if (this.#started) return;
		this.#started = true;
		void repos.all().then((all) => {
			const list = createMergedDocList(all.map((repo) => ({ key: repo.key, list: repo.docList() })));
			this.#list.set(list);
			void list.load();
		}, (e) => console.error('home: caches', e));
	}

	@query('.list-end') listEnd!: HTMLElement | null;

	protected override updated(): void {
		// load an older page when the end marker comes near the viewport (replaces the old scroll-margin check)
		const end = this.listEnd;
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

	#setPending(ref: string, on: boolean): void {
		const next = new Set(this.#pending.peek());
		if (on) next.add(ref);
		else next.delete(ref);
		this.#pending.set(next);
	}

	/** Deleting asks nothing: the doc leaves the list at once and is really deleted when the 6 s countdown ends. */
	#remove(list: MergedDocList, { src, meta: doc }: MergedDoc): void {
		const ref = docRef(src, doc.id);
		undoable(`Deleting "${doc.title}"`, {
			seconds: 6,
			cancelLabel: `Cancel deleting ${doc.title}`,
			hide: () => this.#setPending(ref, true),
			restore: () => this.#setPending(ref, false),
			commit: async () => {
				await list.remove(src, doc.id);
				snackbar('Doc deleted.');
			},
			onError: (e) => {
				console.error('delete doc', doc.id, e);
				snackbar(`Could not delete the doc: ${describeError(e, { signedIn: signedIn.get() })}${signedIn.get() ? '' : ' Deleting needs a signed-in user.'}`, { variant: 'danger' });
			},
		});
	}
	/** The source is named in links only when it is not the default one. */
	#card(list: MergedDocList, entry: MergedDoc) {
		const { src, meta: doc } = entry;
		const href = docHref('doc', doc.id, doc.format || 'md', src === list.sources[0] ? undefined : src);
		return t`<iam-doc-card .doc=${doc} .href=${href} .srcLabel=${sourceLabel(src)}>${signedIn.get() ? t`<ui-icon-button slot="action" icon="trash" label=${`Delete ${doc.title}`}><button type="button" class="icon-danger" @click=${() => this.#remove(list, entry)}></button></ui-icon-button>` : null}</iam-doc-card>`;
	}

	protected override template() {
		return () => {
			const list = this.#list.get();
			if (!list) return pageSkeleton();
			const hidden = this.#pending.get();
			const docs = list.docs.get().filter((d) => !hidden.has(docRef(d.src, d.meta.id)));
			const failed = list.error.get();
			const failedSources = list.failed.get();
			return t`
				<ui-pull-refresh @refresh=${(e: PullRefreshEvent) => { if (!list.loading.peek()) e.detail.wait(list.refresh()); }}></ui-pull-refresh>
				<iam-page-actions class="head">
					<ui-icon-button class="refresh-btn" icon="refresh" label=${list.loading.get() ? 'Refreshing...' : 'Refresh'}><button type="button" ?disabled=${list.loading.get()} @click=${() => void list.refresh()}></button></ui-icon-button>
				</iam-page-actions>
				<h1>Home</h1>
				${failed ? t`<p class="callout warning" role="status">Could not load the list${list.sources.length > 1 ? ` of ${failedSources.join(', ')}` : ''}${docs.length ? ', showing the saved one' : ''}: ${describeError(failed, { signedIn: signedIn.get() })}</p>` : null}
				<div class="doc-cards" aria-busy=${list.loading.get() && !docs.length ? 'true' : 'false'}>${list.loading.get() && !docs.length ? cardsSkeleton() : docs.map((d) => this.#card(list, d))}</div>
				${list.loaded.get() && !docs.length && !failed ? t`<p>No docs yet.</p>` : null}
				<div class="list-end">
					${list.loadingMore.get()
						? t`<span class="spinner" role="status" aria-label="Loading"></span>`
						: list.exhausted.get() || !docs.length
							? null
							: t`<button type="button" class="text" @click=${() => void list.more()}>Load more</button>`}
				</div>
				${signedIn.get() ? t`<iam-new-doc-button .sources=${list.sources}></iam-new-doc-button>` : null}`;
		};
	}
}
