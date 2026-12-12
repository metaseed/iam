// `<iam-doc-card>`: the card of a doc (title, summary, picture, id in the top right corner), used by the home list and
// the sub pages. It follows the old `doc-item.component.scss`: title 22px (3 lines), summary 16px (6 lines), id small and
// grey. Slots: `action` (shown on hover, e.g. the delete button) and `footer` (under the text, e.g. version and dates).
import { css, state, t, tag, UIElement } from '@std-ui/core';
import type { DocMeta } from '../cache/model.ts';

@tag('iam-doc-card')
export class DocCard extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { content-visibility: auto; contain-intrinsic-size: auto 6rem; position: relative; display: flex; gap: var(--iam-space-2); padding: var(--iam-space-3) var(--iam-space-4); background: var(--iam-surface-2); border-radius: var(--iam-radius-m); box-shadow: var(--iam-shadow-2); font-size: var(--iam-font-size); }
		:host([multi]) { padding-top: calc(var(--iam-space-3) + 0.5rem); }
		:host([multi]) .id { top: var(--iam-space-2); line-height: 1.2; }
		.main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--iam-space-1); }
		.link { flex: 1; min-width: 0; display: flex; gap: var(--iam-space-3); align-items: flex-start; color: inherit; text-decoration: none; }
		.link:hover .title { text-decoration: underline; }
		/* top right: the id; with several sources one pill "repo · id", shown on hover or focus (always on touch) */
		.id { position: absolute; top: var(--iam-space-2); right: var(--iam-space-4); display: flex; align-items: center; gap: var(--iam-space-1); font-size: var(--iam-font-size-small); line-height: 1.4; color: var(--iam-on-surface-muted); pointer-events: none; }
		.src { padding: 0 var(--iam-space-2); border-radius: var(--iam-radius-full); background: color-mix(in srgb, var(--iam-surface-2) 88%, var(--iam-primary)); opacity: 0; transition: opacity 0.12s; }
		:host(:hover) .src, :host(:focus-within) .src { opacity: 1; }
		@media (hover: none) { .src { opacity: 1; } }
		@media (prefers-reduced-motion: reduce) { .src { transition: none; } }
		.info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--iam-space-1); }
		.title { font-size: 1.375rem; font-weight: 400; line-height: 1.2; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; padding-inline-end: 2.5rem; }
		.summary { font-size: 1rem; line-height: 1.2; color: var(--iam-on-surface-muted); display: -webkit-box; -webkit-line-clamp: 6; -webkit-box-orient: vertical; overflow: hidden; }
		.image { width: 5.5rem; height: 5.5rem; object-fit: cover; border-radius: var(--iam-radius-s); }
		.action { align-self: flex-end; opacity: 0; color: var(--iam-on-surface-muted); transition: opacity 0.12s; }
		:host(:hover) .action, :host(:focus-within) .action { opacity: 1; }
		/* no hover on touch screens: keep the action reachable */
		@media (hover: none) { .action { opacity: 1; } }
		::slotted([slot='footer']) { font-size: var(--iam-font-size-small); color: var(--iam-on-surface-muted); }
	`;

	readonly doc = state<DocMeta | undefined>(undefined);
	readonly href = state('');
	/** Several sources: the id shows as a pill `label · id` (the repo name); empty: just the id. */
	readonly srcLabel = state('');

	protected override template() {
		return () => {
			const doc = this.doc.get();
			const srcLabel = this.srcLabel.get();
			if (!doc) return;
			this.toggleAttribute('multi', !!srcLabel);
			return t`
				<div class="main">
					<a class="link" href=${this.href.get()}>
						<span class="info">
							<strong class="title">${doc.title}</strong>
							<span class="summary">${doc.summary}</span>
						</span>
						${doc.imageData ? t`<img class="image" src=${doc.imageData} alt="" loading="lazy" decoding="async" @error=${(e: Event) => ((e.target as HTMLImageElement).hidden = true)} />` : null}
					</a>
					<slot name="footer"></slot>
				</div>
				<span class="id" aria-hidden="true">${srcLabel ? t`<span class="src">${srcLabel} · ${String(doc.id)}</span>` : t`<span>${String(doc.id)}</span>`}</span>
				<span class="action"><slot name="action"></slot></span>`;
		};
	}
}
