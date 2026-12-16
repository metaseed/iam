// What only the editor can do to the doc it has open: changes that rewrite the text being edited.
// A `ReadSession` has none (`session.actions` is undefined); an `EditSession` has all of them.
import type { MergedSearch } from '../search/merged-search.ts';
import type { TagManagerActions } from '../tags/types.ts';

export interface EditActions {
	/** Adds a doc to the sub pages (rewrites the head meta of the text). */
	addSubPage: (id: number) => void;
	/** Removes a doc from the sub pages list (the doc itself stays). */
	removeSubPage: (id: number) => void;
	/** Saves the doc being edited to GitHub now (what the page's Save does); the id when it worked, undefined when it did not. */
	saveDoc: () => Promise<number | undefined>;
	/** What the tag manager may do (list, add, edit, delete tags, the docs that have them). */
	tags: TagManagerActions;
	/** Removes a tag from the list. */
	removeTag: (name: string) => void;
	/** The search the add-subpage popup shows. */
	docSearch: () => MergedSearch;
}
