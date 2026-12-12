// "+" floating button that starts a new doc. A click uses the default source (the first of `sources`); with several
// sources, a long press (or right click) opens a small menu above the button to pick another one.
//
//   <iam-new-doc-button .sources=${['user/repo', 'user/other']}></iam-new-doc-button>
import { css, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import { event, ListenOn } from '@std-ui/ext';
import { docHref } from '../../lib/doc-link.ts';
import { svgIcon } from '../icons.ts';

const LONG_PRESS_MS = 500;
const KEY = 'iam:new-doc-source';
const load = () => { try { return localStorage.getItem(KEY) ?? undefined; } catch { return undefined; } };
const save = (src: string) => { try { localStorage.setItem(KEY, src); } catch { /* ignore */ } };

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
		.current {
			position: fixed; right: 3rem; transform: translateX(50%); bottom: 4.8rem; z-index: 10; max-width: 12rem; overflow: hidden; text-overflow: ellipsis;
			white-space: nowrap; padding: var(--iam-space-1) var(--iam-space-3); border: 0; border-radius: var(--iam-radius-m);
			font: inherit; font-size: 0.8rem; color: var(--iam-on-accent); background: var(--iam-accent); box-shadow: var(--iam-shadow-24); cursor: pointer;
		}
		.scrim { position: fixed; inset: 0; z-index: 10; }
		.menu {
			position: fixed; right: 1.25rem; bottom: 8.25rem; z-index: 11; display: flex; flex-direction: column;
			min-width: 10rem; padding: var(--iam-space-1); background: var(--iam-surface-2);
			border-radius: var(--iam-radius-m); box-shadow: var(--iam-shadow-24);
		}
		.menu a { display: flex; justify-content: space-between; gap: var(--iam-space-1); padding: var(--iam-space-2) var(--iam-space-3); border-radius: var(--iam-radius-s); color: inherit; text-decoration: none; }
		.menu a:hover, .menu a:focus-visible { background: color-mix(in srgb, var(--iam-primary) 14%, transparent); }
		.menu .mark { flex: none; width: .8rem; }
		.menu .name { flex: 1; }
		.menu small { margin-left: var(--iam-space-3); color: var(--iam-on-surface-muted); }
	`;

	/** Sources as `user/repo`, the default first; set with a `.sources=` binding. */
	readonly sources = state<readonly string[]>([]);
	readonly #open = state(false);
	readonly #chosen = state<string | undefined>(load());
	#current(sources: readonly string[]): string | undefined {
		const c = this.#chosen.get();
		return c && sources.includes(c) ? c : sources[0];
	}

	#pressTimer?: ReturnType<typeof setTimeout>;
	#longPressed = false;

	/** Escape closes the menu. */
	@event(ListenOn.document, 'keydown')
	onKey(e: KeyboardEvent): void {
		if (e.key === 'Escape') this.#open.set(false);
	}
	protected override disconnect(): void {
		clearTimeout(this.#pressTimer);
		// the page may be kept alive: do not come back with the menu open
		this.#open.set(false);
	}

	#href(sources: readonly string[], src: string | undefined): string {
		return docHref('edit', 'new', 'md', src === undefined || src === sources[0] ? undefined : src);
	}

	#menu(sources: readonly string[]) {
		if (!this.#open.get()) return null;
		const close = () => this.#open.set(false);
		const cur = this.#current(sources);
		return t`
			<div class="scrim" @click=${close}></div>
			<nav class="menu" aria-label="Data source of the new doc" @click=${close}>
				${sources.map((src, i) => t`<a href=${this.#href(sources, src)} aria-current=${src === cur ? 'true' : 'false'}
					@click=${() => { this.#chosen.set(src); save(src); }}><span class="mark">${src === cur ? '\u2713' : ''}</span><span class="name">${src.split('/')[1] ?? src}</span>${i === 0 ? t`<small>default</small>` : null}</a>`)}
			</nav>`;
	}

	protected override template() {
		return () => {
			const sources = this.sources.get();
			const many = sources.length > 1;
			const cur = this.#current(sources);
			const label = many ? 'New doc (hold to choose the data source)' : 'New doc';
			const cancel = () => clearTimeout(this.#pressTimer);
			const pick = () => { this.#longPressed = true; this.#open.set(true); };
			const name = cur ? (cur.split('/')[1] ?? cur) : '';
			return t`${this.#menu(sources)}${many && cur ? t`<button class="current" title="Choose the data source" @click=${() => this.#open.set(!this.#open.get())}>${name}</button>` : null}<a class="fab" href=${this.#href(sources, cur)} aria-label=${label} title=${label}
				@pointerdown=${() => { if (!many) return; this.#longPressed = false; this.#pressTimer = setTimeout(pick, LONG_PRESS_MS); }}
				@pointerup=${cancel} @pointercancel=${cancel} @pointerleave=${cancel}
				@contextmenu=${(e: Event) => { if (!many) return; e.preventDefault(); pick(); }}
				@click=${(e: Event) => { if (this.#longPressed) { e.preventDefault(); e.stopPropagation(); this.#longPressed = false; } }}>${unsafeHtml(svgIcon('plus'))}</a>`;
		};
	}
}
