// Pull-to-refresh by touch: drag down from the top of the page, release past the threshold. `createPull` is the gesture
// (pure, unit tested); `pullToRefresh` listens on the document and shows the indicator.
//
// Interaction (after the usual guidance: resistance, arm on distance, commit on release, hold while loading):
// - the round indicator follows the finger with growing resistance (`resist`: fast at first, never past 2x the
//   threshold) and its ring fills while you pull; past it the arrow flips up ("armed");
// - going back below a lower mark disarms (hysteresis), so a wobble around the line does not decide; only the state at
//   release counts;
// - released armed: the indicator rests at a fixed spot and spins while `onRefresh` runs (one run at a time), then
//   slides away; released short: it springs back, nothing runs;
// - `prefers-reduced-motion`: no spring or spin animation while loading;
// - the browser's own pull-to-reload must be off (`overscroll-behavior-y: contain`, set in `styles.css`);
// - the visible Refresh button stays the keyboard/mouse way; a polite status line says when the list was updated.

/** Distance in px (after resistance) at which the pull is armed. */
export const PULL_THRESHOLD = 72;
/** Disarms when the pull falls back below this share of the threshold. */
const DISARM_RATIO = 0.78;
/** Where the indicator rests while loading. */
const HOLD = 56;
/** The loading state is shown at least this long (ms). */
const MIN_SHOW = 900;
const DEFAULT_SIZE = 42;


/** Rubber band: the shown distance grows quickly at first and never passes twice the threshold. */
export function resist(raw: number, threshold = PULL_THRESHOLD): number {
	return 2 * threshold * (1 - Math.exp(-raw / (2 * threshold)));
}

/** Raw finger gesture. `threshold` is compared with the raw distance here (the page applies `resist` itself). */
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

// Look: a solid primary circle with a ring and a down arrow. While pulling, the ring fills (`--p`, 0..1) up to the
// threshold; past it the arrow flips up ("armed"). While loading the arrow goes and the ring spins.
const css = (SIZE: number): string => `
.iam-ptr{position:fixed;left:50%;top:0;will-change:transform;z-index:20;width:${SIZE}px;height:${SIZE}px;margin-left:${-SIZE / 2}px;border-radius:50%;pointer-events:none;opacity:0;--p:0;background:color-mix(in srgb,var(--iam-primary) 28%,var(--iam-surface-2));color:var(--iam-primary);box-shadow:0 1px 6px rgb(0 0 0 / .3);display:flex;align-items:center;justify-content:center}
.iam-ptr.settle{transition:transform .25s cubic-bezier(.2,.8,.2,1),opacity .25s}
.iam-ptr svg{width:26px;height:26px;overflow:visible}
.iam-ptr .ring{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-dasharray:56.5;stroke-dashoffset:calc(56.5 * (1 - var(--p)));transform:rotate(-90deg);transform-origin:12px 12px}
.iam-ptr .arrow{fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;transform-origin:12px 12px;transition:transform .2s cubic-bezier(.3,1.4,.5,1)}
.iam-ptr.armed .arrow{transform:rotate(180deg)}
.iam-ptr.busy .arrow{display:none}
.iam-ptr.busy svg{animation:iam-ptr-spin .9s linear infinite}
.iam-ptr.busy .ring{stroke-dashoffset:17}
@keyframes iam-ptr-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion:reduce){.iam-ptr.settle,.iam-ptr .arrow{transition:none}.iam-ptr.busy svg{animation:none}}
`;

/**
 * Listens for the gesture on the document; returns the function that stops listening. `onRefresh` may return a promise:
 * the indicator spins until it settles, and a new pull is ignored meanwhile.
 */
export interface PullOptions {
	/** CSS selector of the element that moves down with the finger (default main). */
	content?: string;
	/** CSS selector of a fixed bar above the content; the indicator sits below it (default .top-bar). */
	topBar?: string;
	/** Resisted distance in px at which a release refreshes (default 72). */
	threshold?: number;
	/** Where the content rests while loading, px (default 56). */
	hold?: number;
	/** The loading state is shown at least this long, ms (default 900). */
	minShow?: number;
	/** Indicator diameter, px (default 42). */
	size?: number;
}

