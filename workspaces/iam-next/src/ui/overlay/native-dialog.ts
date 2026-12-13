// `<iam-dialog>`: one native <dialog> (no Web Awesome) as a component. The browser provides the focus trap, Escape and
// the backdrop; styles are in `base.css` (the classes are on the inner <dialog>). Light DOM.
//
// The functions below are the call shape the pages use (same as `dialogs.ts`): each creates an element, adds it to the
// body and returns what the page needs. The element removes itself when the dialog closes.
//
//   const ok = await confirm('Delete it?', { variant: 'danger' });
//   const sheet = panel(node, 'Tags', 'end');   await sheet.closed;
import { t, tag, UIElement } from '@std-ui/core';
import { query } from '@std-ui/ext';
import '../buttons/iam-icon-button.ts';
import { registerOverlayHost } from './overlay-host.ts';
import { lockPageScroll, unlockPageScroll } from './scroll-lock.ts';

export interface ConfirmOptions {
	title?: string;
	ok?: string;
	cancel?: string;
	/** `danger` styles the OK button as destructive. */
	variant?: 'primary' | 'danger';
}

export interface Sheet {
	/** Resolves after the sheet has closed. */
	closed: Promise<void>;
	close(): void;
}

type Kind = 'message' | 'panel' | 'modal' | 'busy';
type Placement = 'bottom' | 'start' | 'end';
interface DialogButton {
	text: string;
	cls: string;
	value: boolean;
}

@tag('iam-dialog')
export class DialogElement extends UIElement {
	/** Set these before the element is connected. */
	kind: Kind = 'message';
	/** The heading (`message`, `modal`) or the accessible name (`panel`, `busy`). */
	heading = '';
	message = '';
	buttons: DialogButton[] = [];
	placement: Placement = 'bottom';
	/** Moved into the body of a `panel` or `modal`. */
	content: Node | string = '';

	/** For `message`: `true` when the user pressed a button whose value is `true`; Escape and `close()` count as "no". */
	accepted = false;
	// `#resolve` is declared before `closed`: field initialisers run in order
	#resolve: () => void = () => {};
	/** Resolves after the dialog has closed. */
	readonly closed = new Promise<void>((resolve) => (this.#resolve = resolve));
	#headingId = `dlg-${crypto.randomUUID()}`;
	#opened = false;
	#locked = false;
	#unhost?: () => void;

	@query<HTMLDialogElement>('dialog') dialogEl!: HTMLDialogElement | null;
	@query<HTMLElement>('[data-body]') bodyEl!: HTMLElement | null;

	protected override template() {
		const { kind, heading, message, buttons } = this;
		const buttonList = buttons.map(
			(b) => t`<button type="button" class=${b.cls} @click=${() => this.dialogEl?.close(String(b.value))}>${b.text}</button>`,
		);
		const closeEvent = (): void => this.#onClose();
		const backdrop = (e: Event): void => {
			// a click on the backdrop targets the dialog element itself (it has no padding)
			if (e.target === this.dialogEl) this.dialogEl?.close();
		};

		switch (kind) {
			case 'panel':
				return () => t`<dialog class=${`iam-dialog iam-ui iam-panel ${this.placement}`} aria-label=${heading} @close=${closeEvent} @click=${backdrop}><div data-body></div></dialog>`;
			case 'modal':
				return () => t`<dialog class="iam-dialog iam-ui iam-modal" aria-labelledby=${this.#headingId} @close=${closeEvent} @click=${backdrop}>
					<header><h2 id=${this.#headingId}>${heading}</h2><iam-icon-button icon="close" label="Close"><button type="button" @click=${() => this.dialogEl?.close()}></button></iam-icon-button></header>
					<div data-body></div>
				</dialog>`;
			case 'busy':
				return () => t`<dialog class="iam-dialog iam-ui iam-busy" aria-label=${heading || 'Working'} @close=${closeEvent} @cancel=${(e: Event) => e.preventDefault()}>
					<span class="spinner" role="status" aria-hidden="true"></span> ${heading}
				</dialog>`;
			default:
				return () => t`<dialog class="iam-dialog iam-ui" aria-labelledby=${heading ? this.#headingId : ''} @close=${closeEvent}>
					${heading ? t`<h2 id=${this.#headingId}>${heading}</h2>` : ''}
					<p>${message}</p>
					<footer>${buttonList}</footer>
				</dialog>`;
		}
	}

	/** After the first render: move the content in and open as a modal. */
	protected override updated(): void {
		const dialog = this.dialogEl;
		if (this.#opened || !dialog) return;
		this.#opened = true;
		this.bodyEl?.append(this.content);
		this.#locked = true;
		lockPageScroll();
		dialog.showModal();
		// messages (snackbars) go inside while this is open: the page behind a modal is inert. A panel's box is its inner div
		if (this.kind !== 'busy') this.#unhost = registerOverlayHost((this.kind === 'panel' ? this.bodyEl : dialog) ?? dialog);
	}

	/** Gives back what an open dialog holds: the page's scrolling and the overlay host (before the element goes away). */
	#release(): void {
		this.#unhost?.();
		this.#unhost = undefined;
		if (this.#locked) {
			this.#locked = false;
			unlockPageScroll();
		}
	}

	#onClose(): void {
		this.#release();
		this.accepted = this.dialogEl?.returnValue === 'true';
		this.remove();
		this.#resolve();
	}

	/** Removed from the page without closing (a route change): give the page its scrolling back. */
	protected override disconnect(): void {
		this.#release();
	}

	/** Closes the dialog; its `closed` promise resolves. */
	close(): void {
		if (this.dialogEl?.open) this.dialogEl.close();
		else this.#onClose();
	}
}

function show(init: Partial<DialogElement>): DialogElement {
	const el = document.createElement('iam-dialog') as DialogElement;
	Object.assign(el, init);
	document.body.append(el);
	return el;
}

async function ask(message: string, heading: string, buttons: DialogButton[]): Promise<boolean> {
	const el = show({ kind: 'message', message, heading, buttons });
	await el.closed;
	return el.accepted;
}

/** Resolves `true` on OK, `false` on Cancel or Escape. */
export function confirm(message: string, { title = '', ok = 'OK', cancel = 'Cancel', variant = 'primary' }: ConfirmOptions = {}): Promise<boolean> {
	return ask(message, title, [
		{ text: cancel, cls: 'text', value: false },
		{ text: ok, cls: variant, value: true },
	]);
}

/** A message with a single OK button. */
export async function alert(message: string, title = ''): Promise<void> {
	await ask(message, title, [{ text: 'OK', cls: 'primary', value: true }]);
}

/** A panel on a native <dialog>: `placement` `bottom` is the bottom sheet, `start` the side drawer on the left, `end` on the right. */
export function panel(content: Node | string, label = '', placement: Placement = 'bottom'): Sheet {
	const el = show({ kind: 'panel', heading: label, placement, content });
	return { closed: el.closed, close: () => el.close() };
}

/** A centred modal with a title and a close button; `content` is moved into it. */
export function modal(content: Node | string, title: string): Sheet {
	const el = show({ kind: 'modal', heading: title, content });
	return { closed: el.closed, close: () => el.close() };
}

/** MatBottomSheet: a panel sliding up from the bottom. */
export const bottomSheet = (content: Node | string, label = ''): Sheet => panel(content, label, 'bottom');

/** Replaces `dialog-spinner`: a blocking spinner with a message (no Escape, no backdrop click). Call the result to dismiss. */
export function busy(message = ''): () => void {
	const el = show({ kind: 'busy', heading: message });
	return () => el.close();
}
