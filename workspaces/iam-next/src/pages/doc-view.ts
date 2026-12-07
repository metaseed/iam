// Doc view at `/doc?id=<n>&f=md`: reads through the caches (store -> IndexedDB -> GitHub), so a doc seen before shows
// at once and is refreshed when GitHub has a newer version.
import '../ui/components.ts';
import { computed, css, state, tag, t, unsafeHtml, UIElement } from '@std-ui/core';
import { markdownStyles } from '../markdown/styles.ts';
import { pageStyles } from '../ui/page-styles.ts';
import { searchParam } from '@std-ui/router';
import { getCaches } from '../caches.ts';
import { createDecorators, decorate } from '../markdown/decorate.ts';
import { renderedDoc } from '../markdown/rendered.ts';
import { isOnline } from '../lib/online.ts';
import { resource, type Resource } from '../lib/resource.ts';

@tag('iam-doc-view')
export class DocView extends UIElement {
	static override styles = [pageStyles, markdownStyles, css`.doc-notice { margin-bottom: 1rem; }`];

	@searchParam('id') readonly docId?: string;
	@searchParam('f') readonly format?: string;

	/** Only tracks loading and errors; the content itself comes from the store. */
	#load?: Resource<true>;
	#store = state<Awaited<ReturnType<typeof getCaches>>['store'] | undefined>(undefined);
	#rendered?: ReturnType<typeof renderedDoc>;

	protected override connect(): void {
		this.#load = resource(
			() => (this.docId ? { id: Number(this.docId), format: this.format ?? 'md' } : undefined),
			async ({ id, format }) => {
				const { store, storeCache } = await getCaches();
				this.#store.set(store);
				store.currentId.set(id);
				for await (const _ of storeCache.readContent(id, format)); // cached copy first, then a newer one
				if (!store.getContent(id)) throw new Error(`Doc ${id} was not found.`);
				return true as const;
			},
		);
		this.#rendered = renderedDoc(() => this.#store.get()?.contents.getByKey(Number(this.docId))?.content);
	}

	/** The rendered doc the widgets were inserted for, and the function that removes them again. */
	#decoratedFor?: object;
	#undecorate?: () => void;
	readonly #decorators = createDecorators();

	/** Runs after each render: when the doc changed, insert the widgets into the new html (once, not per render). */
	protected override updated(): void {
		const value = this.#rendered?.get();
		const article = this.querySelector('article');
		if (!value || !article || value === this.#decoratedFor) return;
		this.#undecorate?.();
		this.#decoratedFor = value;
		const tag = (name: string) => this.#store.get()?.tags.getByKey(name); // read in the widget's template: reactive
		this.#undecorate = decorate(article, { meta: value.meta, tag, id: Number(this.docId), format: this.format, history: () => getCaches().then(({ githubCache }) => githubCache.history(Number(this.docId), this.format ?? 'md')), loadMetas: (ids) => this.#loadMetas(ids),
		 docMeta: (id) => this.#store.get()?.metas.getByKey(id),
		 metaSignal: (id) => computed(() => this.#store.get()?.metas.getByKey(id)) }, this.#decorators);
	}

	/** Reads the metas of the sub pages (store -> IndexedDB -> GitHub); the widget updates as they arrive. */
	#loadMetas(ids: readonly number[]): void {
		void getCaches().then(({ storeCache }) =>
			Promise.all(ids.map(async (id) => { try { for await (const _ of storeCache.readMeta(id)); } catch (e) { console.warn('sub page meta', id, e); } })));
	}

	protected override disconnect(): void {
		this.#undecorate?.();
		this.#decoratedFor = this.#undecorate = undefined;
		this.#load?.dispose();
	}

	protected override template() {
		return () => {
			const load = this.#load;
			if (!this.docId) return t`<wa-callout variant="warning">Missing <code>?id=</code>.</wa-callout>`;
			if (!load) return;
			const value = this.#rendered?.get();
			if (load.error.get() && !value) return t`<wa-callout variant="danger">${String(load.error.get())}</wa-callout>`;
			if (!value) return t`<wa-spinner style="font-size: 2rem"></wa-spinner>`;
			const store = this.#store.get();
			const id = Number(this.docId);
			const status = store?.statuses.getByKey(id);
			// One notice at most, the most important first. The doc itself is always shown (from the local copy).
			let notice: ReturnType<typeof t> | undefined;
			if (store?.contents.getByKey(id)?.isDeleted) {
				notice = t`<wa-callout variant="danger" class="doc-notice">This doc was deleted.</wa-callout>`;
			} else if (status?.isSyncing) {
				notice = t`<wa-callout variant="neutral" class="doc-notice" role="status">Saving to GitHub...</wa-callout>`;
			} else if (status?.isDbDirty || status?.isStoreDirty) {
				notice = t`<wa-callout variant="warning" class="doc-notice" role="status">Changes are saved on this device and not yet on GitHub.</wa-callout>`;
			} else if (!isOnline().get()) {
				notice = t`<wa-callout variant="neutral" class="doc-notice" role="status">Offline: showing the copy saved on this device.</wa-callout>`;
			} else if (load.error.get()) {
				notice = t`<wa-callout variant="warning" class="doc-notice" role="status">Could not check for a newer version. Showing the saved copy.</wa-callout>`;
			}
			return t`
				${notice}
				<article>${unsafeHtml(value.html)}</article>`;
		};
	}
}