export function pullToRefresh(onRefresh: () => void | Promise<unknown>, options: PullOptions = {}): () => void {
	const threshold = options.threshold ?? PULL_THRESHOLD;
	const holdAt = options.hold ?? HOLD;
	const minShowMs = options.minShow ?? MIN_SHOW;
	const SIZE = options.size ?? DEFAULT_SIZE;
	const pull = createPull();
	const top = () => document.scrollingElement?.scrollTop ?? 0;
	const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

	const style = document.createElement('style');
	style.textContent = css(SIZE);
	const bar = document.createElement('div');
	bar.className = 'iam-ptr';
	bar.setAttribute('aria-hidden', 'true');
	bar.innerHTML = '<svg viewBox="0 0 24 24"><circle class="ring" cx="12" cy="12" r="9"/><path class="arrow" d="M12 7.5v9M8 12.8l4 4 4-4"/></svg>';
	const status = document.createElement('div');
	status.setAttribute('role', 'status');
	status.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';

	let armed = false;
	let busy = false;
	let alive = true;

	const mount = (): void => {
		if (!style.isConnected) document.head.append(style);
		if (!bar.isConnected) document.body.append(bar, status);
	};
	const unmount = (): void => {
		bar.remove(); status.remove(); style.remove();
		const main = content();
		if (main) { main.style.position = ''; main.style.top = ''; main.style.transition = ''; }
	};
	// the content (`<main>`) moves down with the finger, the top bar stays; the indicator sits centred in the gap
	const content = (): HTMLElement | null => document.querySelector<HTMLElement>(options.content ?? 'main');
	const barBottom = (): number => document.querySelector(options.topBar ?? '.top-bar')?.getBoundingClientRect().bottom ?? 0;
	const place = (y: number, opacity: number, animate: boolean): void => {
		mount();
		bar.classList.toggle('settle', animate);
		bar.style.transform = `translateY(${barBottom() + y / 2 - SIZE / 2}px)`;
		bar.style.opacity = String(opacity);
		const main = content();
		if (main) {
			// `position: relative; top` instead of `transform`: a transform would make fixed children (the page's
			// toolbar buttons, the "+" button) move with the content; a relative offset leaves them alone
			if (y > 0) main.style.position = 'relative';
			main.style.transition = animate ? 'top .25s cubic-bezier(.2,.8,.2,1)' : 'none';
			main.style.top = y > 0 ? `${y}px` : '0px';
		}
	};
	const slideAway = (): void => {
		place(0, 0, !reduced());
		window.setTimeout(() => { if (!busy) unmount(); }, reduced() ? 0 : 260);
	};

	const show = (shown: number): void => {
		if (!armed && shown >= threshold) { armed = true; if (!reduced()) navigator.vibrate?.(10); }
		else if (armed && shown < threshold * DISARM_RATIO) armed = false;
		bar.classList.toggle('armed', armed);
		bar.style.setProperty('--p', String(Math.min(1, shown / threshold)));
		place(shown, Math.min(1, shown / 24), false);
	};

	const run = async (): Promise<void> => {
		busy = true;
		bar.classList.add('busy');
		bar.classList.remove('armed');
		document.body.setAttribute('aria-busy', 'true');
		place(holdAt, 1, !reduced());
		let ok = true;
		// show the spinner for at least MIN_SHOW ms: a cached or instant refresh would otherwise flash and look like nothing happened
		const minShow = new Promise((r) => window.setTimeout(r, minShowMs));
		try { await onRefresh(); } catch { ok = false; }
		await minShow;
		busy = false;
		document.body.removeAttribute('aria-busy');
		bar.classList.remove('busy');
		if (alive) { status.textContent = ok ? 'List updated' : 'Could not update the list'; slideAway(); }
	};

	const onStart = (e: TouchEvent): void => { if (!busy) pull.start(e.touches[0]!.clientY, top()); };
	const onMove = (e: TouchEvent): void => {
		if (busy) return;
		const raw = pull.move(e.touches[0]!.clientY, top());
		if (raw > 0) show(resist(raw, threshold));
		else if (bar.isConnected && !busy) { armed = false; unmount(); }
	};
	const onEnd = (): void => {
		pull.cancel();
		if (busy) return;
		const go = armed;
		armed = false;
		if (go) void run();
		else if (bar.isConnected) slideAway();
	};
	const onCancel = (): void => { pull.cancel(); armed = false; if (!busy) slideAway(); };

	document.addEventListener('touchstart', onStart, { passive: true });
	document.addEventListener('touchmove', onMove, { passive: true });
	document.addEventListener('touchend', onEnd);
	document.addEventListener('touchcancel', onCancel);
	return () => {
		alive = false;
		document.removeEventListener('touchstart', onStart);
		document.removeEventListener('touchmove', onMove);
		document.removeEventListener('touchend', onEnd);
		document.removeEventListener('touchcancel', onCancel);
		unmount();
	};
}
