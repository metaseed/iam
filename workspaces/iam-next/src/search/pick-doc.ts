// Opens a modal with the doc search (same box and results as the search page) and calls `onPick` with the doc the user
// chooses; the modal closes then. Shared by everything that needs "find a doc": add a sub page, add a doc to a tag.
import { modal } from '@std-ui/components';
import { t } from '@std-ui/core';
import type { MergedSearch } from './merged-search.ts';
import './doc-search.ts';

export function pickDoc(search: MergedSearch | undefined, title: string, onPick: (id: number) => void): void {
	// `scroll`: the list scrolls, not the dialog
	const sheet = modal(t`<iam-doc-search scroll style="min-width: min(36rem, 85vw)" .search=${search} .pick=${({ item }: { item: { id: number } }) => {
		onPick(item.id);
		sheet.close();
	}}></iam-doc-search>`, title);
}