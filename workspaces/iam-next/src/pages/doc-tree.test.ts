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

	it('edits child lists until saved, and refuses cycles', async () => {
		const { tree } = setup({ 1: meta(1, [2]), 2: meta(2, [4]), 3: meta(3), 4: meta(4) });
		await tree.load();
		await tree.expand(2);
		expect(tree.canAdd(1, 2)).toBe(false); // already there
		expect(tree.canAdd(4, 1)).toBe(false); // 1 is an ancestor of 4
		expect(tree.canAdd(1, 3)).toBe(true);
		await tree.add(1, 3);
		tree.remove(2, 4);
		expect(tree.childIds(1)).toEqual([2, 3]);
		expect(tree.childIds(2)).toEqual([]);
		expect(tree.dirty.peek()).toBe(true);
		tree.discard();
		expect(tree.childIds(1)).toEqual([2]);
		expect(tree.dirty.peek()).toBe(false);
	});

	it('save writes the changed parents and clears the edits', async () => {
		const metas = { 1: meta(1, [2]), 2: meta(2) };
		const { store, readMeta } = setup(metas);
		const readContent = vi.fn(async function* (id: number) { yield { id, format: 'md', content: '# doc\n---\nsubPage: [2]\n---\n' } as never; });
		const update = vi.fn(async (..._a: unknown[]) => ({}) as never);
		const tree = createDocTree({ store, storeCache: { readMeta, readContent, update } as never, rootId: 1 });
		await tree.load();
		tree.remove(1, 2);
		expect(await tree.save()).toEqual([]);
		expect((update.mock.calls[0]![1] as { content: string }).content).toContain('subPage: []');
		expect(tree.dirty.peek()).toBe(false);
	});
	it('moves a child between parents, but not into itself or below itself', async () => {
		const { tree } = setup({ 1: meta(1, [2, 3]), 2: meta(2, [4]), 3: meta(3), 4: meta(4) });
		await tree.load();
		await tree.expand(2);
		expect(await tree.move(1, 4, 2)).toBe(false); // 4 is below 2
		expect(await tree.move(2, 3, 4)).toBe(true);
		expect(tree.childIds(2)).toEqual([]);
		expect(tree.childIds(3)).toEqual([4]);
	});
	it('places a child at an index: reorder among siblings, or insert into another parent', async () => {
		const { tree } = setup({ 1: meta(1, [2, 3, 4]), 2: meta(2, [5]), 3: meta(3), 4: meta(4), 5: meta(5) });
		await tree.load();
		await tree.expand(2);
		expect(await tree.place(1, 1, 4, 0)).toBe(true); // 4 before 2
		expect(tree.childIds(1)).toEqual([4, 2, 3]);
		expect(await tree.place(1, 1, 4, 3)).toBe(true); // 4 after 3 (the end)
		expect(tree.childIds(1)).toEqual([2, 3, 4]);
		expect(await tree.place(1, 1, 2, 2)).toBe(true); // 2 between 3 and 4
		expect(tree.childIds(1)).toEqual([3, 2, 4]);
		expect(await tree.place(2, 1, 5, 1)).toBe(true); // 5 becomes a child of 1, after 3
		expect(tree.childIds(1)).toEqual([3, 5, 2, 4]);
		expect(tree.childIds(2)).toEqual([]);
		expect(await tree.place(1, 5, 1, 0)).toBe(false); // 1 is above 5
		tree.discard();
		expect(tree.childIds(1)).toEqual([2, 3, 4]);
	});
	it('save uses the stored text when reading yields nothing (the store already has that version)', async () => {
		const { store, readMeta } = setup({ 1: meta(1, [2]), 2: meta(2) });
		store.contents.upsert({ id: 1, format: 'md', content: '# doc\n---\nsubPage: [2]\n---\n', sha: 's' } as never);
		const readContent = vi.fn(async function* (_id: number) { /* nothing new */ });
		const update = vi.fn(async (..._a: unknown[]) => ({}) as never);
		const tree = createDocTree({ store, storeCache: { readMeta, readContent, update } as never, rootId: 1 });
		await tree.load();
		tree.remove(1, 2);
		expect(await tree.save()).toEqual([]);
		expect((update.mock.calls[0]![1] as { content: string }).content).toContain('subPage: []');
	});
	it('an edit made while a save runs stays pending, and a second save is ignored', async () => {
		const { store, readMeta } = setup({ 1: meta(1, [2, 3]), 2: meta(2), 3: meta(3) });
		store.contents.upsert({ id: 1, format: 'md', content: '# doc\n---\nsubPage: [2, 3]\n---\n', sha: 's' } as never);
		const holder: { tree?: ReturnType<typeof createDocTree> } = {};
		const second: unknown[] = [];
		const update = vi.fn(async (..._a: unknown[]) => {
			holder.tree!.remove(1, 3); // the user edits again while the commit is in flight
			second.push(await holder.tree!.save()); // and a second save is asked for
			return {} as never;
		});
		const readContent = vi.fn(async function* (_id: number) { /* nothing new */ });
		const tree = createDocTree({ store, storeCache: { readMeta, readContent, update } as never, rootId: 1 });
		holder.tree = tree;
		await tree.load();
		tree.remove(1, 2);
		expect(await tree.save()).toEqual([]);
		expect(second).toEqual([[]]);
		expect(update).toHaveBeenCalledTimes(1);
		expect(tree.dirty.peek()).toBe(true); // the later edit (3 removed too) is not lost
		expect(tree.childIds(1)).toEqual([]);
	});});
