import { describe, expect, it } from 'vitest';
import type { DocMeta } from '../cache/model.ts';
import { DocStore } from '../store/doc-store.ts';
import { createDocList } from './doc-list.ts';

const meta = (id: number, day: number, extra: Partial<DocMeta> = {}): DocMeta => ({
	id, title: `doc ${id}`, createDate: new Date(2026, 0, day), updateDate: new Date(2026, 0, day), summary: '', imageData: '',
	format: 'md', isDeleted: false, ...extra,
});

/** A fake store cache: pages of metas by call, each applied to the store like the real one does. */
function fake(store: DocStore, pages: DocMeta[][], calls: unknown[][] = []) {
	let i = 0;
	return {
		calls,
		async *readBulkMeta(key: number | undefined, below = true) {
			calls.push([key, below]);
			const page = pages[i++] ?? [];
			store.metas.upsertMany(page);
			const ids = page.map((m) => m.id);
			if (ids.length) {
				store.idRangeLow.set(Math.min(store.idRangeLow.peek() ?? Infinity, ...ids));
				store.idRangeHigh.set(Math.max(store.idRangeHigh.peek() ?? 0, ...ids));
			}
			yield page;
		},
		async delete(id: number) { store.delete(id); },
	};
}

describe('doc list', () => {
	it('lists the loaded docs newest first and skips deleted ones', async () => {
		const store = new DocStore();
		const list = createDocList({ store, storeCache: fake(store, [[meta(1, 1), meta(3, 3), meta(2, 2, { isDeleted: true })]]) });
		await list.load();
		expect(list.loaded.get()).toBe(true);
		expect(list.docs.get().map((d) => d.id)).toEqual([3, 1]);
	});

	it('loads an older page below the lowest id, and stops when a page brings nothing new', async () => {
		const store = new DocStore();
		const cache = fake(store, [[meta(10, 10), meta(9, 9)], [meta(8, 8)], []]);
		const list = createDocList({ store, storeCache: cache });
		await list.load();
		await list.more();
		expect(cache.calls[1]).toEqual([9, true]);
		expect(list.docs.get().map((d) => d.id)).toEqual([10, 9, 8]);
		expect(list.exhausted.get()).toBe(false);
		await list.more();
		expect(list.exhausted.get()).toBe(true);
		await list.more(); // no further read once exhausted
		expect(cache.calls).toHaveLength(3);
	});

	it('is exhausted at id 1 without another read, and `more` before the first load does nothing', async () => {
		const store = new DocStore();
		const cache = fake(store, [[meta(2, 2), meta(1, 1)]]);
		const list = createDocList({ store, storeCache: cache });
		await list.more();
		expect(cache.calls).toHaveLength(0);
		await list.load();
		await list.more();
		expect(list.exhausted.get()).toBe(true);
		expect(cache.calls).toHaveLength(1);
	});

	it('refresh reads the first page again; a failed read keeps the list and sets the error', async () => {
		const store = new DocStore();
		const cache = fake(store, [[meta(5, 5)]]);
		const list = createDocList({ store, storeCache: cache });
		await list.load();
		cache.readBulkMeta = async function* () { throw new Error('offline'); } as never;
		await list.refresh();
		expect((list.error.get() as Error).message).toBe('offline');
		expect(list.docs.get().map((d) => d.id)).toEqual([5]);
		expect(list.loading.get()).toBe(false);
	});

	it('remove deletes through the cache and the doc leaves the list', async () => {
		const store = new DocStore();
		const list = createDocList({ store, storeCache: fake(store, [[meta(1, 1), meta(2, 2)]]) });
		await list.load();
		await list.remove(2);
		expect(list.docs.get().map((d) => d.id)).toEqual([1]);
	});
});
