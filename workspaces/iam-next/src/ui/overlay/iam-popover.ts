// `<iam-popover>`: a small panel that opens under a header button (full width on handsets).
//
//   <iam-popover .isOpen=${bind(openSignal)} ignore=".save-split">
//     <form>...<iam-input></iam-input></form>
//   </iam-popover>
//
// `isOpen` is a signal, so `bind()` makes it two-way with no wrapper (event `is-open-change`): the page opens it by
// setting its signal, and the panel sets it back to false on Escape and on a press outside it.
//
// `ignore` is a css selector for elements that do not count as "outside" (usually the button that opens the panel).
// A press on them does not close the popover, and it is not swallowed either: the element still gets its own click, so
// it can decide what happens (for example the chevron toggles the panel, and Save saves and closes it). Without
// `ignore`, a press on the opener would close the panel first and its click would then open it again.
// When it opens, the element marked `autofocus` gets the focus, else the first input inside. Place it with `--popover-top` and `--popover-right`
// (default: the top right corner) and `--popover-width`. Light DOM, styled here; the colours come from the `ui/tokens.css` variables.
import { attribute, css, state, tag, UIElement } from '@std-ui/core';
import { event, ListenOn, query } from '@std-ui/ext';
import { isHandset } from '../media.ts';

@tag('iam-popover')
export class IamPopover extends UIElement {
	static override styles = css`
		:host {
			position: fixed;
			z-index: 10;
			top: var(--popover-top, 0);
			right: var(--popover-right, 0);
			width: min(var(--popover-width, 22rem), calc(100vw - 1rem));
			box-sizing: border-box;
			padding: var(--iam-space-2);
			transform: translateY(var(--iam-bar-offset, 0px));
			transition: var(--iam-bar-transition, none);
			background: var(--iam-surface);
			border: 1px solid var(--iam-divider);
			border-radius: 0.5rem;
			box-shadow: 0 4px 16px rgb(0 0 0 / 0.2);
		}
		:host([handset]) { left: 0.5rem; right: 0.5rem; width: auto; }
	`;

	@attribute({ name: 'open', reflect: true }) readonly isOpen = state(false);
	/** A css selector for elements that do not count as "outside" (the button that opens the panel). */
	@attribute() readonly ignore = state('');

	/** Escape inside the panel closes it. */
	@event(ListenOn.host, 'keydown')
	onKey(e: KeyboardEvent): void {
		if (e.key === 'Escape' && this.isOpen.peek()) this.#close();
	}

	/** A press outside the panel (and outside `ignore`) closes it. On the document, in the capture phase. */
	@event(ListenOn.document, 'pointerdown', { capture: true })
	onPress(e: Event): void {
		if (!this.isOpen.peek()) return;
		const target = e.target as Element | null;
		const ignore = this.ignore.peek();
		if (!target || this.contains(target) || (ignore && target.closest(ignore))) return;
		this.#close();
	}

	@query<HTMLElement>('[autofocus]') autofocusEl!: HTMLElement | null;
	@query<HTMLElement>('input, textarea, select, iam-input') firstField!: HTMLElement | null;
	#wasOpen = false;

	/** Runs after the render has made the panel visible: when it went from closed to open, focus the first input. */
	protected override updated(): void {
		const open = this.isOpen.peek();
		if (open && !this.#wasOpen) (this.autofocusEl ?? this.firstField)?.focus();
		this.#wasOpen = open;
	}

	#close(): void {
		this.isOpen.set(false);
		this.dispatchEvent(new Event('is-open-change')); // the event `bind()` listens for on `.isOpen`
	}

	protected override template() {
		return () => {
			this.hidden = !this.isOpen.get();
			this.toggleAttribute('handset', isHandset.get());
		};
	}
}
