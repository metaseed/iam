import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { snackbar } from './native-snackbar.ts';
import { modal } from './native-dialog.ts';

// jsdom has no Popover API
beforeEach(() => {
	vi.useFakeTimers();
	HTMLElement.prototype.showPopover ??= () => {};
	HTMLElement.prototype.hidePopover ??= () => {};
});
afterEach(() => {
	vi.useRealTimers();
	document.body.innerHTML = '';
});

const bar = () => document.querySelector<HTMLElement>('.iam-snackbar');
const number = () => document.querySelector('.iam-countdown-number')?.textContent;

function start(over: { onExpire?: () => void; onCancel?: () => void } = {}) {
	const onExpire = over.onExpire ?? vi.fn();
	const onCancel = over.onCancel ?? vi.fn();
	snackbar('Deleting "A"', { countdown: { seconds: 6, onExpire, onCancel } });
	return { onExpire, onCancel };
}

describe('snackbar', () => {
	it('shows a plain message and dismisses after the duration', () => {
		snackbar('Saved', { duration: 1000 });
		expect(bar()?.textContent).toContain('Saved');
		vi.advanceTimersByTime(1000);
		expect(bar()).toBeNull();
	});
});

describe('snackbar countdown', () => {
	it('shows the seconds, counts down and runs onExpire once at 0', async () => {
		const { onExpire, onCancel } = start();
		expect(number()).toBe('6');
		await vi.advanceTimersByTimeAsync(2100); // async: the number is re-rendered in a microtask
		expect(number()).toBe('4');
		expect(onExpire).not.toHaveBeenCalled();
		vi.advanceTimersByTime(4000);
		expect(onExpire).toHaveBeenCalledTimes(1);
		expect(onCancel).not.toHaveBeenCalled();
		expect(bar()).toBeNull();
	});

	it('cancel runs onCancel only, never onExpire', () => {
		const { onExpire, onCancel } = start();
		vi.advanceTimersByTime(1000);
		document.querySelector<HTMLButtonElement>('.iam-countdown-cancel')!.click();
		expect(onCancel).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(10_000);
		expect(onExpire).not.toHaveBeenCalled();
		expect(bar()).toBeNull();
	});

	it('names the cancel button and hides the ring from assistive tech', () => {
		start();
		expect(document.querySelector('.iam-countdown-cancel')?.getAttribute('aria-label')).toBe('Cancel: Deleting "A"');
		expect(document.querySelector('.iam-countdown-ring')?.getAttribute('aria-hidden')).toBe('true');
	});

	it('pauses while the pointer is on the bar and resumes with the time left', async () => {
		const { onExpire } = start();
		vi.advanceTimersByTime(2000);
		bar()!.dispatchEvent(new Event('pointerenter'));
		await vi.advanceTimersByTimeAsync(60_000); // async: the number is re-rendered in a microtask
		expect(onExpire).not.toHaveBeenCalled();
		expect(number()).toBe('4');
		expect(bar()!.classList.contains('paused')).toBe(true);
		bar()!.dispatchEvent(new Event('pointerleave'));
		vi.advanceTimersByTime(3900);
		expect(onExpire).not.toHaveBeenCalled();
		vi.advanceTimersByTime(200);
		expect(onExpire).toHaveBeenCalledTimes(1);
	});

	it('touch: pauses while the finger is down and resumes when it lifts, even if :hover is stuck', () => {
		const { onExpire } = start();
		vi.advanceTimersByTime(2000);
		const down = new Event('pointerenter');
		Object.assign(down, { pointerType: 'touch' });
		bar()!.dispatchEvent(down);
		vi.advanceTimersByTime(30_000);
		expect(onExpire).not.toHaveBeenCalled();
		const real = bar()!.matches.bind(bar()!);
		Object.assign(bar()!, { matches: (s: string) => (s === ':hover' ? true : real(s)) }); // sticky hover after a tap
		bar()!.dispatchEvent(new Event('pointerleave'));
		vi.advanceTimersByTime(4100);
		expect(onExpire).toHaveBeenCalledTimes(1);
	});

	it('runs onExpire at once when the page is hidden, and only once', () => {
		const { onExpire } = start();
		document.dispatchEvent(new Event('pagehide')); // in browsers the target of `pagehide` is the document
		expect(onExpire).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(10_000);
		expect(onExpire).toHaveBeenCalledTimes(1);
	});
});

describe('snackbar inside a modal dialog', () => {
	// jsdom has no showModal / close: a stand-in with the open flag and the `close` event
	beforeEach(() => {
		const proto = HTMLDialogElement.prototype;
		proto.showModal = function (this: HTMLDialogElement) {
			this.setAttribute('open', '');
		};
		proto.close = function (this: HTMLDialogElement) {
			if (!this.hasAttribute('open')) return;
			this.removeAttribute('open');
			this.dispatchEvent(new Event('close'));
		};
	});
	const stack = () => document.querySelector<HTMLElement>('.iam-snackbar-stack')!;

	it('shows in the dialog (a modal makes the page behind it inert) and goes back to the page when it closes', async () => {
		const sheet = modal(document.createElement('div'), 'Title');
		await vi.advanceTimersByTimeAsync(100);
		const dialog = document.querySelector('dialog')!;
		snackbar('In the dialog', { duration: 0 });
		expect(stack().parentElement).toBe(dialog);
		expect(stack().classList.contains('in-dialog')).toBe(true);
		expect(stack().hasAttribute('popover')).toBe(false);

		sheet.close();
		await vi.advanceTimersByTimeAsync(100);
		expect(stack().parentElement).toBe(document.body);
		expect(stack().classList.contains('in-dialog')).toBe(false);
		expect(stack().getAttribute('popover')).toBe('manual');
		expect(stack().textContent).toContain('In the dialog'); // the message came along
	});

	it('shows on the page when no dialog is open', () => {
		snackbar('On the page', { duration: 0 });
		expect(stack().parentElement).toBe(document.body);
	});
});