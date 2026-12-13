// The types the tag code shares: what the tag manager can do (`TagManagerActions`) and the docs it lists.
import type { Tag } from '../store/doc-store.ts';

/** A doc that has a tag, as the tag editor lists it. */
export interface TagDoc {
	id: number;
	title: string;
	href: string;
}

/**
 * Everything `<iam-tag-manager>` does with the repository, in one object. A member that is absent turns its feature off
 * (no `editTag`: no editing, no `docsWithTag`: no list of docs, ...). Built by `createTagActions` or wrapped by a page
 * that treats its own doc differently (the editor changes its text instead of saving the doc).
 */
export interface TagManagerActions {
	/** Every tag of the repository. */
	allTags: () => readonly Tag[];
	/** Makes a tag (and in the editor adds it to the doc). */
	addTag?: (name: string, color?: string, description?: string) => void | Promise<void>;
	/** Changes a tag; `newName` renames it. */
	editTag?: (name: string, data: { newName?: string; color: string; description: string }) => Promise<void>;
	deleteTag?: (name: string) => Promise<void>;
	/** The docs that have a tag. */
	docsWithTag?: (name: string) => Promise<TagDoc[]>;
	removeTagFromDoc?: (id: number, name: string) => Promise<void>;
	/** Puts a tag on a doc; returns the doc when it can be shown at once. */
	addDocToTag?: (id: number, name: string) => Promise<TagDoc | void>;
}
