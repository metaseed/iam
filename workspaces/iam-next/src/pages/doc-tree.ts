// State of the doc tree (port of `DocTreeDataService`): the sub page structure of a root doc, read lazily. A node is a
// doc meta from the store; its children are the ids in `meta.subPage`. Metas are read when a node is first expanded.
// No UI here, so it is unit tested with a fake store cache.
import { state } from '@std-ui/core';
import type { DocMeta } from '../cache/model.ts';
import type { DocStore } from '../store/doc-store.ts';
import type { StoreCache } from '../store/store-cache.ts';

export interface DocTreeDeps {
	store: DocStore;
	storeCache: Pick<StoreCache, 'readMeta'>;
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
	const childIds = (id: number): readonly number[] => (meta(id)?.subPage ?? []).map(Number);

	return {
		rootId,
		error,
		loading,
		meta,
		childIds,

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
