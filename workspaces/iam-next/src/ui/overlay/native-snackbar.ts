// `<iam-snackbar>`: one message of a native snackbar, built on the `popover` attribute (no Web Awesome). The messages
// live in one stack element in the top layer, created on first use. Styles are in `base.css`.
// `snackbar(message, options)` is the call shape used by the pages: it creates the element and puts it in the stack.
//
//   snackbar('Saved', { variant: 'success' });
//
// `countdown` is the "undo before it happens" pattern for dangerous actions (delete a doc): the action is NOT run
// when the user asks, it runs when the counter reaches 0. A ring and a number show the time left, the ✕ cancels.
// The timer pauses while the pointer or focus is on the bar, and the action runs at once if the page is hidden or
// closed meanwhile (the user did ask for it). Exactly one of `onExpire` / `onCancel` is called, once.

import { state, t, tag, UIElement } from '@std-ui/core';
import { event, ListenOn } from '@std-ui/ext';
import { onOverlayHostChange, topOverlayHost } from './overlay-host.ts';

export interface SnackbarCountdown {
	/** Seconds to wait before `onExpire`. */
	seconds: number;
	/** Runs when the counter reaches 0, or when the page is hidden. */
	onExpire: () => void | Promise<void>;
	/** Runs when the user presses ✕. */
	onCancel?: () => void;
	/** aria-label: Accessible name of the ✕ button. Default: "Cancel: <message>". */
	cancelLabel?: string;
}

export interface SnackbarOptions {
	variant?: 'neutral' | 'success' | 'danger';
	/** ms before auto-dismiss; 0 keeps it until dismissed. Default 4000. Ignored with `countdown`. */
	duration?: number;
	/** Shows a thin, quiet line along the bottom edge that shrinks over `duration`. Default false. No effect when sticky or with `countdown`. */
	showTimeout?: boolean;
	action?: { label: string; run: () => void };
	countdown?: SnackbarCountdown;
}

const RING_LENGTH = 2 * Math.PI * 14;

function popoverOpen(el: HTMLElement): boolean {
	try {
		return el.matches(':popover-open');
	} catch {
		return false; // no popover support
	}
}

/** One message of the stack. Set the fields before it is connected. */
@tag('iam-snackbar')
export class SnackbarElement extends UIElement {
	message = '';
	variant: NonNullable<SnackbarOptions['variant']> = 'neutral';
	duration = 4000;
	action?: SnackbarOptions['action'];
	countdown?: SnackbarCountdown;
	showTimeout = false;

	/** Seconds left on the countdown, for the number. */
	readonly #seconds = state(0);
	#timer: ReturnType<typeof setTimeout> | undefined;
	#tick: ReturnType<typeof setInterval> | undefined;

	protected override connect(): void {
		this.classList.add('iam-snackbar', this.variant);
		this.setAttribute('role', this.variant === 'danger' ? 'alert' : 'status');
		if (this.countdown) this.#startCountdown(this.countdown);
		else if (this.duration > 0) {
			this.#timer = setTimeout(() => this.remove(), this.duration);
			if (this.showTimeout) {
				this.classList.add('timed');
				this.style.setProperty('--iam-timeout-ms', `${this.duration}ms`);
			}
		}
	}

	protected override disconnect(): void {
		clearTimeout(this.#timer);
		clearInterval(this.#tick);
	}

	protected override template() {
		const { countdown, action, message } = this;
		if (countdown) {
			const ms = Math.max(1, countdown.seconds) * 1000;
			return () => t`
				<span class="iam-countdown">
					<svg class="iam-countdown-ring" viewBox="0 0 32 32" aria-hidden="true">
						<circle class="track" cx="16" cy="16" r="14"></circle>
						<circle class="bar" cx="16" cy="16" r="14" stroke-dasharray=${String(RING_LENGTH)}></circle>
					</svg>
					<span class="iam-countdown-number" aria-hidden="true">${String(this.#seconds.get())}</span>
				</span>
				<span>${message}</span>
				<button type="button" class="text iam-countdown-cancel" aria-label=${countdown.cancelLabel ?? `Cancel: ${message}`} @click=${() => this.#settle(() => countdown.onCancel?.())}>\u2715</button>`;
		}
		return () => t`<span>${message}</span>${action
			? t`<button type="button" class="text" @click=${() => { action.run(); this.remove(); }}>${action.label}</button>`
			: ''}${this.duration <= 0
			? t`<button type="button" class="text iam-snackbar-close" aria-label="Dismiss" @click=${() => this.remove()}>\u2715</button>`
			: ''}${this.showTimeout && this.duration > 0 ? t`<span class="iam-snackbar-timeout" aria-hidden="true"></span>` : ''}`;
	}

	#settled = false;
	#settle(run: () => void | Promise<void>): void {
		if (this.#settled) return;
		this.#settled = true;
		this.remove();
		void run();
	}

	// Countdown: the time left is `#remaining`, counted from `#startedAt` while running, frozen while paused.
	#remaining = 0;
	#startedAt = 0;
	#paused = false;
	// Touch: the finger down pauses, lifting it resumes. `:hover` is not asked for touch, because mobile browsers
	// keep it "stuck" on the last tapped element, which would leave the timer paused for good.
	#pointerType = 'mouse';

	#startCountdown(countdown: SnackbarCountdown): void {
		this.#remaining = Math.max(1, countdown.seconds) * 1000;
		this.style.setProperty('--iam-countdown-ms', `${this.#remaining}ms`); // the ring animation follows it
		this.#show();
		this.#run(countdown);
	}

	#show(): void {
		this.#seconds.set(Math.max(0, Math.ceil(this.#remaining / 1000)));
	}

