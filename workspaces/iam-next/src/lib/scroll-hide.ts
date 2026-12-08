// Auto-hide for the top bar, ported from the original app's `scrollHide` directive (fine-tuned there, same feel here):
// the bar follows the scroll while you move (scrolling down pushes it out, scrolling up pulls it back in), and when
// the movement stops it snaps to shown or hidden, whichever is nearer. A tap on plain content toggles it.
//
// Differences from the original, which moved the container's margin to make room for a fixed bar: the bar here is
// `position: sticky`, so a page that scrolls the window never has to move its content. The only gap that can appear
// is when the bar is out of view while the window is scrolled less than the bar's height; `nextOffset` and `snap`
// never allow that. A page whose content fills the screen and scrolls inside its own panes (the editor) registers
// those panes with `trackScroll` and uses `--iam-bar-offset` to grow into the freed space (no gap rule needed there).
//
// Added on top of the original:
// - it runs on `requestAnimationFrame` instead of a 300 ms audit, so the bar tracks the scroll without lag;
// - when several things scroll at once (the editor and the preview follow each other), only the one the user is
//   driving counts;
// - the bar comes back when keyboard focus enters it, when the page changes, and when the bar's height changes;
// - no transition under `prefers-reduced-motion`;
// - the offset and transitions are published as CSS variables (`--iam-bar-offset`, `--iam-bar-transition`,
//   `--iam-bar-layout-transition`, plus `--iam-bar-height`) so page actions pinned over the bar (`.head`) and pages that grow move with it.

/** Offset of the bar in px: 0 = shown, -height = hidden. `room` is how far the bar may go: scrolled distance, or infinite. */
export function nextOffset(offset: number, delta: number, scrollY: number, height: number, room = scrollY): number {
	if (scrollY <= 0) return 0;
	const min = Math.max(-height, -room); // never leave a gap above the content
	return Math.min(0, Math.max(min, offset - delta));
}

/** Where a half-moved bar settles when the scrolling stops. */
export function snap(offset: number, scrollY: number, height: number, room = scrollY): number {
	if (scrollY <= 0 || room < height) return 0; // hiding it here would leave a gap
	return offset > -height / 2 ? 0 : -height;
}

const SETTLE_MS = 120;
const DRIVER_MS = 120;
const DURATION = '0.18s';
const TAP_SLOP = 10;
const TAP_MAX_MS = 300;
const INTERACTIVE = 'a,button,input,textarea,select,summary,label,dialog,[role=button],[contenteditable],iam-editor,.cm-editor';

interface Controller {
	track(el: HTMLElement): () => void;
}
let active: Controller | undefined;

/**
 * Makes the bar react to the vertical scrolling of `el` too (the window is always tracked). Returns the function that
 * stops it. Does nothing when there is no bar (tests, other shells).
 */
export function trackScroll(el: HTMLElement): () => void {
	return active?.track(el) ?? (() => {});
}

