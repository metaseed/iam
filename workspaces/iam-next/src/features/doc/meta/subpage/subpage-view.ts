// How the sub pages are shown: as cards or as the tree of this page. One choice for the whole app, so it stays when the
// page switches between view and edit mode (the widget is built again then) and from one doc to the next.
import { state } from '@std-ui/core';

export type SubpageLayout = 'cards' | 'tree';

const KEY = 'iam.subpage.view';

const read = (): SubpageLayout => {
	try { return localStorage.getItem(KEY) === 'tree' ? 'tree' : 'cards'; } catch { return 'cards'; }
};

const current = state<SubpageLayout>(read());

/** The layout; tracked, so a template that reads it updates when it changes. */
export const subpageLayout = (): SubpageLayout => current.get();

/** Changes the layout everywhere and remembers it for the next visit (storage may be unavailable: then it lasts for the session). */
export function setSubpageLayout(layout: SubpageLayout): void {
	current.set(layout);
	try { localStorage.setItem(KEY, layout); } catch { /* storage unavailable */ }
}
