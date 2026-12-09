// "+" floating button that starts a new doc. A click uses the default source (the first of `sources`); with several
// sources, a long press (or right click) opens a small menu above the button to pick another one.
//
//   <iam-new-doc-button .sources=${['user/repo', 'user/other']}></iam-new-doc-button>
import { css, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { docHref } from '../lib/doc-link.ts';
import { svgIcon } from './icons.ts';

const LONG_PRESS_MS = 500;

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
		.fab svg { width: 1.75rem; height: 1.75rem; }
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

	#pressTimer?: ReturnType<typeof setTimeout>;
	#longPressed = false;
	#offKey?: () => void;

	protected override connect(): void {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === 'Escape') this.#open.set(false);
		};
		document.addEventListener('keydown', onKey);
		this.#offKey = () => document.removeEventListener('keydown', onKey);
	}

	protected override disconnect(): void {
		this.#offKey?.();
		clearTimeout(this.#pressTimer);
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
			const many = sources.length > 1;
			const label = many ? 'New doc (hold to choose the data source)' : 'New doc';
			const cancel = () => clearTimeout(this.#pressTimer);
			const pick = () => { this.#longPressed = true; this.#open.set(true); };
			return t`${this.#menu(sources)}<a class="fab" href=${docHref('edit', 'new', 'md')} aria-label=${label} title=${label}
				@pointerdown=${() => { if (!many) return; this.#longPressed = false; this.#pressTimer = setTimeout(pick, LONG_PRESS_MS); }}
				@pointerup=${cancel} @pointercancel=${cancel} @pointerleave=${cancel}
				@contextmenu=${(e: Event) => { if (!many) return; e.preventDefault(); pick(); }}
				@click=${(e: Event) => { if (this.#longPressed) { e.preventDefault(); e.stopPropagation(); this.#longPressed = false; } }}>${unsafeHtml(svgIcon('plus'))}</a>`;
		};
	}
}
