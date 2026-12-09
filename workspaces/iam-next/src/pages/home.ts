// Home: the doc list (newest first), as cards. The route is `keepAlive`: the same element instance is shown again
// when you come back, so the list, the loaded pages and the scroll position of the list survive navigation.
// The tags cloud opens in a modal and the doc tree in a side panel (both loaded on first use). Not yet ported:
// pull-to-refresh by touch (a button for now).
//
// UI: the in-house layer (`ui/tokens.css`, `ui/base.css`, native `<dialog>`), no Web Awesome in this page. The card
// follows the old `doc-item.component.scss`: max 400px wide, title 22px (3 lines), summary 16px (6 lines), the id small
// and grey in the top right corner, the delete button shown on hover.
import { css, t, tag, state, unsafeHtml, UIElement } from '@std-ui/core';
import { pageStyles } from '../ui/page-styles.ts';
import { getAllCaches } from '../caches.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { isSignedIn } from '../github/auth.ts';
import { svgIcon } from '../ui/icons.ts';
import { modal, panel } from '../ui/native-dialog.ts';
import { snackbar } from '../ui/native-snackbar.ts';
import { createDocList } from './doc-list.ts';
import { createMergedDocList, docRef, type MergedDoc, type MergedDocList } from './merged-doc-list.ts';

const MORE_MARGIN = '400px';

@tag('iam-home')
export class HomePage extends UIElement {
	static override styles = [
		pageStyles,
		css`
			:host { max-width: 56rem; }
			/* page actions sit in the app's top bar (fixed over its right side, left of search and theme) */
			.head { position: fixed; top: 0; right: calc(2 * var(--iam-touch) + 3 * var(--iam-space-2)); z-index: 9; transform: translateY(var(--iam-bar-offset, 0px)); transition: var(--iam-bar-transition, none); display: flex; align-items: center; gap: 0.25rem; height: calc(var(--iam-touch) + 2 * var(--iam-space-1)); }
			.head button.icon:disabled svg { animation: iam-spin 0.8s linear infinite; }
			.doc-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 18rem), 400px)); gap: var(--iam-space-4); margin-block: var(--iam-space-4); }
			.doc-card { position: relative; display: flex; gap: var(--iam-space-2); padding: var(--iam-space-3) var(--iam-space-4); background: var(--iam-surface-2); border-radius: var(--iam-radius-m); box-shadow: var(--iam-shadow-2); }
			.doc-card.multi { padding-top: calc(var(--iam-space-3) + 0.5rem); }
			.doc-card.multi .doc-id { top: var(--iam-space-1); line-height: 1.2; }
			.doc-link { flex: 1; min-width: 0; display: flex; gap: var(--iam-space-3); align-items: flex-start; color: inherit; text-decoration: none; }
			.doc-link:hover .doc-title { text-decoration: underline; }
			/* top right: the id; with several sources one pill "repo · id", shown on hover or focus (always on touch) */
			.doc-id { position: absolute; top: var(--iam-space-2); right: var(--iam-space-4); display: flex; align-items: center; gap: var(--iam-space-1); font-size: var(--iam-font-size-small); line-height: 1.4; color: var(--iam-on-surface-muted); pointer-events: none; }
			.doc-src { padding: 0 var(--iam-space-2); border-radius: var(--iam-radius-full); background: color-mix(in srgb, var(--iam-surface-2) 88%, var(--iam-primary)); opacity: 0; transition: opacity 0.12s; }
			.doc-card:hover .doc-src, .doc-card:focus-within .doc-src { opacity: 1; }
			@media (hover: none) { .doc-src { opacity: 1; } }
			@media (prefers-reduced-motion: reduce) { .doc-src { transition: none; } }
			.doc-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--iam-space-1); }
			.doc-title { font-size: 1.375rem; font-weight: 400; line-height: 1.2; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; padding-inline-end: 2.5rem; }
			.doc-summary { font-size: 1rem; line-height: 1.2; color: var(--iam-on-surface-muted); display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
			.doc-image { width: 5.5rem; height: 5.5rem; object-fit: cover; border-radius: var(--iam-radius-s); }
			.doc-delete { align-self: flex-end; opacity: 0; color: var(--iam-on-surface-muted); }
			.doc-card:hover .doc-delete, .doc-card:focus-within .doc-delete { opacity: 1; }
			@media (hover: none) { .doc-delete { opacity: 1; } }
			/* New doc: a floating action button, in the DOM only when signed in (the only way to edit) */
			.fab {
				position: fixed; right: 1.25rem; bottom: 1.25rem; z-index: 10;
				display: inline-flex; align-items: center; justify-content: center;
				width: 3.5rem; height: 3.5rem; border-radius: 50%; text-decoration: none;
				color: var(--iam-on-accent); background: var(--iam-accent); box-shadow: var(--iam-shadow-24);
			}
			.fab:hover { background: color-mix(in srgb, var(--iam-accent) 90%, var(--iam-on-accent)); }
			.fab:focus-visible { outline: 2px solid var(--iam-focus); outline-offset: 2px; }
			.fab svg { width: 1.75rem; height: 1.75rem; }
			.list-end { display: flex; justify-content: center; min-height: 3rem; padding: var(--iam-space-4); }
		`,
	];

