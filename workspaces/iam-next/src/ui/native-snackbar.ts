// `snackbar` on the `popover` attribute (no Web Awesome). One stack element in the top layer, created on first use;
// each message is a child with `role="status"`. Same call shape as `snackbar.ts`; styles are in `base.css`.
//
// `countdown` is the "undo before it happens" pattern for dangerous actions (delete a doc): the action is NOT run
// when the user asks, it runs when the counter reaches 0. A ring and a number show the time left, the ✕ cancels.
// The timer pauses while the pointer or focus is on the bar, and the action runs at once if the page is hidden or
// closed meanwhile (the user did ask for it). Exactly one of `onExpire` / `onCancel` is called, once.

export interface SnackbarCountdown {
	/** Seconds to wait before `onExpire`. */
	seconds: number;
	/** Runs when the counter reaches 0, or when the page is hidden. */
	onExpire: () => void | Promise<void>;
	/** Runs when the user presses ✕. */
	onCancel?: () => void;
	/** Accessible name of the ✕ button. Default: "Cancel: <message>". */
	cancelLabel?: string;
}

export interface SnackbarOptions {
	variant?: 'neutral' | 'success' | 'danger';
	/** ms before auto-dismiss; 0 keeps it until dismissed. Default 4000. Ignored with `countdown`. */
	duration?: number;
	action?: { label: string; run: () => void };
	countdown?: SnackbarCountdown;
}

let stack: HTMLElement | undefined;

function ensureStack(): HTMLElement {
	if (!stack || !stack.isConnected) {
		stack = document.createElement('div');
		stack.className = 'iam-snackbar-stack iam-ui';
		stack.popover = 'manual'; // not light-dismissed, we close it when it is empty
		document.body.append(stack);
	}
	return stack;
}

function popoverOpen(el: HTMLElement): boolean {
	try {
		return el.matches(':popover-open');
	} catch {
		return false; // no popover support
	}
}

const SVG = 'http://www.w3.org/2000/svg';
const RING_R = 14;

function ring(ms: number): { el: SVGSVGElement; label: HTMLElement } {
	const svg = document.createElementNS(SVG, 'svg');
	svg.setAttribute('viewBox', '0 0 32 32');
	svg.setAttribute('class', 'iam-countdown-ring');
	svg.setAttribute('aria-hidden', 'true');
	const track = document.createElementNS(SVG, 'circle');
	const bar = document.createElementNS(SVG, 'circle');
	for (const c of [track, bar]) {
		c.setAttribute('cx', '16');
		c.setAttribute('cy', '16');
		c.setAttribute('r', String(RING_R));
	}
	track.setAttribute('class', 'track');
	bar.setAttribute('class', 'bar');
	bar.setAttribute('stroke-dasharray', String(2 * Math.PI * RING_R));
	svg.style.setProperty('--iam-countdown-ms', `${ms}ms`);
	svg.append(track, bar);
	const label = document.createElement('span');
	label.className = 'iam-countdown-number';
	label.setAttribute('aria-hidden', 'true');
	return { el: svg, label };
}

export function snackbar(message: string, { variant = 'neutral', duration = 4000, action, countdown }: SnackbarOptions = {}): void {
	const host = ensureStack();
	const item = document.createElement('div');
	item.className = `iam-snackbar ${variant}`;
	item.setAttribute('role', variant === 'danger' ? 'alert' : 'status');

	let timer: ReturnType<typeof setTimeout> | undefined;
	let tick: ReturnType<typeof setInterval> | undefined;
	let cleanup: () => void = () => {};
	const dismiss = (): void => {
		clearTimeout(timer);
		clearInterval(tick);
		cleanup();
		item.remove();
		if (!host.childElementCount && popoverOpen(host)) host.hidePopover();
	};

	if (countdown) {
		const total = Math.max(1, countdown.seconds) * 1000;
		let remaining = total;
		let startedAt = 0;
		let settled = false;
		let paused = false;

		const number = ring(total);
		const seconds = (): number => Math.max(0, Math.ceil(remaining / 1000));
		const show = (): void => {
			number.label.textContent = String(seconds());
		};
		const left = (): void => {
			remaining = Math.max(0, remaining - (Date.now() - startedAt));
		};
		const settle = (run: () => void | Promise<void>): void => {
			if (settled) return;
			settled = true;
			dismiss();
			void run();
		};
		const start = (): void => {
			startedAt = Date.now();
			timer = setTimeout(() => settle(countdown.onExpire), remaining);
			tick = setInterval(() => {
				left();
				startedAt = Date.now();
				show();
			}, 250);
			item.classList.remove('paused');
		};
		const pause = (): void => {
			if (settled || paused) return;
			paused = true;
			clearTimeout(timer);
			clearInterval(tick);
			left();
			show();
			item.classList.add('paused');
		};
		// Touch: the finger down pauses, lifting it resumes. `:hover` is not asked for touch, because mobile browsers
		// keep it "stuck" on the last tapped element, which would leave the timer paused for good.
		let pointerType = 'mouse';
		const resume = (): void => {
			if (settled || !paused) return;
			if ((pointerType !== 'touch' && item.matches(':hover')) || item.contains(document.activeElement)) return;
			paused = false;
			start();
		};

		const wrap = document.createElement('span');
		wrap.className = 'iam-countdown';
		wrap.append(number.el, number.label);
		const text = document.createElement('span');
		text.textContent = message;
		const cancel = document.createElement('button');
		cancel.type = 'button';
		cancel.className = 'text iam-countdown-cancel';
		cancel.setAttribute('aria-label', countdown.cancelLabel ?? `Cancel: ${message}`);
		cancel.textContent = '\u2715';
		cancel.addEventListener('click', () => settle(() => countdown.onCancel?.()));
		item.append(wrap, text, cancel);

		const onHide = (): void => {
			if (document.visibilityState === 'hidden') settle(countdown.onExpire);
		};
		const onPageHide = (): void => settle(countdown.onExpire);
		item.addEventListener('pointerenter', (e) => {
			pointerType = e.pointerType;
			pause();
		});
		item.addEventListener('pointerleave', resume);
		item.addEventListener('focusin', pause);
		item.addEventListener('focusout', resume);
		document.addEventListener('visibilitychange', onHide);
		window.addEventListener('pagehide', onPageHide);
		cleanup = () => {
			document.removeEventListener('visibilitychange', onHide);
			window.removeEventListener('pagehide', onPageHide);
		};

		show();
		host.append(item);
		if (!popoverOpen(host)) host.showPopover?.();
		start();
		return;
	}

	const text = document.createElement('span');
	text.textContent = message;
	item.append(text);
	if (action) {
		const button = document.createElement('button');
		button.type = 'button';
		button.className = 'text';
		button.textContent = action.label;
		button.addEventListener('click', () => {
			action.run();
			dismiss();
		});
		item.append(button);
	}
	host.append(item);
	if (!popoverOpen(host)) host.showPopover?.();
	if (duration > 0) timer = setTimeout(dismiss, duration);
}
