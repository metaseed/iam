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
import type { Commit } from '../github/model.ts';
import type { DocMeta } from '../cache/model.ts';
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
	/** A commit sha: show the doc as of that commit (read-only) instead of the newest version. */
	@searchParam('ver') readonly ver?: string;

	/** The text of the doc at `ver`; the store keeps only the newest version. */
	#versionText = state<string | undefined>(undefined);
	/** The commit at `ver`, for the banner (best effort: the doc shows without it). */
	#versionCommit = state<Commit | undefined>(undefined);

	/** Only tracks loading and errors; the content itself comes from the store. */
	#load?: Resource<true>;
	#store = state<Awaited<ReturnType<typeof getCaches>>['store'] | undefined>(undefined);
	#rendered?: ReturnType<typeof renderedDoc>;

	protected override connect(): void {
		this.#load = resource(
			() => (this.docId ? { id: Number(this.docId), format: this.format ?? 'md', ver: this.ver } : undefined),
			async ({ id, format, ver }, signal) => {
				const { store, storeCache, githubCache } = await getCaches(this.src);
				this.#store.set(store);
				store.currentId.set(id);
				if (ver) {
					this.#versionText.set(undefined);
					this.#versionCommit.set(undefined);
					void githubCache.readCommit(ver).then((c) => { if (this.ver === ver) this.#versionCommit.set(c); }, (e) => console.warn('commit', e));
					void (async () => { try { for await (const _ of storeCache.readMeta(id)); } catch (e) { console.warn('meta', e); } })(); // for "Created", which the old text does not carry
					this.#versionText.set(await githubCache.readVersion(id, format, ver, signal));
					return true as const;
				}
				this.#versionText.set(undefined);
				for await (const _ of storeCache.readContent(id, format)); // cached copy first, then a newer one
				if (!store.getContent(id)) throw new Error(`Doc ${id} was not found.`);
				return true as const;
			},
		);
		this.#rendered = renderedDoc(
			() => (this.ver ? this.#versionText.get() : this.#store.get()?.contents.getByKey(Number(this.docId))?.content),
			(source) => renderMarkdown(source, hostEnv(features, 'view')),
		);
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
		// the doc lives in this element's shadow root, so the browser's own #hash scrolling cannot find the heading
		this.#scrollToHeadIdIfInUrl(article);
		const tag = (name: string) => this.#store.get()?.tags.getByKey(name); // read in the widget's template: reactive
		this.#undecorate = mountView(features, article, {
			meta: value.meta, tag, id: Number(this.docId), format: this.format, src: this.src,
			openVersion: (sha) => this.#navigate(docHref('doc', this.docId!, this.format ?? 'md', this.src, undefined, sha)), history: () => getCaches(this.src).then(({ githubCache }) => githubCache.history(Number(this.docId), this.format ?? 'md')), loadMetas: (ids) => this.#loadMetas(ids),
			docMeta: (id) => this.#store.get()?.metas.getByKey(id),
			// on an old history version "updated" is when that version was saved, not when the newest one was
			metaSignal: (id) => computed(() => {
				const meta = this.#store.get()?.metas.getByKey(id);
				if (!meta || !this.ver || id !== Number(this.docId)) return meta;
				const commit = this.#versionCommit.get();
				const saved = commit ? new Date(commit.commit.committer.date) : undefined;
				// no known save date yet (or the lookup failed): show no date, never the newest version's
				return { createDate: meta.createDate, updateDate: saved && !Number.isNaN(saved.getTime()) ? saved : undefined } as unknown as DocMeta; // the widget reads only these two; read them off the store's node one by one
			})
		}, (url) => this.#navigate(url));
	}

	/** Scrolls to the heading named by the url's #hash; the browser cannot, as the doc lives in this element's shadow root. */
	#scrollToHeadIdIfInUrl(article: HTMLElement): void {
		const id = decodeURIComponent(location.hash.slice(1));
		if (!id) return;
		const target = Array.from(article.querySelectorAll<HTMLElement>('[id]')).find((e) => e.id === id);
		if (target) requestAnimationFrame(() => target.scrollIntoView());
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

	/** "Saved <time> by <name>: <note>" for the banner; empty until the commit is known. */
	#versionInfo(): string {
		const c = this.#versionCommit.get();
		if (!c) return '';
		const note = /, change:\s*(.*)$/.exec(c.commit.message)?.[1] ?? c.commit.message; // the date is in the doc's info line
		return ` Saved by ${c.commit.author.name}: "${note}".`;
	}

	protected override template() {
		// the banner above an old version of the doc; called inside the render below, so the commit it reads is tracked there
		const oldVersionBanner = (ver: string, docId: string) => t`<p class="callout warning" role="status"><b>You are viewing an old version (<code>${ver.slice(0, 7)}</code>), read-only.</b><br/>${this.#versionInfo()} <a href=${docHref('doc', docId, this.format ?? 'md', this.src)}><br/>Back to the newest version</a></p>`;
		return () => {
			const load = this.#load;
			if (!this.docId) return t`<p class="callout warning">Missing <code>?id=</code>.</p>`;
			if (!load) return;
			const value = this.#rendered?.get();
			if (load.error.get() && !value) return t`<p class="callout danger" role="alert">${describeError(load.error.get(), { signedIn: isSignedIn() })}<br><small>${errorDetail(load.error.get())}</small></p>`;
			if (!value) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			return t`
				<iam-doc-notice .store=${this.#store} .docId=${Number(this.docId)} .error=${load.error}></iam-doc-notice>
				${this.ver ? oldVersionBanner(this.ver, this.docId) : null}
				<iam-pull-refresh threshold="90" @refresh=${(e: PullRefreshEvent) => e.detail.wait(this.#refresh())}></iam-pull-refresh>
				<div class="head">
					<iam-icon-button class="refresh-btn" icon="refresh" label=${this.#refreshing.get() ? 'Checking...' : 'Check for a newer version'}><button type="button" ?disabled=${this.#refreshing.get()} @click=${() => void this.#refresh()}></button></iam-icon-button>
					${isSignedIn() && !this.ver ? t`<iam-icon-button icon="edit" label="Edit"><a href=${docHref('edit', this.docId, this.format ?? 'md', this.src)}></a></iam-icon-button>` : null}
				</div>
				<article>${unsafeHtml(value.html)}</article>`;
		};
	}
}