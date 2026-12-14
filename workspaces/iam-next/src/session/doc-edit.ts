// The editing logic of one doc, without UI (the `<iam-doc-edit>` page draws it). Replaces the save flow of the old
// editor: typing is kept in the store after a short pause (the store level then writes it to IndexedDB, so a closed
// tab loses nothing), and "Save" pushes the doc to GitHub right away with the change note.
import { computed, state } from '@std-ui/core';
import { changes, store as signalTree } from '@std-ui/ext';
import { metaForText } from '../markdown/meta-for-text.ts';
import type { DocContent, DocMeta } from '../cache/model.ts';
import { NEW_DOC_ID } from '../store/const.ts';
import type { DocStore } from '../store/doc-store.ts';
import type { StoreCache } from '../store/store-cache.ts';

export interface DocEditOptions {
	store: DocStore;
	storeCache: StoreCache;
	/** `NEW_DOC_ID` for a draft made with `storeCache.createDraft()`. */
	id: number;
	/** Pause after the last keystroke before the text goes to the store. Default 1000 ms. */
	stashDelay?: number;
}

export { metaForText };

export function createDocEdit({ store, storeCache, id, stashDelay = 1000 }: DocEditOptions) {
	const isNew = id === NEW_DOC_ID;
	const initial = store.getContent(id);
	if (!initial) throw new Error(`Doc ${id} is not in the store.`);

	// The state of one edit is one tree: its leaves are signals, so a page binds them directly (`form.text`), and
	// `text.changes` says whether the text differs from what is on GitHub.
	const form = signalTree({ text: initial.content, changeNote: '', saving: false, error: undefined as unknown }).with(changes);
	const { text, changeNote, saving, error } = form;
	// A draft starts with the template text but nothing is on GitHub: the saved baseline is empty.
	if (isNew) {
		text.changes.reset('');
		text.set(initial.content);
	}
	/** Text that is in the store (or, for a draft, the starting text). */
	const stashed = state(initial.content);

	/** Marks `value` as what is on GitHub now, keeping whatever was typed while the save ran. */
	const markSaved = (value: string): void => {
		const typed = text.peek();
		text.changes.reset(value);
		if (typed !== value) text.set(typed);
	};
	let timer: ReturnType<typeof setTimeout> | undefined;
	let disposed = false;

	const currentContent = (): DocContent => ({ ...(store.getContent(id) ?? initial), content: text.peek() });

	/** Puts the text in the store now (existing docs: marks it dirty so it reaches IndexedDB). */
	async function stash(): Promise<void> {
		clearTimeout(timer);
		timer = undefined;
		const value = text.peek();
		if (value === stashed.peek()) return;
		stashed.set(value);
		if (isNew) {
			store.contents.upsert(currentContent());
			return;
		}
		const old = store.getMeta(id);
		if (!old) return;
		await storeCache.update(metaForText(old, value), currentContent(), changeNote.peek() || 'edit');
	}

	return {
		text,
		changeNote,
		saving,
		error,
		isNew,
		/** Differs from what is on GitHub (new docs: from the starting text). */
		unsaved: text.changes.dirty,
		/** Typed but not yet in the store (the pause before `stash` has not run out). */
		pending: computed(() => text.get() !== stashed.get()),
		/**
		 * What a leave prompt should guard: a draft that was typed in (nothing is kept for it). An existing doc is
		 * stashed when the page goes away, so it only asks when that failed before (`error` is set).
		 */
		needsGuard: computed(() => (isNew ? text.get() !== initial.content && text.changes.dirty.get() : error.get() !== undefined && text.get() !== stashed.get())),

		/** The text changed (it may have been set through a binding): it goes to the store after `stashDelay`. */
		touch(): void {
			if (disposed || text.peek() === stashed.peek()) return;
			clearTimeout(timer);
			timer = setTimeout(() => void stash().catch((e) => error.set(e)), stashDelay);
		},

		/** Sets the text, then `touch()`. */
		edit(value: string): void {
			text.set(value);
			this.touch();
		},

		stash,

		/** Saves to GitHub now. A draft is created (returns the new id), an existing doc is updated (same id). */
		async save(): Promise<number | undefined> {
			if (saving.peek()) return undefined;
			saving.set(true);
			error.set(undefined);
			clearTimeout(timer);
			try {
				const value = text.peek();
				if (isNew) {
					const doc = await storeCache.create(value, 'md');
					stashed.set(value);
					markSaved(value);
					return doc.meta.id;
				}
				const old = store.getMeta(id);
				if (!old) throw new Error(`Doc ${id} has no meta.`);
				await storeCache.update(metaForText(old, value), currentContent(), changeNote.peek() || 'edit', true);
				stashed.set(value);
				markSaved(value);
				changeNote.set('');
				return id;
			} catch (e) {
				error.set(e);
				return undefined;
			} finally {
				saving.set(false);
			}
		},

		/** Page left: keeps typed text (existing docs) and stops the timer. */
		async dispose(): Promise<void> {
			disposed = true;
			if (!isNew) await stash().catch((e) => error.set(e));
			clearTimeout(timer);
		},
	};
}

export type DocEdit = ReturnType<typeof createDocEdit>;