/** Auto-hides `bar` (a sticky element at the top of the page) while the page scrolls. Returns a function that stops it. */
export function scrollHide(bar: HTMLElement): () => void {
	const root = document.documentElement;
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	let height = bar.offsetHeight;
	let offset = 0;
	let frame = 0;
	let settle: ReturnType<typeof setTimeout> | undefined;

	const apply = (animate: boolean): void => {
		const on = animate && !reduced.matches;
		const transition = on ? `transform ${DURATION} ease-in-out` : 'none';
		bar.style.transition = transition;
		bar.style.transform = `translateY(${offset}px)`;
		root.style.setProperty('--iam-bar-offset', `${offset}px`);
		root.style.setProperty('--iam-bar-height', `${height}px`);
		root.style.setProperty('--iam-bar-transition', transition);
		root.style.setProperty('--iam-bar-layout-transition', on ? `margin-top ${DURATION} ease-in-out, height ${DURATION} ease-in-out` : 'none');
	};
	const show = (): void => {
		if (offset === 0) return;
		offset = 0;
		apply(true);
	};

	// One entry per scrolling thing: the window and whatever pages register. `lastY` is where it was at the last frame.
	interface Source {
		target: EventTarget;
		gapFree: boolean;
		y(): number;
		max(): number;
		lastY: number;
	}
	const sources = new Set<Source>();
	let driver: Source | undefined;
	let release: ReturnType<typeof setTimeout> | undefined;
	let pending: Source | undefined;

	const onFrame = (): void => {
		frame = 0;
		const s = pending;
		pending = undefined;
		if (!s) return;
		// Overscroll bounce (iOS) reports values outside the content; ignore them.
		const y = Math.min(Math.max(0, s.y()), s.max());
		offset = nextOffset(offset, y - s.lastY, y, height, s.gapFree ? Infinity : y);
		s.lastY = y;
		apply(false);
		clearTimeout(settle);
		settle = setTimeout(() => {
			offset = snap(offset, s.lastY, height, s.gapFree ? Infinity : s.lastY);
			apply(true);
		}, SETTLE_MS);
	};
	const onScroll = (s: Source): void => {
		// While one source is being scrolled by the user, the others only echo it (the editor and preview follow each other).
		if (driver && driver !== s) return;
		driver = s;
		clearTimeout(release);
		release = setTimeout(() => (driver = undefined), DRIVER_MS);
		pending = s;
		if (!frame) frame = requestAnimationFrame(onFrame);
	};

	const add = (target: EventTarget, gapFree: boolean, y: () => number, max: () => number): (() => void) => {
		const s: Source = { target, gapFree, y, max, lastY: y() };
		const listener = (): void => onScroll(s);
		sources.add(s);
		target.addEventListener('scroll', listener, { passive: true });
		return () => {
			sources.delete(s);
			target.removeEventListener('scroll', listener);
			if (driver === s) driver = undefined;
			if (pending === s) pending = undefined;
			if (gapFree) show();
		};
	};

	const removeWindow = add(window, false, () => scrollY, () => Math.max(0, root.scrollHeight - innerHeight));
	const control: Controller = {
		track: (el) => add(el, true, () => el.scrollTop, () => Math.max(0, el.scrollHeight - el.clientHeight)),
	};
	active = control;

	// A tap (not a drag, not a selection, not on something interactive) toggles the bar, as in the original.
	let tap: { x: number; y: number; t: number } | undefined;
	const onTouchStart = (e: TouchEvent): void => {
		const p = e.touches[0];
		tap = e.touches.length === 1 && p ? { x: p.clientX, y: p.clientY, t: e.timeStamp } : undefined;
	};
	const onTouchEnd = (e: TouchEvent): void => {
		const start = tap;
		tap = undefined;
		const p = e.changedTouches[0];
		if (!start || !p || bar.contains(e.target as Node)) return;
		if (Math.hypot(p.clientX - start.x, p.clientY - start.y) > TAP_SLOP || e.timeStamp - start.t > TAP_MAX_MS) return;
		if ((e.target as Element).closest?.(INTERACTIVE) || getSelection()?.toString()) return;
		if (offset !== 0) return show();
		// Hide only where that leaves no gap (window scrolled past the bar) or where a page grows into the space.
		const gapFree = [...sources].some((s) => s.gapFree && (s.target as Node).contains?.(e.target as Node));
		offset = snap(-height, scrollY, height, gapFree ? Infinity : scrollY);
		apply(true);
	};

	const resize = new ResizeObserver(() => {
		height = bar.offsetHeight;
		offset = Math.max(offset, -height);
		apply(false);
	});
	resize.observe(bar);

	// A new page starts with the bar shown.
	const nav = (globalThis as { navigation?: EventTarget }).navigation;
	nav?.addEventListener('navigatesuccess', show);

	document.addEventListener('touchstart', onTouchStart, { passive: true });
	document.addEventListener('touchend', onTouchEnd, { passive: true });
	bar.addEventListener('focusin', show);
	apply(false);

	return () => {
		removeWindow();
		if (active === control) active = undefined;
		nav?.removeEventListener('navigatesuccess', show);
		document.removeEventListener('touchstart', onTouchStart);
		document.removeEventListener('touchend', onTouchEnd);
		bar.removeEventListener('focusin', show);
		resize.disconnect();
		cancelAnimationFrame(frame);
		clearTimeout(settle);
		clearTimeout(release);
		bar.style.transform = bar.style.transition = '';
		for (const v of ['--iam-bar-offset', '--iam-bar-height', '--iam-bar-transition', '--iam-bar-layout-transition']) root.style.removeProperty(v);
	};
}
