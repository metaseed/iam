// State of the doc tree (port of `DocTreeDataService`): the sub page structure of a root doc, read lazily. A node is a
// doc meta from the store; its children are the ids in `meta.subPage`. Metas are read when a node is first expanded.
// No UI here, so it is unit tested with a fake store cache.
import { computed, state } from '@std-ui/core';
import type { DocContent, DocMeta } from '../cache/model.ts';
import { metaForText } from '../markdown/meta-for-text.ts';
import { setSubPagesInText } from '../markdown/subpage-text.ts';
import type { DocStore } from '../store/doc-store.ts';
import type { StoreCache } from '../store/store-cache.ts';

export interface DocTreeDeps {
	store: DocStore;
	storeCache: Pick<StoreCache, 'readMeta'> & Partial<Pick<StoreCache, 'readContent' | 'update'>>;
	rootId: number;
}

export function createDocTree({ store, storeCache, rootId }: DocTreeDeps) {
	const error = state<unknown>(undefined);
	const loading = state(false);
	/** Ids whose read failed, so a node is not asked for again and again. */
	const failed = new Set<number>();
	const failedCount = state(0); // read by `childrenLoaded`, so a failed read updates the view

	async function ensure(ids: readonly number[]): Promise<void> {
		const missing = ids.filter((id) => !store.metas.peekHasKey(id) && !failed.has(id));
		if (!missing.length) return;
		loading.set(true);
		await Promise.all(
			missing.map(async (id) => {
				try {
					for await (const _ of storeCache.readMeta(id));
				} catch (e) {
					failed.add(id);
					failedCount.update((n) => n + 1);
					error.set(e);
				}
			}),
		);
		loading.set(false);
	}

	/** Tracked: the meta of a node, undefined until it is read. */
	const meta = (id: number): DocMeta | undefined => store.metas.getByKey(id);
	/** Edited child lists (parent id -> ids), not saved yet. */
	const pending = state<ReadonlyMap<number, readonly number[]>>(new Map());
	const stored = (id: number): readonly number[] => (meta(id)?.subPage ?? []).map(Number);
	/**
	 * The first level is owned elsewhere (the editor draft of the page this tree is embedded in): its saved list is read from
	 * there, and `save` hands the edited list back to it. Until then it is a pending edit like any other, so a move from the first
	 * level into a child is one change that is saved (or discarded) as a whole.
	 */
	let rootControl: { get: () => readonly number[]; set: (ids: readonly number[]) => void | Promise<void> } | undefined;
	const base = (id: number): readonly number[] => (id === rootId && rootControl ? rootControl.get() : stored(id));
	const childIds = (id: number): readonly number[] => pending.get().get(id) ?? base(id);
	const setList = (parent: number, ids: readonly number[]): void => {
		const old = base(parent);
		const same = ids.length === old.length && ids.every((n, i) => n === old[i]);
		pending.update((m) => { const next = new Map(m); if (same) next.delete(parent); else next.set(parent, ids); return next; });
	};
	/** `target` is `from` itself or below it: a doc must not become a child of one of its own descendants. */
	const reaches = (from: number, target: number, seen = new Set<number>()): boolean => {
		if (from === target) return true;
		if (seen.has(from)) return false;
		seen.add(from);
		return childIds(from).some((c) => reaches(c, target, seen));
	};
	let saving = false; // a save is running: a second one would write the same docs twice
	/** The newest value an async generator yields; undefined when it yields nothing (the store already had that version). */
	const last = async <T>(gen: AsyncGenerator<T>): Promise<T | undefined> => { let v: T | undefined; for await (const x of gen) v = x; return v; };

	/** The id may be added under the parent: not already there, not the parent itself, not one of its ancestors. */
	const canAdd = (parent: number, child: number): boolean => !childIds(parent).includes(child) && !reaches(child, parent);

	/**
	 * Puts `child` into the list of `to` at `index` (end when omitted), taking it out of `from` first. With `from === to` it is a
	 * reorder (the index counts in the list as it is now). False when it may not go there: into itself or below itself.
	 */
	async function place(from: number, to: number, child: number, index?: number): Promise<boolean> {
		if (child === to) return false;
		if (from === to) {
			const list = childIds(from);
			const old = list.indexOf(child);
			if (old < 0) return false;
			const rest = list.filter((n) => n !== child);
			const at = index === undefined ? rest.length : Math.min(Math.max(index > old ? index - 1 : index, 0), rest.length);
			setList(from, [...rest.slice(0, at), child, ...rest.slice(at)]);
			return true;
		}
		if (!canAdd(to, child)) return false;
		setList(from, childIds(from).filter((n) => n !== child));
		const target = childIds(to);
		const at = index === undefined ? target.length : Math.min(Math.max(index, 0), target.length);
		setList(to, [...target.slice(0, at), child, ...target.slice(at)]);
		await ensure([child]);
		return true;
	}

	/** Commits the child list `ids` into the text of `parent`. */
	async function writeParent(parent: number, ids: readonly number[]): Promise<void> {
		const { readContent, update } = storeCache;
		const m = store.metas.getByKey(parent);
		if (!m) throw new Error(`Doc ${parent} has no meta.`);
		// readContent yields nothing when the store already has the current version: then that one is the text to change
		const content: DocContent | undefined = (await last(readContent!.call(storeCache, parent, m.format))) ?? store.getContent(parent);
		if (!content) throw new Error(`Doc ${parent} has no text.`);
		// the text is the truth: write the exact list into it (a diff against the meta missed ids the meta had and the text had not, and reorders)
		const text = setSubPagesInText(content.content, ids);
		await update!.call(storeCache, { ...metaForText(m, text), subPage: [...ids] }, { ...content, content: text }, 'edit sub pages', true);
	}

	return {
		rootId,
		/** Hands the root list to its owner (see `rootControl`); call before `load`. */
		controlRoot: (control: typeof rootControl): void => { rootControl = control; },
		error,
		loading,
		meta,
		childIds,
		/** Parents with edits that are not saved. */
		dirty: computed(() => pending.get().size > 0),
		/** How many docs have edits that are not saved (each is one commit). */
		changed: computed(() => pending.get().size),
		canAdd,

		/** Lists `child` under `parent` (kept until `save`). */
		async add(parent: number, child: number): Promise<void> {
			if (!childIds(parent).includes(child)) setList(parent, [...childIds(parent), child]);
			await ensure([child]);
		},

		/** Takes `child` out of the list of `parent` (the doc itself stays). */
		remove: (parent: number, child: number): void => setList(parent, childIds(parent).filter((n) => n !== child)),

		/** Moves `child` from one parent to another, as the last child (saved together with the rest). False when it may not go there. */
		move: (from: number, to: number, child: number): Promise<boolean> => place(from, to, child),
		place,

		/** Forgets the unsaved edits. */
		discard: (): void => pending.set(new Map()),

		/** Writes each edited parent (one commit each); a parent that fails stays pending. Returns the failures. */
		async save(): Promise<{ parent: number; error: unknown }[]> {
			if (!storeCache.readContent || !storeCache.update) throw new Error('This tree cannot be saved.');
			if (saving) return [];
			saving = true;
			const failures: { parent: number; error: unknown }[] = [];
			try {
				// docs first; the first level (owned by the page) goes last: saving it re-renders the page, which may replace this tree
				const edits = [...pending.peek()];
				const isRootEdit = ([parent]: readonly [number, readonly number[]]) => parent === rootId && !!rootControl;
				const inOrder = [...edits.filter((e) => !isRootEdit(e)), ...edits.filter(isRootEdit)];
				for (const [parent, ids] of inOrder) {
					try {
						if (parent === rootId && rootControl) await rootControl.set(ids);
						else await writeParent(parent, ids);
						// an edit made while this ran is a newer list: it stays pending
						pending.update((p) => { if (p.get(parent) !== ids) return p; const next = new Map(p); next.delete(parent); return next; });
					} catch (error) {
						failures.push({ parent, error });
					}
				}
			} finally {
				saving = false;
			}
			return failures;
		},

		/** The children of a node are all known (a node without children counts as loaded). Tracked. */
		childrenLoaded: (id: number): boolean => (failedCount.get(), childIds(id)).every((c) => store.metas.hasKey(c) || failed.has(c)),

		/** Reads the root and its children. */
		async load(): Promise<void> {
			await ensure([rootId]);
			await ensure(childIds(rootId));
		},

		/** A node was expanded: read the metas of its children. */
		expand: (id: number): Promise<void> => ensure(childIds(id)),
	};
}

export type DocTree = ReturnType<typeof createDocTree>;