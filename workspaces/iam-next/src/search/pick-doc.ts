// Opens a modal with the doc search (same box and results as the search page) and calls `onPick` with the doc the user
// chooses; the modal closes then. Shared by everything that needs "find a doc": add a sub page, add a doc to a tag.
import { modal } from '../ui/overlay/native-dialog.ts';
import type { MergedSearch } from './merged-search.ts';
import './doc-search.ts';
import type { DocSearch } from './doc-search.ts';

export function pickDoc(search: MergedSearch | undefined, title: string, onPick: (id: number) => void): void {
	const box = document.createElement('iam-doc-search') as DocSearch;
	box.toggleAttribute('scroll', true); // the list scrolls, not the dialog
	box.style.minWidth = 'min(36rem, 85vw)';
	box.search.set(search);
	const sheet = modal(box, title);
	box.pick.set(({ item }) => {
		onPick(item.id);
		sheet.close();
	});
}
