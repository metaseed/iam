// <iam-global-actions>: the buttons that are on every page, at the right end of the app's top bar: doc tree, tags, search, theme.
//
// It owns what belongs to them: opening the tree and tags panels (and showing the button of the open one as pressed), the
// active mark on Search, hiding tree and tags on handsets, isHandset (the menu offers them then, through `openTree` / `openTags`),
// and publishing `--iam-bar-end` (how far the group reaches from the right edge) for <iam-page-actions>.
import { isHandset, panel } from '@std-ui/components';
import { css, state, t, tag, UIElement } from '@std-ui/core';
import './icons.ts';
import { openTagsDialog } from '../tags/tag-dialog.ts';

/** URL prefix the app is served under, without the trailing slash. */
const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/** A button that opens a panel: in the bar on wide screens, in the menu on handsets. */
export interface PanelAction {
	readonly id: 'tree' | 'tags';
	readonly icon: string;
	readonly label: string;
	readonly run: (host: GlobalActions) => void;
}

const PANEL_ACTIONS: readonly PanelAction[] = [
	{ id: 'tree', icon: 'tree', label: 'Doc tree', run: (host) => host.openTree() },
	{ id: 'tags', icon: 'tag', label: 'Tags', run: (host) => host.openTags() },
];

/** The actions the bar does not show right now (narrow screen), for the menu to offer instead. */
export function overflowActions(host: () => GlobalActions | null): readonly (PanelAction & { go(): void })[] {
	if (!isHandset.get()) return [];
	return PANEL_ACTIONS.map((a) => ({ ...a, go: () => { const el = host(); if (el) a.run(el); } }));
}

@tag('iam-global-actions')
export class GlobalActions extends UIElement {
	static override styles = css`
		:host { display: flex; align-items: center; gap: var(--ui-space-2); }
		/* the current destination, or the panel that is open */
		ui-icon-button > [aria-current], ui-icon-button > [aria-pressed='true'] { background: color-mix(in srgb, currentColor 18%, transparent); border-radius: 50%; }
	`;

	/** The current route path (without the base): the button of the current page shows as active. */
	readonly #path = state(location.pathname.slice(BASE.length));
	/** Which panel is open (its button shows pressed) until it closes. */
	readonly #open = state<'tree' | 'tags' | null>(null);

	protected override connect(): void {
		const nav = window.navigation;
		const sync = (): void => this.#path.set(location.pathname.slice(BASE.length));
		nav.addEventListener('currententrychange', sync);
		this.onDisconnect(() => nav.removeEventListener('currententrychange', sync));
	}

	protected override firstUpdated(): void {
		// Publish how far the group reaches, so page actions sit left of it without knowing how many buttons there are.
		const publish = (): void => {
			const reach = document.documentElement.clientWidth - this.getBoundingClientRect().left;
			document.documentElement.style.setProperty('--iam-bar-end', `calc(${Math.round(reach)}px + var(--ui-space-2))`);
		};
		const ro = new ResizeObserver(publish);
		ro.observe(this);
		addEventListener('resize', publish);
		publish();
		this.onDisconnect(() => { ro.disconnect(); removeEventListener('resize', publish); });
	}

	/** The doc tree is a side panel (loaded on first use); a click on a link closes it. */
	openTree(): void {
		void import('../pages/doc-tree-view.ts').then(() => {
			const tree = document.createElement('iam-doc-tree');
			const sheet = panel(tree, 'Doc tree', 'end');
			this.#track('tree', sheet);
			tree.addEventListener('click', (e) => (e.target as Element).closest?.('a') && sheet.close());
		});
	}

	openTags(): void {
		void openTagsDialog().then((sheet) => this.#track('tags', sheet));
	}

	#track(name: 'tree' | 'tags', sheet: { closed: Promise<void> }): void {
		this.#open.set(name);
		void sheet.closed.then(() => { if (this.#open.peek() === name) this.#open.set(null); });
	}

	protected override template() {
		// The theme toggle is a package element: its icon follows the applied theme.
		return () => t`
			${isHandset.get() ? null : PANEL_ACTIONS.map((a) => t`<ui-icon-button icon=${a.icon} label=${a.label}><button type="button" id=${a.id} aria-pressed=${this.#open.get() === a.id ? 'true' : 'false'} @click=${() => a.run(this)}></button></ui-icon-button>`)}
			<ui-icon-button icon="search" label="Search"><a href="/search" aria-current=${this.#path.get().startsWith('/search') ? 'page' : null}></a></ui-icon-button>
			<ui-theme-toggle label="Change theme"></ui-theme-toggle>`;
	}
}
