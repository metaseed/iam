// Doc view at `/doc?id=<n>&f=md`: reads through the caches (store -> IndexedDB -> GitHub), so a doc seen before shows
// at once and is refreshed when GitHub has a newer version.
import { computed, css, state, switchCase, tag, t, unsafeHtml, UIElement } from '@std-ui/core';
import { markdownStyles } from '../markdown/styles.ts';
import { pageStyles } from '../ui/page-styles.ts';
import { searchParam, type StdRouter } from '@std-ui/router';
import { getCaches } from '../caches.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { isSignedIn } from '../github/auth.ts';
import { svgIcon } from '../ui/icons.ts';
import { features } from '../features/doc/index.ts';
import { featureStyles, hostEnv, mountView } from '../features/doc/feature.ts';
import { renderedDoc } from '../markdown/rendered.ts';
import { renderMarkdown } from '../markdown/render.ts';
import { isOnline } from '../lib/online.ts';
import { resource, type Resource } from '../lib/resource.ts';

@tag('iam-doc-view')
export class DocView extends UIElement {
	static override styles = [
		pageStyles,
		markdownStyles,
		...featureStyles(features),
		css`
			.doc-notice { margin-bottom: 1rem; }
			/* page actions sit in the app's top bar (fixed over its right side, left of the search, me and theme icons), as in the editor */
			.head { position: fixed; top: 0; right: calc(2 * var(--iam-touch) + 3 * var(--iam-space-2)); z-index: 9; transform: translateY(var(--iam-bar-offset, 0px)); transition: var(--iam-bar-transition, none); display: flex; align-items: center; height: calc(var(--iam-touch) + 2 * var(--iam-space-1)); }
			.head a.icon { display: inline-flex; align-items: center; justify-content: center; width: var(--iam-touch); height: var(--iam-touch); color: inherit; border-radius: 50%; }
			.head a.icon:hover { background: var(--iam-divider); }
			.head a.icon svg { width: 1.25rem; height: 1.25rem; }
		`,
	];

	@searchParam('id') readonly docId?: string;
	@searchParam('f') readonly format?: string;
	@searchParam('src') readonly src?: string;

	/** Only tracks loading and errors; the content itself comes from the store. */
	#load?: Resource<true>;
	#store = state<Awaited<ReturnType<typeof getCaches>>['store'] | undefined>(undefined);
	#rendered?: ReturnType<typeof renderedDoc>;

	/**
	 * The one notice above the doc, the most important first (the doc itself is always shown, from the local copy).
	 * A signal, so `switchCase` swaps the notice without re-running the whole template.
	 */
	readonly #notice = computed<'deleted' | 'syncing' | 'unsaved' | 'offline' | 'stale' | 'none'>(() => {
		const store = this.#store.get();
		const id = Number(this.docId);
		const status = store?.statuses.getByKey(id);
		if (store?.contents.getByKey(id)?.isDeleted) return 'deleted';
		if (status?.isSyncing) return 'syncing';
		if (status?.isDbDirty || status?.isStoreDirty) return 'unsaved';
		if (!isOnline().get()) return 'offline';
		if (this.#load?.error.get()) return 'stale';
		return 'none';
	});
	readonly #staleReason = computed(() => describeError(this.#load?.error.get(), { signedIn: isSignedIn() }));

	protected override connect(): void {
		this.#load = resource(
			() => (this.docId ? { id: Number(this.docId), format: this.format ?? 'md' } : undefined),
			async ({ id, format }) => {
				const { store, storeCache } = await getCaches(this.src);
				this.#store.set(store);
				store.currentId.set(id);
				for await (const _ of storeCache.readContent(id, format)); // cached copy first, then a newer one
				if (!store.getContent(id)) throw new Error(`Doc ${id} was not found.`);
				return true as const;
			},
		);
		this.#rendered = renderedDoc(() => this.#store.get()?.contents.getByKey(Number(this.docId))?.content, (source) => renderMarkdown(source, hostEnv(features, 'view')));
	}

	/** The rendered doc the widgets were inserted for, and the function that removes them again. */
	#decoratedFor?: object;
	#undecorate?: () => void;
	/** Runs after each render: when the doc changed, insert the widgets into the new html (once, not per render). */
	protected override updated(): void {
		const value = this.#rendered?.get();
		const article = this.querySelector('article');
		if (!value || !article || value === this.#decoratedFor) return;
		this.#undecorate?.();
		this.#decoratedFor = value;
		const tag = (name: string) => this.#store.get()?.tags.getByKey(name); // read in the widget's template: reactive
		this.#undecorate = mountView(features, article, { meta: value.meta, tag, id: Number(this.docId), format: this.format, src: this.src, history: () => getCaches(this.src).then(({ githubCache }) => githubCache.history(Number(this.docId), this.format ?? 'md')), loadMetas: (ids) => this.#loadMetas(ids),
		 docMeta: (id) => this.#store.get()?.metas.getByKey(id),
		 metaSignal: (id) => computed(() => this.#store.get()?.metas.getByKey(id)) }, (url) => this.#navigate(url));
	}

	/** Reads the metas of the sub pages (store -> IndexedDB -> GitHub); the widget updates as they arrive. */
	#loadMetas(ids: readonly number[]): void {
		void getCaches(this.src).then(({ storeCache }) =>
			Promise.all(ids.map(async (id) => { try { for await (const _ of storeCache.readMeta(id)); } catch (e) { console.warn('sub page meta', id, e); } })));
	}

	protected override disconnect(): void {
		this.#undecorate?.();
		this.#decoratedFor = this.#undecorate = undefined;
		this.#load?.dispose();
	}

	/** Goes to an app url through the router (for the features). */
	#navigate(url: string): void {
		const router = (this.closest('std-router') as StdRouter | null)?.router;
		if (router) router.navigate(url);
		else location.assign(url);
	}

	protected override template() {
		return () => {
			const load = this.#load;
			if (!this.docId) return t`<p class="callout warning">Missing <code>?id=</code>.</p>`;
			if (!load) return;
			const value = this.#rendered?.get();
			if (load.error.get() && !value) return t`<p class="callout danger" role="alert">${describeError(load.error.get(), { signedIn: isSignedIn() })}</p>`;
			if (!value) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			return t`
				${switchCase(this.#notice, {
					deleted: () => t`<p class="callout danger doc-notice">This doc was deleted.</p>`,
					syncing: () => t`<p class="callout doc-notice" role="status">Saving to GitHub...</p>`,
					unsaved: () => t`<p class="callout warning doc-notice" role="status">Changes are saved on this device and not yet on GitHub.</p>`,
					offline: () => t`<p class="callout doc-notice" role="status">Offline: showing the copy saved on this device.</p>`,
					stale: () => t`<p class="callout warning doc-notice" role="status">Could not check for a newer version: ${this.#staleReason} Showing the saved copy.</p>`,
					none: () => null,
				})}
				${isSignedIn() ? t`<div class="head"><a class="icon" href=${docHref('edit', this.docId, this.format ?? 'md', this.src)} aria-label="Edit" title="Edit">${unsafeHtml(svgIcon('edit'))}</a></div>` : null}
				<article>${unsafeHtml(value.html)}</article>`;
		};
	}
}