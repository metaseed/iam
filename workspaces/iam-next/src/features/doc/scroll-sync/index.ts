// Scroll sync in the editor page: the preview follows the editor and the other way round, once the user links them with the
// toggle on the divider. Off by default; the choice is remembered on this device. Everything of the feature is in this folder.
import type { IamSplitterScrollSync } from '../../../ui/splitter/index.ts';
import type { Feature } from '../feature.ts';
import { syncScroll } from './scroll-sync.ts';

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
		let linked = read();
		// The toggle sits on the divider of the `<iam-splitter>` that holds both panes.
		const toggle = host.closest('iam-splitter')?.querySelector<IamSplitterScrollSync>('iam-splitter-scroll-sync');
		toggle?.synced.set(linked);
		const onLink = (e: Event): void => {
			linked = (e as CustomEvent<boolean>).detail;
			write(linked);
		};
		toggle?.addEventListener('iam-splitter-scroll-sync', onLink);
		const stop = syncScroll({ view, preview: host, blocks: () => ({ lines: lines(), elements: blocks.elements() }), enabled: () => linked });
		return () => {
			stop();
			toggle?.removeEventListener('iam-splitter-scroll-sync', onLink);
		};
	},
};
