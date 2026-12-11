// Doc view at `/doc?id=<n>&f=md`: reads through the caches (store -> IndexedDB -> GitHub), so a doc seen before shows
// at once and is refreshed when GitHub has a newer version.
import { computed, css, state, tag, t, unsafeHtml, UIElement } from '@std-ui/core';
import { markdownStyles } from '../markdown/styles.ts';
import { pageStyles } from '../ui/page-styles.ts';
import { query } from '@std-ui/ext';
import { searchParam, type StdRouter } from '@std-ui/router';
import { getCaches } from '../caches.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError, errorDetail } from '../lib/errors.ts';
import { isSignedIn } from '../github/auth.ts';
import '../ui/buttons/iam-icon-button.ts';
import './doc-notice.ts';
import '../ui/pull-refresh/index.ts';
import type { PullRefreshEvent } from '../ui/pull-refresh/index.ts';
import { snackbar } from '../ui/overlay/native-snackbar.ts';
import { features } from '../features/doc/index.ts';
import { featureStyles, hostEnv, mountView } from '../features/doc/feature.ts';
import { renderedDoc } from '../markdown/rendered.ts';
import { renderMarkdown } from '../markdown/render.ts';
import { resource, type Resource } from '../lib/resource.ts';

@tag('iam-doc-view')
export class DocView extends UIElement {
	static override styles = [
		pageStyles,
		markdownStyles,
		...featureStyles(features),
		css`
			.doc-notice { margin-bottom: 1rem; }
			/* touch screens refresh by pulling down; the button is for mouse and keyboard */
			@media (pointer: coarse) and (hover: none) { .head .refresh-btn { display: none; } }
			.head button.icon:disabled svg { animation: spin 0.8s linear infinite; }
			@keyframes spin { to { transform: rotate(360deg); } }
			/* page actions sit in the app's top bar (fixed over its right side, left of the search, me and theme icons), as in the editor */
			.head { position: fixed; top: 0; right: calc(2 * var(--iam-touch) + 3 * var(--iam-space-2)); z-index: 9; transform: translateY(var(--iam-bar-offset, 0px)); transition: var(--iam-bar-transition, none); display: flex; align-items: center; height: calc(var(--iam-touch) + 2 * var(--iam-space-1)); }
		`,
	];

	@searchParam('id') readonly docId?: string;
	@searchParam('f') readonly format?: string;
	@searchParam('src') readonly src?: string;

	/** Only tracks loading and errors; the content itself comes from the store. */
	#load?: Resource<true>;
	#store = state<Awaited<ReturnType<typeof getCaches>>['store'] | undefined>(undefined);
	#rendered?: ReturnType<typeof renderedDoc>;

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
	@query('article') article!: HTMLElement | null;

	protected override updated(): void {
		const value = this.#rendered?.get();
		const article = this.article;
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

	#refreshing = state(false);

	/** Reads the doc again (cached copy, then GitHub) and says whether a newer version came. */
	async #refresh(): Promise<void> {
		if (this.#refreshing.peek() || !this.docId) return;
		this.#refreshing.set(true);
		try {
			const { store, storeCache } = await getCaches(this.src);
			const id = Number(this.docId);
			const before = store.contents.getByKey(id)?.content;
			for await (const _ of storeCache.readContent(id, this.format ?? 'md'));
			snackbar(store.contents.getByKey(id)?.content === before ? 'Up to date' : 'Updated to the newest version', { variant: 'success', duration: 2500 });
		} catch (e) {
			snackbar(`Could not check for a newer version: ${describeError(e, { signedIn: isSignedIn() })}`, { variant: 'danger' });
		} finally {
			this.#refreshing.set(false);
		}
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
			if (load.error.get() && !value) return t`<p class="callout danger" role="alert">${describeError(load.error.get(), { signedIn: isSignedIn() })}<br><small>${errorDetail(load.error.get())}</small></p>`;
			if (!value) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			return t`
				<iam-doc-notice .store=${this.#store} .docId=${Number(this.docId)} .error=${load.error}></iam-doc-notice>
				<iam-pull-refresh threshold="90" @refresh=${(e: PullRefreshEvent) => e.detail.wait(this.#refresh())}></iam-pull-refresh>
				<div class="head">
					<iam-icon-button class="refresh-btn" icon="refresh" label=${this.#refreshing.get() ? 'Checking...' : 'Check for a newer version'}><button type="button" ?disabled=${this.#refreshing.get()} @click=${() => void this.#refresh()}></button></iam-icon-button>
					${isSignedIn() ? t`<iam-icon-button icon="edit" label="Edit"><a href=${docHref('edit', this.docId, this.format ?? 'md', this.src)}></a></iam-icon-button>` : null}
				</div>
				<article>${unsafeHtml(value.html)}</article>`;
		};
	}
}