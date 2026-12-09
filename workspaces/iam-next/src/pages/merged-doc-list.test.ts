import { describe, expect, it } from 'vitest';
import type { DocMeta } from '../cache/model.ts';
import { DocStore } from '../store/doc-store.ts';
import { createDocList } from './doc-list.ts';
import { createMergedDocList, docRef } from './merged-doc-list.ts';

const meta = (id: number, day: number): DocMeta => ({
	id, title: `doc ${id}`, createDate: new Date(2026, 0, day), updateDate: new Date(2026, 0, day), summary: '', imageData: '',
	format: 'md', isDeleted: false,
});

function source(key: string, page: DocMeta[], fail = false) {
	const store = new DocStore();
	const deleted: number[] = [];
	const list = createDocList({
		store,
		storeCache: {
			async *readBulkMeta() {
				if (fail) throw new Error('boom');
				store.metas.upsertMany(page);
				if (page.length) { store.idRangeLow.set(Math.min(...page.map((m) => m.id))); store.idRangeHigh.set(Math.max(...page.map((m) => m.id))); }
				yield page;
			},
			async delete(id: number) { deleted.push(id); store.delete(id); },
		},
	});
	return { key, list, deleted };
}

describe('merged doc list', () => {
	it('merges the docs of all sources, newest update first, each named by its source', async () => {
		const a = source('me/a', [meta(1, 1), meta(2, 5)]);
		const b = source('me/b', [meta(1, 3), meta(2, 9)]);
		const merged = createMergedDocList([a, b]);
		await merged.load();
		expect(merged.docs.get().map((d) => docRef(d.src, d.meta.id))).toEqual(['me/b#2', 'me/a#2', 'me/b#1', 'me/a#1']);
		expect(merged.loaded.get()).toBe(true);
	});

	it('keeps the docs of the sources that work when one fails', async () => {
		const ok = source('me/a', [meta(1, 1)]);
		const bad = source('me/b', [], true);
		const merged = createMergedDocList([ok, bad]);
		await merged.load();
		expect(merged.docs.get().map((d) => d.src)).toEqual(['me/a']);
		expect(merged.failed.get()).toEqual(['me/b']);
		expect(merged.error.get()).toBeInstanceOf(Error);
		expect(merged.loading.get()).toBe(false);
	});

	it('deletes in the source of the doc and rejects an unknown source', async () => {
		const a = source('me/a', [meta(1, 1)]);
		const b = source('me/b', [meta(1, 2)]);
		const merged = createMergedDocList([a, b]);
		await merged.load();
		await merged.remove('me/b', 1);
		expect(b.deleted).toEqual([1]);
		expect(a.deleted).toEqual([]);
		await expect(merged.remove('x/y', 1)).rejects.toThrow(/Unknown/);
	});
});
