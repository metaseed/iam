// Replaces `@angular/cdk/layout` (BreakpointObserver): a media query as a signal.
import { state, type State, type ReadableSignal } from '@std-ui/core';

const cache = new Map<string, State<boolean>>();

/** `true` while `query` matches; reactive. One shared listener per distinct query. */
export function mediaQuery(query: string): ReadableSignal<boolean> {
	let s = cache.get(query);
	if (!s) {
		const mql = typeof window.matchMedia === 'function' ? window.matchMedia(query) : undefined; // no matchMedia (tests): never matches
		s = state(mql?.matches ?? false);
		const sig = s;
		mql?.addEventListener('change', (e) => sig.set(e.matches));
		cache.set(query, s);
	}
	return s;
}

/** Same breakpoints as Angular CDK's `Breakpoints.XSmall`/`Small`... where IAM used them. Shared signals, read with `.get()`. */
export const isHandset: ReadableSignal<boolean> = mediaQuery('(max-width: 599.98px)');
export const isDark: ReadableSignal<boolean> = mediaQuery('(prefers-color-scheme: dark)');