	#elapse(): void {
		this.#remaining = Math.max(0, this.#remaining - (Date.now() - this.#startedAt));
		this.#startedAt = Date.now();
	}

	#run(countdown: SnackbarCountdown): void {
		this.#startedAt = Date.now();
		this.#timer = setTimeout(() => this.#settle(countdown.onExpire), this.#remaining);
		this.#tick = setInterval(() => {
			this.#elapse();
			this.#show();
		}, 250);
		this.classList.remove('paused');
	}

	@event(ListenOn.host, 'pointerenter')
	onEnter(e: PointerEvent): void {
		this.#pointerType = e.pointerType;
		this.#pause();
	}

	@event(ListenOn.host, 'focusin')
	onFocusIn(): void {
		this.#pause();
	}

	@event(ListenOn.host, 'pointerleave')
	onLeave(): void {
		this.#resume();
	}

	@event(ListenOn.host, 'focusout')
	onFocusOut(): void {
		this.#resume();
	}

	/** The user did ask for the action: run it at once when the page is hidden. */
	@event(ListenOn.document, 'visibilitychange')
	onVisibility(): void {
		if (document.visibilityState === 'hidden') this.#expire();
	}

	/** `pagehide` is fired on the window and does not bubble, so the document listens in the capture phase. */
	@event(ListenOn.document, 'pagehide', { capture: true })
	onPageHide(): void {
		this.#expire();
	}

	#expire(): void {
		if (this.countdown) this.#settle(this.countdown.onExpire);
	}

	#pause(): void {
		if (!this.countdown || this.#settled || this.#paused) return;
		this.#paused = true;
		clearTimeout(this.#timer);
		clearInterval(this.#tick);
		this.#elapse();
		this.#show();
		this.classList.add('paused');
	}

	#resume(): void {
		const { countdown } = this;
		if (!countdown || this.#settled || !this.#paused) return;
		if ((this.#pointerType !== 'touch' && this.matches(':hover')) || this.contains(document.activeElement)) return;
		this.#paused = false;
		this.#run(countdown);
	}
}
let stack: HTMLElement | undefined;

/** The stack is where the messages are: the page, or while a modal is open that modal's overlay host (see `overlay-host.ts`). */
function ensureStack(): HTMLElement {
	// (a stack that left the page inside a removed host is not made new: it holds the messages, and is re-homed below)
	if (!stack || (!stack.isConnected && !stack.parentElement)) {
		stack = document.createElement('div');
		stack.className = 'iam-snackbar-stack iam-ui';
		stack.setAttribute('popover', 'manual'); // not light-dismissed, we close it when it is empty
		document.body.append(stack);
	}
	const host = topOverlayHost();
	const home = host ?? document.body;
	if (stack.parentElement !== home) {
		const wasOpen = popoverOpen(stack);
		if (wasOpen) stack.hidePopover();
		const inHost = !!host;
		// inside a host it is a plain strip in the host's box, not a popover over the whole page
		stack.classList.toggle('in-dialog', inHost);
		if (inHost) stack.removeAttribute('popover');
		else stack.setAttribute('popover', 'manual');
		home.append(stack);
		// back on the page it is a popover again, shown when it holds messages (they came along from the host)
		if (!inHost && (wasOpen || stack.childElementCount) && !popoverOpen(stack)) stack.showPopover?.();
	}
	return stack;
}

// a host opened or closed: the messages follow (a closing dialog is removed right after, with whatever is inside it)
onOverlayHostChange(() => {
	if (stack) ensureStack();
});

export function snackbar(message: string, { variant = 'neutral', duration = 4000, action, countdown, showTimeout = false }: SnackbarOptions = {}): void {
	const host = ensureStack();
	const item = document.createElement('iam-snackbar') as SnackbarElement;
	Object.assign(item, { message, variant, duration, action, countdown, showTimeout });
	// close the empty stack once the message is gone (the element removes itself on dismiss)
	new MutationObserver((_, obs) => {
		if (item.isConnected) return;
		obs.disconnect();
		if (!host.childElementCount && popoverOpen(host)) host.hidePopover();
	}).observe(host, { childList: true });
	host.append(item);
	if (!host.classList.contains('in-dialog') && !popoverOpen(host)) host.showPopover?.();
}