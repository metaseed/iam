// Replaces `float-button` (ngc-float-button): a floating action button that expands slotted action buttons (speed dial).
// The slotted buttons are the page's own (plain `<button>`, styled by `ui/base.css` inside `.iam-ui`):
//
//   <iam-float-button>
//     <button type="button">Edit</button>
//     <button type="button">Share</button>
//   </iam-float-button>
import { attribute, css, state, t, tag, UIElement } from '@std-ui/core';

@tag('iam-float-button')
export class FloatButton extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host {
			position: fixed;
			right: var(--iam-float-right, 1.25rem);
			bottom: var(--iam-float-bottom, 5.5rem); /* above the bottom navigation */
			display: flex;
			flex-direction: column;
			align-items: flex-end;
			gap: var(--iam-space-3);
			z-index: 10;
		}
		.items { display: none; flex-direction: column; align-items: flex-end; gap: var(--iam-space-3); }
		:host([open]) .items { display: flex; }
		.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
		.fab {
			width: 3.5rem; height: 3.5rem; border: 0; border-radius: 50%; padding: 0;
			font: inherit; font-size: 1.75rem; line-height: 1; cursor: pointer;
			color: var(--iam-on-accent); background: var(--iam-accent); box-shadow: var(--iam-shadow-24);
		}
		.fab:hover { background: color-mix(in srgb, var(--iam-accent) 90%, var(--iam-on-accent)); }
		.fab:focus-visible { outline: 2px solid var(--iam-focus); outline-offset: 2px; }
	`;

	/** Reflected as the `open` attribute. */
	@attribute({ type: Boolean, reflect: true }) readonly open = state(false);

	protected override connect(): void {
		const onKey = (e: KeyboardEvent): void => {
			if (e.key !== 'Escape' || !this.open.peek()) return;
			this.open.set(false);
			// Closing hides the focused action (display: none); put focus back on the toggle.
			this.shadowRoot?.querySelector<HTMLElement>('.fab')?.focus();
		};
		// Clicking an action closes the speed dial.
		const onItem = (e: Event): void => {
			if (e.target !== this) this.open.set(false);
		};
		document.addEventListener('keydown', onKey);
		this.addEventListener('click', onItem);
		this.#off = () => {
			document.removeEventListener('keydown', onKey);
			this.removeEventListener('click', onItem);
		};
	}

	#off?: () => void;
	protected override disconnect(): void {
		this.#off?.();
	}

	protected override template() {
		return () => {
			const open = this.open.get();
			return t`
				<div class="items"><slot></slot></div>
				<button
					type="button"
					class="fab"
					aria-expanded=${String(open)}
					@click=${(e: Event) => {
						e.stopPropagation();
						this.open.set(!this.open.peek());
					}}
				><span class="sr">${open ? 'Close actions' : 'Open actions'}</span><span aria-hidden="true">${open ? '×' : '+'}</span></button>`;
		};
	}
}
