import { describe, expect, it } from 'vitest';
import { diffIndex, hasDrift } from './index-drift.ts';
import type { IndexEntry, IndexShard } from './index-file.ts';

const entry = (id: number, extra: Partial<IndexEntry> = {}): IndexEntry =>
	({ id, title: `Doc ${id}`, createDate: '2026-01-01T00:00:00.000Z', updateDate: '2026-01-02T00:00:00.000Z', ...extra }) as IndexEntry;
const shards = (...docs: IndexEntry[]): Map<number, IndexShard> => new Map([[0, { version: 1, shard: 0, docs }]]);
const side = (s: Map<number, IndexShard>, labels = [{ name: 'a', color: 'fff' }]) => ({ shards: s, labels });

describe('diffIndex', () => {
	it('finds nothing when both sides match', () => {
		const d = diffIndex(side(shards(entry(2), entry(1))), side(shards(entry(2), entry(1))));
		expect(hasDrift(d)).toBe(false);
	});

	it('reports missing, extra and changed docs, newest first', () => {
		const d = diffIndex(
			side(shards(entry(3), entry(2, { title: 'New title' }), entry(1))),
			side(shards(entry(2), entry(1), entry(9))),
		);
		expect(d.docs).toEqual([
			{ id: 9, kind: 'extra' },
			{ id: 3, kind: 'missing' },
			{ id: 2, kind: 'changed', fields: ['title'] },
		]);
	});

	it('reports a label colour change and a missing shard', () => {
		const expected = { shards: new Map([...shards(entry(1)), [1, { version: 1 as const, shard: 1, docs: [entry(101)] }]]), labels: [{ name: 'a', color: '000' }] };
		const d = diffIndex(expected, side(shards(entry(1))));
		expect(d.labels).toEqual(['a']);
		expect(d.missingShards).toEqual([1]);
		expect(d.docs).toEqual([{ id: 101, kind: 'missing' }]);
	});
});
