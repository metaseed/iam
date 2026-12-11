// Replaces `i-toc` (same behavior as the old `toc.component`): the headings of the rendered doc.
// - Wide screens (> 800 px): a panel fixed at the top right, shown by default, with the h1 as its title, a rail on the
//   left and a dot on the heading being read. The TOC button (it appears while the reader scrolls up) hides and shows it.
// - Narrow screens: a short "Contents" list embedded after the title (collapsed to `PRIMARY_MAX` entries when long), and
//   the same panel as a popup from the TOC button.
// The heading being read is found by measuring the heading elements (looked up by id in `root`) on scroll.
import { css, effect, state, t, tag, UIElement } from '@std-ui/core';
import { event, ListenOn, query } from '@std-ui/ext';
import { maxScrollTopOf, scrollToElement, scrollToTop, scrollTopOf, type ScrollContainer } from '../../../../lib/scroll.ts';
import type { TocItem } from '../../../../markdown/render.ts';

/** Entries shown while the embedded list is collapsed (as the old primaryMax). */
export const PRIMARY_MAX = 4;

/** Wide enough for the side panel (the old breakpoint). */
const WIDE = '(min-width: 801px)';

/** The element that scrolls `el`: the nearest ancestor with its own vertical scrollbar (the editor's preview pane), else the window. */
export function scrollParent(el: Element): ScrollContainer {
	for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
		const o = getComputedStyle(p).overflowY;
		if (o === 'auto' || o === 'scroll') return p;
	}
	return window;
}

/** The heading being read: the last one at or above the top of the viewport, else the first. */
export function activeHeading(tops: ReadonlyMap<string, number>, ids: readonly string[], offset = 80): string | undefined {
	let active: string | undefined;
	for (const id of ids) {
		const top = tops.get(id);
		if (top !== undefined && top <= offset) active = id;
	}
	return active ?? ids[0];
}

