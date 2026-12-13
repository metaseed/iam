// The route table (replaces `app-routing.module.ts`). Pages are loaded lazily; `meta.preload` pages are fetched when
// the browser is idle (replaces `SelectivePreloadingStrategy`), and every page is fetched early when a link to it is
// hovered or focused (see `lib/preload.ts`). `keepAlive` replaces `CustomRouteReuseStrategy` for home.
import type { RouteDef } from '@std-ui/router';
const pages: RouteDef[] = [
	{ path: '/', redirect: '/home' },
	{
		path: '/home',
		element: 'iam-home',
		title: 'Home - iam',
		keepAlive: true,
		lazy: () => import('./pages/home.ts'),
	},
	{
		path: '/doc',
		element: 'iam-doc-view',
		title: 'iam',
		meta: { preload: true },
		lazy: () => import('./pages/doc-view.ts'),
	},
	{ path: '/edit', element: 'iam-doc-edit', title: 'Edit - iam', lazy: () => import('./pages/doc-edit-view.ts') },
	{ path: '/explore', element: 'iam-explore', title: 'Explore - iam', lazy: () => import('./pages/explore.ts') },
	{ path: '/message', element: 'iam-message', title: 'Messages - iam', lazy: () => import('./pages/message.ts') },
	{ path: '/search', element: 'iam-search', title: 'Search - iam', keepAlive: true, lazy: () => import('./pages/search.ts') },
	{ path: '/me', element: 'iam-me', title: 'Me - iam', lazy: () => import('./pages/me.ts') },
	{ path: '/ui-lab', element: 'iam-ui-lab', title: 'App lab - iam', lazy: () => import('./pages/ui-lab.ts') },
	{ path: '*', element: 'iam-not-found', title: 'Not found - iam', lazy: () => import('./pages/not-found.ts') },
];

// A failed page load shows std-ui's built-in `<std-route-error>` (stack in dev, a generic message in production).
export const routes: RouteDef[] = pages;
