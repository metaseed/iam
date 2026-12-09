// Pull-to-refresh by touch: drag down from the top of the page, release past the threshold. `createPull` is the gesture
// (pure, unit tested); `pullToRefresh` listens on the document and shows a small indicator while pulling.

/** Distance in px after which a release refreshes. */
export const PULL_THRESHOLD = 80;
/** The indicator follows the finger, but only this far. */
const PULL_MAX = 120;

export function createPull(threshold = PULL_THRESHOLD) {
	let startY: number | undefined;
	let distance = 0;
	return {
		/** A touch started; only counts when the page is scrolled to the top. */
		start(y: number, scrollTop: number): void {
			startY = scrollTop <= 0 ? y : undefined;
			distance = 0;
		},
		/** The finger moved; returns the pull distance (0 when not pulling down from the top). */
		move(y: number, scrollTop: number): number {
			if (startY === undefined) return 0;
			if (scrollTop > 0) { startY = undefined; distance = 0; return 0; }
			distance = Math.max(0, y - startY);
			return distance;
		},
		/** The finger lifted; true when the pull went far enough to refresh. */
		end(): boolean {
			const done = startY !== undefined && distance >= threshold;
			startY = undefined;
			distance = 0;
			return done;
		},
		cancel(): void {
			startY = undefined;
			distance = 0;
		},
	};
}

/** Listens for the gesture on the document; returns the function that stops listening. */
export function pullToRefresh(onRefresh: () => void): () => void {
	const pull = createPull();
	const top = () => document.scrollingElement?.scrollTop ?? 0;
	const bar = document.createElement('div');
	bar.setAttribute('aria-hidden', 'true');
	bar.style.cssText = 'position:fixed;left:50%;top:0;z-index:20;width:2rem;height:2rem;margin-left:-1rem;border-radius:50%;pointer-events:none;opacity:0;background:var(--iam-surface-2);box-shadow:var(--iam-shadow-24);display:flex;align-items:center;justify-content:center;color:var(--iam-primary);font-size:1.1rem';
	bar.textContent = '↓';

	const show = (d: number): void => {
		if (!bar.isConnected) document.body.append(bar);
		bar.style.opacity = String(Math.min(1, d / PULL_THRESHOLD));
		bar.style.transform = `translateY(${Math.min(d, PULL_MAX) / 2 + 8}px) rotate(${d >= PULL_THRESHOLD ? 180 : 0}deg)`;
	};
	const hide = (): void => bar.remove();

	const onStart = (e: TouchEvent): void => pull.start(e.touches[0]!.clientY, top());
	const onMove = (e: TouchEvent): void => {
		const d = pull.move(e.touches[0]!.clientY, top());
		if (d > 0) show(d);
		else hide();
	};
	const onEnd = (): void => {
		hide();
		if (pull.end()) onRefresh();
	};
	const onCancel = (): void => { hide(); pull.cancel(); };

	document.addEventListener('touchstart', onStart, { passive: true });
	document.addEventListener('touchmove', onMove, { passive: true });
	document.addEventListener('touchend', onEnd);
	document.addEventListener('touchcancel', onCancel);
	return () => {
		document.removeEventListener('touchstart', onStart);
		document.removeEventListener('touchmove', onMove);
		document.removeEventListener('touchend', onEnd);
		document.removeEventListener('touchcancel', onCancel);
		hide();
	};
}
