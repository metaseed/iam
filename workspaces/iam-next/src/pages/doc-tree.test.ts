import { effect } from '@std-ui/core';
import { describe, expect, it, vi } from 'vitest';
import type { DocMeta } from '../cache/model.ts';
import { DocStore } from '../store/doc-store.ts';
import { createDocTree } from './doc-tree.ts';

const meta = (id: number, subPage?: number[]): DocMeta => ({
	id, title: `doc ${id}`, createDate: new Date(0), updateDate: new Date(0), summary: '', imageData: '', format: 'md', isDeleted: false, subPage,
});

function setup(metas: Record<number, DocMeta>) {
	const store = new DocStore();
	const readMeta = vi.fn(async function* (id: number) {
		if (!metas[id]) throw new Error(`no doc ${id}`);
		store.metas.upsert(metas[id]!);
		yield metas[id]!;
	});
	return { store, readMeta, tree: createDocTree({ store, storeCache: { readMeta }, rootId: 1 }) };
}

describe('doc tree', () => {
	it('loads the root and its children, but not the grandchildren', async () => {
		const { tree, readMeta } = setup({ 1: meta(1, [2, 3]), 2: meta(2, [4]), 3: meta(3), 4: meta(4) });
		await tree.load();
		expect(readMeta.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]);
		expect(tree.meta(2)?.title).toBe('doc 2');
		expect(tree.childrenLoaded(1)).toBe(true);
		expect(tree.childrenLoaded(2)).toBe(false); // 4 is not read yet
		expect(tree.childrenLoaded(3)).toBe(true); // no children
	});

	it('expanding a node reads its children once', async () => {
		const { tree, readMeta } = setup({ 1: meta(1, [2]), 2: meta(2, [4]), 4: meta(4) });
		await tree.load();
		await tree.expand(2);
		await tree.expand(2);
		expect(readMeta.mock.calls.map((c) => c[0])).toEqual([1, 2, 4]);
		expect(tree.childrenLoaded(2)).toBe(true);
	});

	it('childrenLoaded is tracked: a reader re-runs when the children arrive', async () => {
		const { tree } = setup({ 1: meta(1, [2]), 2: meta(2, [4]), 4: meta(4) });
		await tree.load();
		const seen: boolean[] = [];
		const stop = effect(() => void seen.push(tree.childrenLoaded(2)));
		await tree.expand(2);
		stop();
		expect(seen).toEqual([false, true]);
	});

	it('a missing doc is asked for once, counts as loaded, and sets the error', async () => {
		const { tree, readMeta } = setup({ 1: meta(1, [2, 9]), 2: meta(2) });
		await tree.load();
		await tree.expand(1);
		expect(readMeta.mock.calls.filter((c) => c[0] === 9)).toHaveLength(1);
		expect(tree.childrenLoaded(1)).toBe(true);
		expect((tree.error.get() as Error).message).toBe('no doc 9');
		expect(tree.loading.get()).toBe(false);
	});

	it('sub page ids that came as strings from a doc head still work', async () => {
		const { tree } = setup({ 1: meta(1, ['2'] as unknown as number[]), 2: meta(2) });
		await tree.load();
		expect(tree.childIds(1)).toEqual([2]);
		expect(tree.childrenLoaded(1)).toBe(true);
	});
});
