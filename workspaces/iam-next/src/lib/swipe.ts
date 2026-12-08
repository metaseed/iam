// Horizontal swipe detection for touch screens. `swipeOf` is the pure rule; `onSwipe` wires it to an element.

export type Swipe = 'left' | 'right';

const MIN_DISTANCE = 70; // px
const MAX_DRIFT = 0.5; // vertical movement may be at most this share of the horizontal one
const MAX_MS = 600;

/** The swipe a touch made, or undefined: far enough, mostly horizontal and quick (a slow drag is a scroll or a selection). */
export function swipeOf(dx: number, dy: number, ms: number): Swipe | undefined {
	if (ms > MAX_MS || Math.abs(dx) < MIN_DISTANCE || Math.abs(dy) > Math.abs(dx) * MAX_DRIFT) return undefined;
	return dx < 0 ? 'left' : 'right';
}

/** Calls `handler` for a one-finger swipe on `el`. Returns the function that removes the listeners. */
export function onSwipe(el: HTMLElement, handler: (direction: Swipe) => void, ignore?: (target: EventTarget | null) => boolean): () => void {
	let start: { x: number; y: number; t: number } | undefined;
	const down = (e: TouchEvent): void => {
		const p = e.touches.length === 1 && !ignore?.(e.target) ? e.touches[0] : undefined;
		start = p ? { x: p.clientX, y: p.clientY, t: e.timeStamp } : undefined;
	};
	const up = (e: TouchEvent): void => {
		const p = e.changedTouches[0];
		const s = start;
		start = undefined;
		if (!s || !p) return;
		const direction = swipeOf(p.clientX - s.x, p.clientY - s.y, e.timeStamp - s.t);
		if (direction) handler(direction);
	};
	el.addEventListener('touchstart', down, { passive: true });
	el.addEventListener('touchend', up, { passive: true });
	el.addEventListener('touchcancel', () => (start = undefined), { passive: true });
	return () => {
		el.removeEventListener('touchstart', down);
		el.removeEventListener('touchend', up);
	};
}
