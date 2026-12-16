// App shell: top bar (menu button, title, back/forward, global actions), routed page, reading progress.
// The side menu is <ui-menu> bound to menuItems below, the global buttons in ui/global-actions.ts.
// UI: the in-house layer (`@std-ui/components` tokens and base styles), no Web Awesome here.
import './ui/icons.ts';
import type { MenuItem } from '@std-ui/components';
import '@std-ui/components'; // registers <ui-menu>, <ui-drawer>, ...
import { bind, computed, css, state, t, tag, UIElement } from '@std-ui/core';
import { query } from '@std-ui/ext';
import { createRouter, type StdRouter } from '@std-ui/router'; // also defines <std-router>, <std-outlet> (std-ui's package.json `sideEffects` keeps them in the build)
import { scrollHide } from './lib/scroll-hide.ts';
import { preloadOnIdle, prefetchOnIntent } from './lib/preload.ts';
import { routes } from './routes.ts';
import { nav as routing } from './services/nav.ts';
import { overflowActions, treeOpen, type GlobalActions } from './ui/global-actions.ts';
import './ui/global-actions.ts';

/** URL prefix the app is served under, without the trailing slash. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');


/** Main destinations (Search is not here: it is an icon in the top bar, on every width). */
const NAV: readonly MenuItem[] = [
	{ href: '/home', label: 'Home', icon: 'home' },
	{ href: '/explore', label: 'Explore', icon: 'explore' },
	{ href: '/me', label: 'Me', icon: 'user' },
	{ href: '/message', label: 'Messages', icon: 'message' },
];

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
		/* the menu button swaps its icon (menu / close): the new icon turns in, as on the float button */
		/* the menu starts at the bottom edge of the bar; scrollHide keeps these two variables current (height, and how far the bar is slid out) */
		ui-drawer { --ui-panel-top: max(0px, calc(var(--iam-bar-height, 0px) + var(--iam-bar-offset, 0px))); }
		/* the tree drawer is as wide as its content (expanded sub items), between 20rem and 40rem (never wider than the screen) */
		ui-drawer.tree dialog.ui-panel.end { width: fit-content; min-width: min(85vw, 20rem); max-width: min(95vw, 40rem); }
		ui-drawer.tree dialog.ui-panel.end > div { overflow-x: auto; }
		/* the floating new-doc button of a page would sit on the tree drawer's Save button: it waits while the tree is open */
		:host([data-tree-open]) iam-new-doc-button { display: none; }
		#menu[data-swapped] svg { animation: iam-swap 0.2s ease; }
		@keyframes iam-swap { from { opacity: 0; transform: rotate(-90deg) scale(0.6); } }
		@media (prefers-reduced-motion: reduce) { #menu[data-swapped] svg { animation: none; } }
	`;

	protected override connect(): void {
		this.classList.add('ui-root');
		this.onDisconnect(prefetchOnIntent(this, routes, BASE));
		preloadOnIdle(routes);	}

	@query<StdRouter>('std-router') routerEl!: StdRouter | null;
	@query<HTMLElement>('.top-bar') topBar!: HTMLElement | null;
	@query<GlobalActions>('iam-global-actions') globalEl!: GlobalActions | null;

	/** The current route path (without the base), for the menu's current link. */
	readonly #path = state(location.pathname.slice(BASE.length));

	/** The menu entries: the destinations, then the actions the bar has no room for (it follows the screen width). */
	readonly #menuItems = computed((): readonly MenuItem[] => [
		...NAV,
		...overflowActions(() => this.globalEl).map(({ icon, label, go }): MenuItem => ({ icon, label, go })),
	]);

	/** The side menu is open. */
	readonly #menuOpen = state(false);
	/** The menu button has been used: from then on its icon swap is animated (not on first render). */
	readonly #menuTouched = state(false);

	#toggleMenu(): void {
		this.#menuTouched.set(true);
		this.#menuOpen.update((open) => !open);
	}

	/** There is an earlier entry of this app to go back to (a page opened directly has none). */
	readonly #canBack = state(false);
	/** After going back: there is a later entry to go forward to. */
	readonly #canForward = state(false);

	protected override firstUpdated(): void {
		const nav = window.navigation;
		const sync = (): void => {
			this.#canBack.set(nav.canGoBack);
			this.#canForward.set(nav.canGoForward);
			this.#path.set(location.pathname.slice(BASE.length));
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
		this.effect(() => {
			this.toggleAttribute('data-tree-open', treeOpen.get()); // hides the new-doc button, see the styles
			if (treeOpen.get()) void import('./pages/doc-tree-view.ts'); // the tree element loads on first open (cached after)
		});
	}

	protected override template() {
		return () => {
			return this.#render();
		};
	}

	#render() {
		return t`
			<header class="top-bar">
				<ui-icon-button icon=${this.#menuOpen.get() ? 'close' : 'menu'} label=${this.#menuOpen.get() ? 'Close menu' : 'Open menu'}><button type="button" id="menu" aria-expanded=${String(this.#menuOpen.get())} data-swapped=${this.#menuTouched.get() ? '' : null} @click=${() => this.#toggleMenu()}></button></ui-icon-button>
				<a class="title" href="/home" title="Go to home">IAM</a>
				${this.#canBack.get() ? t`<ui-icon-button icon="back" label="Back"><button type="button" id="back" @click=${() => window.navigation.back()}></button></ui-icon-button>` : null}
				${this.#canForward.get() ? t`<ui-icon-button icon="forward" label="Forward"><button type="button" id="forward" @click=${() => window.navigation.forward()}></button></ui-icon-button>` : null}
				<span class="spacer"></span>
				<iam-global-actions></iam-global-actions>
			</header>

			<ui-drawer placement="start" label="Menu" modeless .isOpen=${bind(this.#menuOpen)}>
				<ui-menu .items=${this.#menuItems} .current=${this.#path} @ui-select=${() => this.#menuOpen.set(false)}></ui-menu>
			</ui-drawer>

			<ui-drawer class="tree" placement="end" label="Doc tree" modeless .isOpen=${bind(treeOpen)}>
				${treeOpen.get() ? t`<iam-doc-tree @click=${(e: Event) => (e.target as Element).closest?.('a') && treeOpen.set(false)}></iam-doc-tree>` : null}
			</ui-drawer>

			<std-router>
				<main><std-outlet></std-outlet></main>
				<ui-reading-progress></ui-reading-progress>
			</std-router>`;
	}
}

