// "+" floating button that starts a new doc. With one source a click goes straight to a new doc; with several
// sources a click opens a small menu above the button to pick the data source.
//
//   <iam-new-doc-button .sources=${['user/repo', 'user/other']}></iam-new-doc-button>
import { css, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { event, ListenOn } from '@std-ui/ext';
import { docHref } from '../../lib/doc-link.ts';
import { svgIcon } from '../icons.ts';

@tag('iam-new-doc-button')
export class NewDocButton extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		.fab {
			position: fixed; right: 1.25rem; bottom: 1.25rem; z-index: 10;
			display: inline-flex; align-items: center; justify-content: center;
			width: 3.5rem; height: 3.5rem; border-radius: 50%; text-decoration: none;
			color: var(--iam-on-accent); background: var(--iam-accent); box-shadow: var(--iam-shadow-24);
		}
		.fab:hover { background: color-mix(in srgb, var(--iam-accent) 90%, var(--iam-on-accent)); }
		.fab:focus-visible { outline: 2px solid var(--iam-focus); outline-offset: 2px; }
		.fab svg { width: 1.75rem; height: 1.75rem; transition: transform 0.2s ease; }
		/* menu open: the + turns into an x, and back when it closes */
		.fab[aria-expanded='true'] svg { transform: rotate(45deg); }
		@media (prefers-reduced-motion: reduce) { .fab svg { transition: none; } }
		.scrim { position: fixed; inset: 0; z-index: 10; }
		.menu {
			position: fixed; right: 1.25rem; bottom: 5.5rem; z-index: 11; display: flex; flex-direction: column;
			min-width: 10rem; padding: var(--iam-space-1); background: var(--iam-surface-2);
			border-radius: var(--iam-radius-m); box-shadow: var(--iam-shadow-24);
		}
		.menu a { display: flex; justify-content: space-between; gap: var(--iam-space-4); padding: var(--iam-space-2) var(--iam-space-3); border-radius: var(--iam-radius-s); color: inherit; text-decoration: none; }
		.menu a:hover, .menu a:focus-visible { background: color-mix(in srgb, var(--iam-primary) 14%, transparent); }
		.menu small { color: var(--iam-on-surface-muted); }
	`;

	/** Sources as `user/repo`, the default first; set with a `.sources=` binding. */
	readonly sources = state<readonly string[]>([]);
	readonly #open = state(false);

	/** Escape closes the menu. */
	@event(ListenOn.document, 'keydown')
	onKey(e: KeyboardEvent): void {
		if (e.key === 'Escape') this.#open.set(false);
	}
	protected override disconnect(): void {
		// the page may be kept alive: do not come back with the menu open
		this.#open.set(false);
	}

	#menu(sources: readonly string[]) {
		if (!this.#open.get()) return null;
		const close = () => this.#open.set(false);
		return t`
			<div class="scrim" @click=${close}></div>
			<nav class="menu" aria-label="Data source of the new doc" @click=${close}>
				${sources.map((src, i) => t`<a href=${docHref('edit', 'new', 'md', i === 0 ? undefined : src)}>${src.split('/')[1] ?? src}${i === 0 ? t`<small>default</small>` : null}</a>`)}
			</nav>`;
	}

	protected override template() {
		return () => {
			const sources = this.sources.get();
			const icon = unsafeHtml(svgIcon('plus'));
			if (sources.length < 2) {
				return t`<a class="fab" href=${docHref('edit', 'new', 'md')} aria-label="New doc" title="New doc">${icon}</a>`;
			}
			const label = 'New doc (choose the data source)';
			return t`${this.#menu(sources)}<a class="fab" href=${docHref('edit', 'new', 'md')} role="button" aria-haspopup="menu" aria-expanded=${String(this.#open.get())} aria-label=${label} title=${label}
				@click=${(e: Event) => { e.preventDefault(); this.#open.update((open) => !open); }}>${icon}</a>`;
		};
	}
}
