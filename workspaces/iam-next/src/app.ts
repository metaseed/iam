// App shell: top bar (menu, title, search, me, theme), side menu, routed page, reading progress.
// UI: the in-house layer (`ui/tokens.css`, `ui/base.css`, native `<dialog>` for the menu), no Web Awesome here.
import './ui/reading-progress.ts';
import './ui/buttons/iam-icon-button.ts';
import { css, t, tag, UIElement } from '@std-ui/core';
import { query } from '@std-ui/ext';
import { createRouter, type StdRouter } from '@std-ui/router'; // also defines <std-router>, <std-outlet> (std-ui's package.json `sideEffects` keeps them in the build)
import { scrollHide } from './lib/scroll-hide.ts';
import { preloadOnIdle, prefetchOnIntent } from './lib/preload.ts';
import { routes } from './routes.ts';
import { svgIcon } from './ui/icons.ts';
import { panel } from './ui/overlay/native-dialog.ts';
import type { NavItem } from './ui/nav/bottom-nav.ts';
import { setTheme, theme } from './ui/theme.ts';

/** Main destinations: the side menu (Search is also an icon in the top bar). */
export const mainNav: readonly NavItem[] = [
	{ href: '/home', label: 'Home', glyph: '⌂' },
	{ href: '/explore', label: 'Explore', glyph: '◎' },
	{ href: '/search', label: 'Search', glyph: '⌕' },
	{ href: '/me', label: 'Me', glyph: '☺' },
];
const menuNav: readonly NavItem[] = [...mainNav, { href: '/message', label: 'Messages' }, { href: '/ui-lab', label: 'UI lab' }];

const MENU_ICON: Record<string, string> = { '/home': 'home', '/explore': 'explore', '/search': 'search', '/me': 'user', '/message': 'message', '/ui-lab': 'flask' };

/** URL prefix the app is served under, without the trailing slash. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

const NEXT_THEME = { light: 'dark', dark: 'light' } as const;
const THEME_ICON = { light: 'sun', dark: 'moon' } as const;

@tag('iam-app')
export class App extends UIElement {
	static override styles = css`
		:host { display: block; min-height: 100vh; }
		main { display: block; }
		.top-bar {
			position: sticky; top: 0; z-index: 8;
			display: flex; align-items: center; gap: var(--iam-space-2);
			padding: var(--iam-space-1) var(--iam-space-2);
			background: var(--iam-surface-2); border-bottom: 1px solid var(--iam-divider);
		}
		.top-bar .spacer { flex: 1; }
		.top-bar .title { font-weight: 500; color: inherit; text-decoration: none; }
	`;

	protected override connect(): void {
		this.classList.add('iam-ui');
		this.#stop = prefetchOnIntent(this, routes, BASE);
		preloadOnIdle(routes);
	}
	#stop?: () => void;

	protected override disconnect(): void {
		this.#stop?.();
		this.#stopHide?.();
	}
	#stopHide?: () => void;

	@query<StdRouter>('std-router') routerEl!: StdRouter | null;
	@query<HTMLElement>('.top-bar') topBar!: HTMLElement | null;

	protected override firstUpdated(): void {
		// The router element reads its routes when it connects, before a template binding could set them, so the router is built here and handed over.
		this.routerEl!.router = createRouter({ routes, base: BASE });
		this.#stopHide = scrollHide(this.topBar!);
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
		// Icon follows the applied theme (system preference until the user toggles); a toggle pins the opposite one.
		return () => this.#view(theme.get());
	}

	#view(choice: 'light' | 'dark') {
		return t`
			<header class="top-bar">
				<iam-icon-button icon="menu" label="Open menu"><button type="button" id="menu" @click=${() => this.#openMenu()}></button></iam-icon-button>
				<a class="title" href="/home" title="Go to home">IAM</a>
				<span class="spacer"></span>
				<iam-icon-button icon="search" label="Search"><a href="/search"></a></iam-icon-button>
				<iam-icon-button icon=${THEME_ICON[choice]} label=${`Theme: ${choice}. Change theme`}><button type="button" id="theme" @click=${() => setTheme(NEXT_THEME[choice])}></button></iam-icon-button>
			</header>

			<std-router>
				<main><std-outlet></std-outlet></main>
				<iam-reading-progress></iam-reading-progress>
			</std-router>`;
	}
}
