// Scroll sync in the editor page: the preview follows the editor and the other way round, once the user links them with the
// toggle on the divider. Off by default; the choice is remembered on this device. Everything of the feature is in this folder.
import type { UiSplitterScrollSync } from '@std-ui/components';
import type { Feature } from '../feature.ts';
import { scrollMapping } from './scroll-sync.ts';

const KEY = 'iam.editor.linkedScroll';

const read = (): boolean => {
	try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
};
const write = (on: boolean): void => {
	try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage unavailable: just not remembered */ }
};

export const scrollSync: Feature = {
	name: 'scroll-sync',
	editor: ({ host, view, blocks, lines }) => {
		// The toggle sits on the divider of the `<ui-splitter>` that holds both panes; while it is on it links the scrolling.
		const toggle = host.closest('ui-splitter')?.querySelector<UiSplitterScrollSync>('ui-splitter-scroll-sync');
		const onLink = (e: Event): void => write((e as CustomEvent<boolean>).detail);
		toggle?.addEventListener('ui-splitter-scroll-sync', onLink);
		if (toggle) {
			toggle.link = () => scrollMapping({ view, preview: host, blocks: () => ({ lines: lines(), elements: blocks.elements() }) });
			toggle.synced.set(read()); // after `link`, so the first link already uses it
		}
		return () => {
			if (toggle) toggle.link = undefined;
			toggle?.removeEventListener('ui-splitter-scroll-sync', onLink);
		};
	},
};