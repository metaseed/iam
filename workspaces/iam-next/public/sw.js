// Service worker: offline app shell. Hand written, no library.
// `__BUILD_ID__` and `__PRECACHE__` are replaced at build time by `scripts/sw-stamp.ts`; that is what makes the file
// differ between builds, so the browser notices a new version. In dev the placeholders stay and the worker is not registered.
//
// - install: cache the shell (entry chunks, css, manifest, icons). It does NOT skip waiting: the page shows an update
//   prompt and sends `{ type: 'SKIP_WAITING' }` when the user agrees, so a running editor is never swapped under the user.
// - navigations: network first (fresh shell when online), cached `index.html` when offline (single page app).
// - hashed files under `assets/`: cache first (the name changes with the content).
// - other same-origin GETs (config.json, icons): stale while revalidate.
// - everything cross-origin (api.github.com, raw.githubusercontent.com) is left alone: the app has its own IndexedDB cache.
const BUILD_ID = '__BUILD_ID__';
const PRECACHE = '__PRECACHE__';
const CACHE = `iam-${BUILD_ID}`;
const SCOPE = self.registration.scope; // ends with "/"
const SHELL = new URL('index.html', SCOPE).href;

const files = Array.isArray(PRECACHE) ? PRECACHE : [];

self.addEventListener('install', (event) => {
	const urls = [SHELL, new URL('manifest.webmanifest', SCOPE).href, ...files.map((f) => new URL(f, SCOPE).href)];
	event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(urls)));
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) if (key.startsWith('iam-') && key !== CACHE) await caches.delete(key);
			await self.clients.claim();
		})(),
	);
});

self.addEventListener('message', (event) => {
	if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
	const req = event.request;
	if (req.method !== 'GET') return;
	const url = new URL(req.url);
	if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;

	if (req.mode === 'navigate') {
		event.respondWith(
			fetch(req).catch(async () => (await caches.match(SHELL)) ?? Response.error()),
		);
		return;
	}
	if (url.pathname.includes('/assets/')) {
		event.respondWith(cacheFirst(req));
		return;
	}
	event.respondWith(staleWhileRevalidate(req, event));
});

async function cacheFirst(req) {
	const hit = await caches.match(req);
	if (hit) return hit;
	const res = await fetch(req);
	if (res.ok) (await caches.open(CACHE)).put(req, res.clone());
	return res;
}

async function staleWhileRevalidate(req, event) {
	const cache = await caches.open(CACHE);
	const hit = await cache.match(req);
	const network = fetch(req)
		.then((res) => {
			if (res.ok) cache.put(req, res.clone());
			return res;
		})
		.catch(() => undefined);
	if (hit) {
		event.waitUntil(network);
		return hit;
	}
	return (await network) ?? Response.error();
}
