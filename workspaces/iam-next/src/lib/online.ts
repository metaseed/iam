// `navigator.onLine` as a signal (the browser's best guess: `false` is reliable, `true` only means "a network exists").
import { state, type ReadableSignal } from '@std-ui/core';

let online: ReturnType<typeof state<boolean>> | undefined;

export function isOnline(): ReadableSignal<boolean> {
	if (!online) {
		const s = (online = state(navigator.onLine));
		window.addEventListener('online', () => s.set(true));
		window.addEventListener('offline', () => s.set(false));
	}
	return online;
}