	readonly #list = state<MergedDocList | undefined>(undefined);
	/** Docs waiting out the delete countdown (`src#id`): hidden from the list, not yet deleted. Cancel brings them back. */
	readonly #pending = state<ReadonlySet<string>>(new Set());

	#openTree(): void {
		void import('./doc-tree-view.ts').then(() => {
			const tree = document.createElement('iam-doc-tree');
			const sheet = panel(tree, 'Doc tree', 'end');
			this.#track(sheet);
			tree.addEventListener('click', (e) => (e.target as Element).closest?.('a') && sheet.close());
		});
	}

	#openTags(): void {
		void import('./tags-cloud.ts').then(() => {
			const cloud = document.createElement('iam-tags-cloud');
			const sheet = modal(cloud, 'Tags');
			this.#track(sheet);
			cloud.addEventListener('click', (e) => (e.target as Element).closest?.('a') && sheet.close());
		});
	}

	/** Open tree/tags sheets: home is keep-alive, so they must be closed by hand when the page is left. */
	readonly #sheets = new Set<{ close(): void }>();

	#track(sheet: { closed: Promise<void>; close(): void }): void {
		this.#sheets.add(sheet);
		void sheet.closed.then(() => this.#sheets.delete(sheet));
	}

	#started = false;
	#observer?: IntersectionObserver;

	/** The constructor-level one-time setup lives in `connect` guarded by `#started`: connect runs again on every return. */
	protected override connect(): void {
		this.classList.add('iam-ui');
		if (this.#started) return;
		this.#started = true;
		void getAllCaches().then((all) => {
			const list = createMergedDocList(all.map(({ key, store, storeCache }) => ({ key, list: createDocList({ store, storeCache }) })));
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
		for (const sheet of [...this.#sheets]) sheet.close();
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
		this.#setPending(ref, true);
		snackbar(`Deleting "${doc.title}"`, {
			countdown: {
				seconds: 6,
				cancelLabel: `Cancel deleting ${doc.title}`,
				onCancel: () => this.#setPending(ref, false),
				onExpire: async () => {
					try {
						await list.remove(src, doc.id);
						this.#setPending(ref, false);
						snackbar('Doc deleted.');
					} catch (e) {
						console.error('delete doc', doc.id, e);
						this.#setPending(ref, false);
						snackbar(`Could not delete the doc: ${describeError(e, { signedIn: isSignedIn() })}${isSignedIn() ? '' : ' Deleting needs a signed-in user.'}`, { variant: 'danger' });
					}
				},
			},
		});
	}

	/** The source is named in links only when it is not the default one. */
	#card(list: MergedDocList, entry: MergedDoc) {
		const { src, meta: doc } = entry;
		const href = docHref('doc', doc.id, doc.format || 'md', src === list.sources[0] ? undefined : src);
		return t`
			<article class=${list.sources.length > 1 ? 'doc-card multi' : 'doc-card'}>
				<a class="doc-link" href=${href}>
					<span class="doc-info">
						<strong class="doc-title">${doc.title}</strong>
						<span class="doc-summary">${doc.summary}</span>
					</span>
					${doc.imageData ? t`<img class="doc-image" src=${doc.imageData} alt="" loading="lazy" decoding="async" @error=${(e: Event) => ((e.target as HTMLImageElement).hidden = true)} />` : null}
				</a>
				<span class="doc-id" aria-hidden="true">${list.sources.length > 1 ? t`<span class="doc-src">${src.split('/')[1] ?? src} · ${String(doc.id)}</span>` : t`<span>${String(doc.id)}</span>`}</span>
				<button type="button" class="icon doc-delete" aria-label=${`Delete ${doc.title}`} @click=${() => this.#remove(list, entry)}>${unsafeHtml(svgIcon('trash'))}</button>
			</article>`;
	}

	/** "+": a click starts a doc in the default source; with several sources, a long press (or right click) lists them. */
	#pressTimer?: ReturnType<typeof setTimeout>;
	#longPressed = false;

	#pickSource(list: MergedDocList): void {
		const nav = document.createElement('nav');
		nav.className = 'menu-nav';
		nav.setAttribute('aria-label', 'Data source of the new doc');
		list.sources.forEach((src, i) => {
			const a = document.createElement('a');
			a.href = docHref('edit', 'new', 'md', i === 0 ? undefined : src);
			a.textContent = i === 0 ? `${src} (default)` : src;
			nav.append(a);
		});
		const sheet = modal(nav, 'New doc in');
		this.#track(sheet);
		nav.addEventListener('click', (e) => (e.target as Element).closest?.('a') && sheet.close());
	}

	#newDoc(list: MergedDocList) {
		const many = list.sources.length > 1;
		const cancel = () => clearTimeout(this.#pressTimer);
		return t`<a class="fab" href=${docHref('edit', 'new', 'md')} aria-label=${many ? 'New doc (hold to choose the data source)' : 'New doc'} title=${many ? 'New doc (hold to choose the data source)' : 'New doc'}
			@pointerdown=${() => { if (!many) return; this.#longPressed = false; this.#pressTimer = setTimeout(() => { this.#longPressed = true; this.#pickSource(list); }, 500); }}
			@pointerup=${cancel} @pointercancel=${cancel} @pointerleave=${cancel}
			@contextmenu=${(e: Event) => { if (!many) return; e.preventDefault(); this.#longPressed = true; this.#pickSource(list); }}
			@click=${(e: Event) => { if (this.#longPressed) { e.preventDefault(); e.stopPropagation(); this.#longPressed = false; } }}>${unsafeHtml(svgIcon('plus'))}</a>`;
	}

	protected override template() {
		return () => {
			const list = this.#list.get();
			if (!list) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const hidden = this.#pending.get();
			const docs = list.docs.get().filter((d) => !hidden.has(docRef(d.src, d.meta.id)));
			const failed = list.error.get();
			const failedSources = list.failed.get();
			return t`
				<div class="head">
					<button type="button" class="icon" aria-label="Doc tree" title="Doc tree" @click=${() => this.#openTree()}>${unsafeHtml(svgIcon('tree'))}</button>
					<button type="button" class="icon" aria-label="Tags" title="Tags" @click=${() => this.#openTags()}>${unsafeHtml(svgIcon('tag'))}</button>
					<button type="button" class="icon" aria-label=${list.loading.get() ? 'Refreshing...' : 'Refresh'} title="Refresh" ?disabled=${list.loading.get()} @click=${() => void list.refresh()}>${unsafeHtml(svgIcon('refresh'))}</button>
				</div>
				<h1>Home</h1>
				${failed ? t`<p class="callout warning" role="status">Could not load the list${list.sources.length > 1 ? ` of ${failedSources.join(', ')}` : ''}${docs.length ? ', showing the saved one' : ''}: ${describeError(failed, { signedIn: isSignedIn() })}</p>` : null}
				<div class="doc-cards">${docs.map((d) => this.#card(list, d))}</div>
				${list.loaded.get() && !docs.length && !failed ? t`<p>No docs yet.</p>` : null}
				<div class="list-end">
					${list.loadingMore.get() || (list.loading.get() && !docs.length)
						? t`<span class="spinner" role="status" aria-label="Loading"></span>`
						: list.exhausted.get() || !docs.length
							? null
							: t`<button type="button" class="text" @click=${() => void list.more()}>Load more</button>`}
				</div>
				${isSignedIn() ? this.#newDoc(list) : null}`;
		};
	}
}
