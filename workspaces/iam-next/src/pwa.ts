// Service worker registration and the update prompt. Production builds only (in dev the worker would cache stale modules).
//
// A new worker installs in the background and waits. When one is waiting we show a snackbar "A new version is
// available" with a Reload action; the action tells the worker to take over and the page reloads once it has
// (`controllerchange`). Nothing reloads by itself, so an open editor is never interrupted.
import { Logger } from './lib/logger.ts';
import { snackbar } from './ui/overlay/native-snackbar.ts';

const log = Logger('pwa');

/** Calls `onWaiting` whenever a new worker is installed and waiting (also one that was waiting at registration). */
export function watchUpdates(reg: ServiceWorkerRegistration, onWaiting: (worker: ServiceWorker) => void): void {
	const check = (): void => {
		if (reg.waiting && navigator.serviceWorker.controller) onWaiting(reg.waiting);
	};
	check();
	reg.addEventListener('updatefound', () => {
		const next = reg.installing;
		next?.addEventListener('statechange', () => {
			if (next.state === 'installed') check();
		});
	});
}

/** Asks the waiting worker to activate, then reloads once when it controls the page. */
export function applyUpdate(worker: ServiceWorker, reload: () => void = () => location.reload()): void {
	let done = false;
	navigator.serviceWorker.addEventListener('controllerchange', () => {
		if (done) return;
		done = true;
		reload();
	});
	worker.postMessage({ type: 'SKIP_WAITING' });
}

export async function registerServiceWorker(): Promise<void> {
	if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
	try {
		const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
		watchUpdates(reg, (worker) =>
			snackbar('A new version is available.', { duration: 0, action: { label: 'Reload', run: () => applyUpdate(worker) } }),
		);
		// A long-open tab (a PWA can stay open for days) checks for a new version now and then.
		setInterval(() => void reg.update().catch(() => undefined), 60 * 60 * 1000);
	} catch (e) {
		log.warn('service worker registration failed', e);
	}
}