@tag('iam-toc')
export class Toc extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { display: block; font-size: var(--iam-font-size-small); }
		/* embedded list (narrow screens) */
		nav.embedded { border-inline-start: 2px solid var(--iam-divider); padding-inline-start: var(--iam-space-3); }
		nav.embedded a { display: block; padding: 2px 0; color: var(--iam-on-surface-muted); text-decoration: none; }
		nav.embedded a[aria-current='location'] { color: var(--iam-primary); font-weight: 500; }
		nav.embedded a:hover { text-decoration: underline; }
		.heading { display: flex; align-items: center; gap: var(--iam-space-2); margin: 0 0 var(--iam-space-1); font-weight: 500; background: none; border: 0; padding: 0; color: inherit; font: inherit; }
		button.heading { cursor: pointer; }

		/* floating buttons */
		.float { position: fixed; right: 2.5rem; bottom: 30px; z-index: 100; display: flex; flex-direction: column; }
		.float button { color: #ffffffcc; background: #c1c1c1aa; border: 0; cursor: pointer; padding: var(--iam-space-2); }
		.float button + button { border-top: 1px solid; height: 2.6rem; }

		/* the panel: below the top bar, and it moves with it while the bar hides */
		.panel {
			position: fixed; z-index: 20; right: 1.5rem; /* clear of the page scrollbar */
			top: calc(var(--iam-bar-height, 3.5rem) + 1.25rem);
			transform: translateY(var(--iam-bar-offset, 0px)); transition: var(--iam-bar-transition, none);
			width: 22%; min-width: 180px; max-width: min(90vw, 20rem);
			max-height: calc(100dvh - var(--iam-bar-height, 3.5rem) - 2rem); overflow-x: hidden; overflow-y: auto; scrollbar-width: none;
			background: var(--iam-surface-2); color: var(--iam-on-surface); border-radius: var(--iam-radius-m); box-shadow: var(--iam-shadow-2);
			padding: var(--iam-space-3) var(--iam-space-2) var(--iam-space-3) var(--iam-space-3);
		}
		.panel::-webkit-scrollbar { display: none; }
		.panel ul { list-style: none; margin: 0; padding: 0; }
		.panel li { position: relative; box-sizing: border-box; margin: 0; padding: 3px 0 3px 12px; font-size: 14px; line-height: 24px; letter-spacing: 0.3px; }
		/* the rail, and a dot on the heading being read */
		.panel li::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; border-left: 1px solid var(--iam-divider); }
		.panel li:first-child::before { top: 13px; }
		.panel li:last-child::before { bottom: calc(100% - 14px); }
		.panel li a { display: block; font-size: 12px; color: var(--iam-on-surface-muted); text-decoration: none; overflow-wrap: anywhere; }
		.panel li a:hover { color: var(--iam-primary); }
		.panel li:not(.active) a:hover::before,
		.panel li.active a::before { content: ''; position: absolute; left: -3px; top: 12px; width: 6px; height: 6px; border-radius: 50%; background: var(--iam-divider); }
		.panel li.active a { color: var(--iam-primary); font-weight: 500; }
		.panel li.active a::before { background: var(--iam-primary); }
		/* the title (h1) is bigger and underlined by a short rule */
		.panel li.h1 a { font-size: 115%; }
		.panel li.h1::after { content: ''; display: block; height: 1px; width: 40%; margin: 7px 0 4px; background: var(--iam-divider); }
		@media print { .float, .panel { display: none; } }
	`;

	/** All the headings, h1 included (the embedded list leaves the h1 out); set with a `.items=` binding. */
	readonly items = state<TocItem[]>([]);
	/** The app's sticky top bar (outside this element). */
	@query<HTMLElement>('.top-bar', false, { root: () => document }) topBar!: HTMLElement | null;
	/** Where the headings live; default the document. */
	root: ParentNode = document;
	readonly #active = state<string | undefined>(undefined);
	readonly #scrollingUp = state(false);
	readonly #wide = state(false);
	/** The side panel: open by default on wide screens, closed on narrow ones until the TOC button is used. */
	readonly #show = state(false);
	/** The embedded list shows only the first `PRIMARY_MAX` entries until expanded. */
	readonly #expanded = state(false);

	/** Jumps to a heading, leaving room for the sticky top bar (the old `navigate` used a fixed 80 px). */
	#go(e: Event, id: string): void {
		e.preventDefault();
		const el = this.root.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
		const container = this.#container;
		// the window scrolls under the sticky top bar; a pane scrolls inside the page, below it
		const bar = container === window ? (this.topBar?.getBoundingClientRect().height ?? 0) : 0;
		scrollToElement(el, container, bar + 8);
		if (!this.#wide.peek()) this.#show.set(false);
	}

	#list(items: readonly TocItem[], active: string | undefined) {
		return items.map(
			(i) => t`<a href=${`#${i.id}`} @click=${(e: Event) => this.#go(e, i.id)} style=${`padding-inline-start: ${Math.max(0, i.level - 2) * 0.75}rem`} aria-current=${i.id === active ? 'location' : 'false'}>${i.text}</a>`,
		);
	}
	#stop?: () => void;
	/** What scrolls the doc: the window, or the preview pane when the doc is shown in the editor. */
	#container: ScrollContainer = window;

	protected override connect(): void {
		const container = (this.#container = scrollParent(this));
		const tops = new Map<string, number>();
		/** Top of the scrolling area on screen: headings are measured from it, so a pane works like the window. */
		const base = (): number => (container instanceof HTMLElement ? container.getBoundingClientRect().top : 0);
		const update = (): void => {
			const ids = this.items.peek().map((i) => i.id);
			// the last sections can never reach the top of the viewport: at the page end the last heading wins
			const y = scrollTopOf(container);
			const atEnd = y > 0 && y >= maxScrollTopOf(container) - 2;
			this.#active.set(atEnd ? ids.at(-1) : activeHeading(tops, ids));
		};
		let lastY = scrollTopOf(container);
		const measure = (): void => {
			// the floating buttons show while the reader scrolls up and hide when they scroll down (as the old `isScrollUp`)
			const y = scrollTopOf(container);
			if (y !== lastY) this.#scrollingUp.set(y < lastY && y > 0);
			lastY = y;
			const top = base();
			for (const item of this.items.peek()) {
				const el = this.root.querySelector(`#${CSS.escape(item.id)}`);
				if (el) tops.set(item.id, el.getBoundingClientRect().top - top);
			}
			update();
		};
		container.addEventListener('scroll', measure, { passive: true });
		window.addEventListener('resize', measure);
		// the owner sets the items after this element connects, and the headings are in the document by then
		const stopEffect = effect(() => {
			this.items.get();
			queueMicrotask(measure);
		});
		// wide screens show the panel by default; crossing the breakpoint resets it (as the old breakpoint observer)
		const media = globalThis.matchMedia?.(WIDE);
		const onMedia = (): void => {
			this.#wide.set(!!media?.matches);
			this.#show.set(!!media?.matches);
		};
		onMedia();
		media?.addEventListener('change', onMedia);
		this.#stop = () => {
			stopEffect();
			media?.removeEventListener('change', onMedia);
			container.removeEventListener('scroll', measure);
			window.removeEventListener('resize', measure);
		};
	}

	protected override disconnect(): void {
		this.#stop?.();
	}

	/** A click anywhere outside the panel closes it (the TOC button is part of this element, so it still toggles). */
	@event(ListenOn.document, 'click')
	onPressOutside(e: Event): void {
		if (!e.composedPath().includes(this)) this.#show.set(false);
	}

	/** Keeps the heading being read visible inside the panel (the old toc scrolled its list the same way). */
	protected override updated(): void {
		const panel = this.shadowRoot?.querySelector<HTMLElement>('.panel');
		const li = panel?.querySelector<HTMLElement>('li.active');
		if (!panel || !li) return;
		const p = panel.getBoundingClientRect();
		const r = li.getBoundingClientRect();
		if (r.top < p.top || r.bottom > p.bottom) panel.scrollTop += r.top - (p.top + panel.clientHeight / 2);
	}

	#panel(items: readonly TocItem[], active: string | undefined) {
		return t`<nav class="panel" aria-label="Contents"><ul>${items.map(
			(i) => t`<li class=${`h${i.level}${i.id === active ? ' active' : ''}`} style=${i.level > 2 ? `padding-inline-start: ${12 + (i.level - 2) * 12}px` : ''}><a href=${`#${i.id}`} title=${i.text} aria-current=${i.id === active ? 'location' : 'false'} @click=${(e: Event) => this.#go(e, i.id)}>${i.text}</a></li>`,
		)}</ul></nav>`;
	}

	protected override template() {
		return () => {
			const all = this.items.get();
			const items = all.filter((i) => i.level > 1); // the h1 is the doc's title, not an entry of the embedded list
			if (!items.length) return;
			const active = this.#active.get();
			const wide = this.#wide.get();
			const expandable = items.length > PRIMARY_MAX;
			const expanded = this.#expanded.get();
			const shown = expandable && !expanded ? items.slice(0, PRIMARY_MAX) : items;
			const up = this.#scrollingUp.get();
			const show = this.#show.get();
			return t`
				${wide
					? null
					: t`<section aria-label="Table of contents">
						${expandable
							? t`<button class="heading" type="button" aria-expanded=${String(expanded)} title="Expand/collapse contents" @click=${() => this.#expanded.set(!expanded)}>Contents ${expanded ? '▾' : '▸'}</button>`
							: t`<div class="heading">Contents</div>`}
						<nav class="embedded">${this.#list(shown, active)}</nav>
					</section>`}
				${up || (show && !wide)
					? t`<div class="float">
						<button type="button" title="To top" aria-label="Back to top" @click=${() => scrollToTop(this.#container)}>▲</button>
						<button type="button" aria-expanded=${String(show)} @click=${() => this.#show.set(!show)}>TOC</button>
					</div>`
					: null}
				${show ? this.#panel(all, active) : null}`;
		};
	}
}
