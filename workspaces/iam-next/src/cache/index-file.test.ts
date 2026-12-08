import { describe, expect, it } from 'vitest';
import { buildIndex, parseManifest, parseShard, shardFileName, shardOf, shardStart } from './index-file.ts';
import type { DocMeta } from './model.ts';

const meta = (id: number, extra: Partial<DocMeta> = {}): DocMeta => ({
	id,
	title: `T${id}`,
	summary: 's',
	imageData: '',
	format: 'md',
	isDeleted: false,
	createDate: new Date('2020-01-01T00:00:00Z'),
	updateDate: new Date('2021-02-03T04:05:06Z'),
	...extra,
});

describe('shard arithmetic', () => {
	it('puts ids 1-100 in shard 0, 101-200 in shard 1', () => {
		expect([1, 100, 101, 200, 201].map((id) => shardOf(id))).toEqual([0, 0, 1, 1, 2]);
		expect([shardStart(0), shardStart(1)]).toEqual([1, 101]);
		expect(shardFileName(3)).toBe('index-3.json');
		expect(shardOf(5, 4)).toBe(1);
	});
});

describe('buildIndex', () => {
	const { manifest, shards } = buildIndex([meta(1), meta(250, { tag: ['a'], subPage: [1] }), meta(130, { isDeleted: true }), meta(5)], [{ name: 'a', color: 'ff0000', description: 'd', id: 9 }]);

	it('writes a manifest with the shard count and the labels (no github ids)', () => {
		expect(manifest).toMatchObject({ version: 1, shardSize: 100, shards: 3, labels: [{ name: 'a', color: 'ff0000', description: 'd' }] });
		expect(manifest.labels[0]).not.toHaveProperty('id');
	});
	it('puts each doc in its shard, newest first, and keeps empty shards so every file exists', () => {
		expect([...shards.keys()]).toEqual([0, 1, 2]);
		expect(shards.get(0)!.docs.map((d) => d.id)).toEqual([5, 1]);
		expect(shards.get(1)!.docs.map((d) => d.id)).toEqual([130]);
		expect(shards.get(2)!.docs.map((d) => d.id)).toEqual([250]);
	});
	it('has no shards for no docs', () => {
		expect(buildIndex([], []).manifest.shards).toBe(0);
	});
});

describe('parse', () => {
	const { manifest, shards } = buildIndex([meta(3, { tag: ['a'], subPage: [1] }), meta(2, { isDeleted: true })], []);

	it('round trips a shard (dates back to Date)', () => {
		const docs = parseShard(JSON.stringify(shards.get(0)), 0)!;
		expect(docs.map((d) => d.id)).toEqual([3, 2]);
		expect(docs[0]).toEqual(meta(3, { tag: ['a'], subPage: [1] }));
		expect(docs[1]!.isDeleted).toBe(true);
	});
	it('round trips the manifest', () => {
		expect(parseManifest(JSON.stringify(manifest))).toMatchObject({ shardSize: 100, shards: 1, labels: [] });
	});
	it('rejects what is not usable', () => {
		expect(parseManifest('not json')).toBeUndefined();
		expect(parseManifest('{"version":2,"shardSize":100,"shards":1}')).toBeUndefined(); // a version this code does not know
		expect(parseManifest('{"version":1,"shardSize":0,"shards":1}')).toBeUndefined();
		expect(parseShard('{"version":1}')).toBeUndefined();
		expect(parseShard(JSON.stringify(shards.get(0)), 1)).toBeUndefined(); // shard 0 served as shard 1
		expect(parseShard('null')).toBeUndefined();
	});
	it('skips broken entries and keeps the rest', () => {
		const text = JSON.stringify({ version: 1, shard: 0, docs: [{ id: 'x', title: 't' }, { id: 5, title: 'ok', createDate: '2020-01-01', updateDate: '2020-01-02' }] });
		expect(parseShard(text, 0)!.map((m) => m.id)).toEqual([5]);
	});
});
