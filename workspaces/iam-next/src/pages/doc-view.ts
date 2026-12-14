// Doc view at `/doc?id=<n>&f=md`: reads through the caches (store -> IndexedDB -> GitHub), so a doc seen before shows
// at once and is refreshed when GitHub has a newer version.
import { computed, css, state, tag, t, unsafeHtml, UIElement, type TemplateResult } from '@std-ui/core';
import { markdownStyles } from '../markdown/styles.ts';
import { pageStyles } from '../ui/page-styles.ts';
import { query } from '@std-ui/ext';
import { searchParam } from '@std-ui/router';
import { repos } from '../services/repos.ts';
import { nav } from '../services/nav.ts';
import { docHref } from '../lib/doc-link.ts';
import { ReadSession } from '../session/read-session.ts';
import { describeError, errorDetail } from '../lib/errors.ts';
import { signedIn } from '../github/auth.ts';
import { confirm, snackbar, type PullRefreshEvent } from '@std-ui/components';
import { applyVersion } from '../session/apply-version.ts';
import './doc-notice.ts';
import { features } from '../features/doc/index.ts';
import { featureStyles, hostEnv, mountView } from '../features/doc/feature.ts';
import type { Commit } from '../github/model.ts';
import type { DocMeta } from '../cache/model.ts';
import { renderedDoc } from '../markdown/rendered.ts';
import { renderMarkdown } from '../markdown/render.ts';
import { resource, type Resource } from '../lib/resource.ts';
import { pageSkeleton, skeletonStyles } from '../ui/skeleton/skeleton.ts';

const bannerDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

@tag('iam-doc-view')
export class DocView extends UIElement {
	static override styles = [
		skeletonStyles,
		pageStyles,
		markdownStyles,
		...featureStyles(features),
		css`
			.doc-notice { margin-bottom: 1rem; }
			/* the links and buttons of the old-version banner: one row under the text */
			.callout .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin-top: 0.5rem; }
			/* a link (it goes somewhere) and a button (it changes the doc) look the same: both are outlined buttons */
			.callout .actions a, .callout .actions button { display: inline-flex; align-items: center; box-sizing: border-box; font: inherit; font-size: 0.9em; line-height: 1.2; letter-spacing: normal; padding: 0.35rem 0.85rem; min-height: 0; border-radius: var(--ui-radius, 0.375rem); border: 1px solid currentColor; background: transparent; color: inherit; text-decoration: none; cursor: pointer; }
			.callout .actions a:hover, .callout .actions button:hover:not(:disabled) { background: color-mix(in srgb, currentColor 12%, transparent); }
			.callout .actions button:disabled { opacity: 0.6; cursor: progress; }
			/* touch screens refresh by pulling down; the button is for mouse and keyboard */
			@media (pointer: coarse) and (hover: none) { .head .refresh-btn { display: none; } }
			.head button.icon:disabled svg { animation: spin 0.8s linear infinite; }
			@keyframes spin { to { transform: rotate(360deg); } }
			/* page actions sit in the app's top bar (fixed over its right side, left of the search, me and theme icons), as in the editor */
			.head { position: fixed; top: 0; right: calc(2 * var(--ui-touch) + 3 * var(--ui-space-2)); z-index: 9; transform: translateY(var(--iam-bar-offset, 0px)); transition: var(--iam-bar-transition, none); display: flex; align-items: center; height: calc(var(--ui-touch) + 2 * var(--ui-space-1)); }
		`,
	];

	@searchParam('id') readonly docId?: string;
	@searchParam('f') readonly format?: string;
	@searchParam('src') readonly src?: string;
	/** A commit sha: show the doc as of that commit (read-only) instead of the newest version. */
	@searchParam('ver') readonly ver?: string;

	/** The doc being shown: all that is about the doc (text, version, commits) lives there, not in this page. */
	#session = state<ReadSession | undefined>(undefined);

	/** Only tracks loading and errors; the content itself comes from the session. */
	#load?: Resource<true>;
	#rendered?: ReturnType<typeof renderedDoc>;

