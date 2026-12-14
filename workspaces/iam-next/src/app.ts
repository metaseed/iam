// App shell: top bar (menu, title, search, me, theme), side menu, routed page, reading progress.
// UI: the in-house layer (`@std-ui/components` tokens and base styles, native `<dialog>` for the menu), no Web Awesome here.
import { panel, svgIcon, type NavItem } from '@std-ui/components';
import './ui/icons.ts';
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { query } from '@std-ui/ext';
import { createRouter, type StdRouter } from '@std-ui/router'; // also defines <std-router>, <std-outlet> (std-ui's package.json `sideEffects` keeps them in the build)
import { scrollHide } from './lib/scroll-hide.ts';
import { preloadOnIdle, prefetchOnIntent } from './lib/preload.ts';
import { routes } from './routes.ts';
import { nav as routing } from './services/nav.ts';

/** Main destinations: the side menu (Search is also an icon in the top bar). */
export const mainNav: readonly NavItem[] = [
	{ href: '/home', label: 'Home', glyph: '⌂' },
	{ href: '/explore', label: 'Explore', glyph: '◎' },
	{ href: '/search', label: 'Search', glyph: '⌕' },
	{ href: '/me', label: 'Me', glyph: '☺' },
];
const menuNav: readonly NavItem[] = [...mainNav, { href: '/message', label: 'Messages' }, { href: '/ui-lab', label: 'App lab' }];

const MENU_ICON: Record<string, string> = { '/home': 'home', '/explore': 'explore', '/search': 'search', '/me': 'user', '/message': 'message', '/ui-lab': 'flask' };

/** URL prefix the app is served under, without the trailing slash. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');


@tag('iam-app')
export class App extends UIElement {
	static override styles = css`
		:host { display: block; min-height: 100vh; }
		main { display: block; }
		.top-bar {
			position: sticky; top: 0; z-index: 8;
			display: flex; align-items: center; gap: var(--ui-space-2);
			padding: var(--ui-space-1) var(--ui-space-2);
			/* frosted glass: the page shows through; opaque while the pointer or the focus is in the bar */
			background: color-mix(in srgb, var(--ui-surface-2) var(--iam-bar-opacity, 75%), transparent); border-bottom: 1px solid var(--ui-divider);
			-webkit-backdrop-filter: blur(var(--iam-bar-blur, 12px)) saturate(1.4); backdrop-filter: blur(var(--iam-bar-blur, 12px)) saturate(1.4);
			transition: background-color 0.15s;
		}
		.top-bar:hover, .top-bar:has(:focus-visible), :host(:has(.head:hover, .head :focus-visible)) .top-bar { background: var(--ui-surface-2); } /* .head: a page's actions, fixed over the bar */
		@media (prefers-reduced-transparency: reduce) { .top-bar { background: var(--ui-surface-2); -webkit-backdrop-filter: none; backdrop-filter: none; } }
		@media (prefers-reduced-motion: reduce) { .top-bar { transition: none; } }
		.top-bar .spacer { flex: 1; }
		.top-bar .title { font-weight: 500; color: inherit; text-decoration: none; }
	`;

	protected override connect(): void {
		this.classList.add('ui-root');
		this.onDisconnect(prefetchOnIntent(this, routes, BASE));
		preloadOnIdle(routes);
	}

	@query<StdRouter>('std-router') routerEl!: StdRouter | null;
	@query<HTMLElement>('.top-bar') topBar!: HTMLElement | null;

	/** There is an earlier entry of this app to go back to (a page opened directly has none). */
	readonly #canBack = state(false);
	/** After going back: there is a later entry to go forward to. */
	readonly #canForward = state(false);

	protected override firstUpdated(): void {
		const nav = window.navigation;
		const sync = (): void => {
			this.#canBack.set(nav.canGoBack);
			this.#canForward.set(nav.canGoForward);
		};
		sync();
		nav.addEventListener('currententrychange', sync);
		this.onDisconnect(() => nav.removeEventListener('currententrychange', sync));
		// The router element reads its routes when it connects, before a template binding could set them, so the router is built here and handed over.
		const router = createRouter({ routes, base: BASE });
		this.routerEl!.router = router;
		routing.use(router);
		this.onDisconnect(() => routing.use(undefined));
		this.onDisconnect(scrollHide(this.topBar!));
	}

	/** The menu is a side panel built on each open; a click on a link closes it. */
	#openMenu(): void {
		const nav = document.createElement('nav');
		nav.setAttribute('aria-label', 'Menu');
		nav.className = 'menu-nav';
		const path = location.pathname.slice(BASE.length);
		for (const item of menuNav) {
			const a = document.createElement('a');
			a.href = item.href;
			if (path === item.href || path.startsWith(`${item.href}/`)) a.setAttribute('aria-current', 'page');
			const icon = document.createElement('span');
			icon.className = 'menu-icon';
			icon.innerHTML = svgIcon(MENU_ICON[item.href] ?? '');
			const label = document.createElement('span');
			label.textContent = item.label;
			a.append(icon, label);
			nav.append(a);
		}
		const sheet = panel(nav, 'Menu', 'start');
		nav.addEventListener('click', (e) => (e.target as Element).closest('a') && sheet.close());
	}

	protected override template() {
		// The theme toggle is a package element: its icon follows the applied theme.
		return () => t`
			<header class="top-bar">
				<ui-icon-button icon="menu" label="Open menu"><button type="button" id="menu" @click=${() => this.#openMenu()}></button></ui-icon-button>
				<a class="title" href="/home" title="Go to home">IAM</a>
				${this.#canBack.get() ? t`<ui-icon-button icon="back" label="Back"><button type="button" id="back" @click=${() => window.navigation.back()}></button></ui-icon-button>` : null}
				${this.#canForward.get() ? t`<ui-icon-button icon="forward" label="Forward"><button type="button" id="forward" @click=${() => window.navigation.forward()}></button></ui-icon-button>` : null}
				<span class="spacer"></span>
				<ui-icon-button icon="search" label="Search"><a href="/search"></a></ui-icon-button>
				<ui-theme-toggle label="Change theme"></ui-theme-toggle>
			</header>

			<std-router>
				<main><std-outlet></std-outlet></main>
				<ui-reading-progress></ui-reading-progress>
			</std-router>`;
	}
}