	protected override connect(): void {
		this.#load = resource(
			() => (this.docId ? { id: Number(this.docId), format: this.format ?? 'md', ver: this.ver } : undefined),
			async ({ id, format, ver }, signal) => {
				const repo = await repos.get(this.src);
				const session = new ReadSession({ repo, navigate: nav.go }, { id, format, src: this.src, ver });
				this.#session.set(session);
				await session.load(signal);
				return true as const;
			},
		);
		this.#rendered = renderedDoc(
			() => this.#session.get()?.text.get(),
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
		const session = this.#session.peek();
		if (!session) return;
		this.#undecorate = mountView(features, article, { meta: value.meta, session }, nav.go);
	}

	/** Scrolls to the heading named by the url's #hash; the browser cannot, as the doc lives in this element's shadow root. */
	#scrollToHeadIdIfInUrl(article: HTMLElement): void {
		const id = decodeURIComponent(location.hash.slice(1));
		if (!id) return;
		const target = Array.from(article.querySelectorAll<HTMLElement>('[id]')).find((e) => e.id === id);
		if (target) requestAnimationFrame(() => target.scrollIntoView());
	}

	protected override disconnect(): void {
		this.#undecorate?.();
		this.#decoratedFor = this.#undecorate = undefined;
		this.#load?.dispose();
	}

	/** Reads the doc again and tells the user whether a newer version came. */
	async #refresh(): Promise<void> {
		const session = this.#session.peek();
		if (!session) return;
		try {
			const changed = await session.refresh();
			snackbar(changed ? 'Updated to the newest version' : 'Up to date', { variant: 'success', duration: 2500 });
		} catch (e) {
			snackbar(`Could not check for a newer version: ${describeError(e, { signedIn: signedIn.get() })}`, { variant: 'danger' });
		}
	}

	#applying = state(false);

	/** Makes the old version the newest one (a new commit), after the user confirms. */
	async #applyVersion(): Promise<void> {
		const session = this.#session.peek();
		const { ver } = this;
		if (!session || !ver || this.#applying.peek()) return;
		const ok = await confirm(`Make the version saved ${this.#savedAt() ?? ver.slice(0, 7)} the newest version? It is saved as a new version; the history keeps all the others.`, { title: 'Apply this version', ok: 'Apply' });
		if (!ok) return;
		this.#applying.set(true);
		try {
			const result = await applyVersion(session, { repo: session.repo, navigate: nav.go });
			snackbar(result === 'same' ? 'It is already the newest version' : 'Version applied', { variant: 'success', duration: 2500 });
			nav.go(session.versionHref(''));
		} catch (e) {
			snackbar(`Could not apply the version: ${describeError(e, { signedIn: signedIn.get() })}`, { variant: 'danger' });
		} finally {
			this.#applying.set(false);
		}
	}

	/** How the banner names the old version: when it was saved, as the history lists it (the short sha until the commit is known). */
	#versionWhen(ver: string): string | TemplateResult {
		return this.#savedAt() ?? t`<code>${ver.slice(0, 7)}</code>`;
	}

	/** When the old version was saved, formatted like the history list; undefined until the commit is known. */
	#savedAt(): string | undefined {
		const date = this.#session.get()?.versionCommit.get()?.commit.committer.date;
		const saved = date ? new Date(date) : undefined;
		return saved && !Number.isNaN(saved.getTime()) ? bannerDate.format(saved) : undefined;
	}

	/** "Saved <time> by <name>: <note>" for the banner; empty until the commit is known. */
	#versionInfo(): string {
		const c = this.#session.get()?.versionCommit.get();
		if (!c) return '';
		const note = /, change:\s*(.*)$/.exec(c.commit.message)?.[1] ?? c.commit.message; // the date is in the doc's info line
		return ` Saved by ${c.commit.author.name}: "${note}".`;
	}

	protected override template() {
		// the banner above an old version of the doc; called inside the render below, so the commit it reads is tracked there
		const oldVersionBanner = (ver: string, docId: string) => t`<p class="callout warning" role="status"><b>You are viewing an old version (${this.#versionWhen(ver)}), read-only.</b><br/>${this.#versionInfo()}<span class="actions"><a href=${docHref('doc', docId, this.format ?? 'md', this.src)}>Back to the newest version</a>${signedIn.get() ? t`<button type="button" class="apply-version" ?disabled=${this.#applying.get()} @click=${() => void this.#applyVersion()}>${this.#applying.get() ? 'Applying...' : 'Apply this version'}</button>` : null}</span></p>`;
		return () => {
			const load = this.#load;
			if (!this.docId) return t`<p class="callout warning">Missing <code>?id=</code>.</p>`;
			if (!load) return;
			const value = this.#rendered?.get();
			if (load.error.get() && !value) return t`<p class="callout danger" role="alert">${describeError(load.error.get(), { signedIn: signedIn.get() })}<br><small>${errorDetail(load.error.get())}</small></p>`;
			if (!value) return pageSkeleton();
			return t`
				<iam-doc-notice .repo=${this.#session.get()?.repo} .docId=${Number(this.docId)} .error=${load.error}></iam-doc-notice>
				${this.ver ? oldVersionBanner(this.ver, this.docId) : null}
				<ui-pull-refresh threshold="90" @refresh=${(e: PullRefreshEvent) => e.detail.wait(this.#refresh())}></ui-pull-refresh>
				<div class="head">
					<ui-icon-button class="refresh-btn" icon="refresh" label=${(this.#session.get()?.refreshing.get() ?? false) ? 'Checking...' : 'Check for a newer version'}><button type="button" ?disabled=${(this.#session.get()?.refreshing.get() ?? false)} @click=${() => void this.#refresh()}></button></ui-icon-button>
					${signedIn.get() && !this.ver ? t`<ui-icon-button icon="edit" label="Edit"><a href=${docHref('edit', this.docId, this.format ?? 'md', this.src)}></a></ui-icon-button>` : null}
				</div>
				<article>${unsafeHtml(value.html)}</article>`;
		};
	}
}