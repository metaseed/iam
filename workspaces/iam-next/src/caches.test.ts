import { describe, expect, it } from 'vitest';
import { cacheDbName } from './caches.ts';
import { addSource, readSources, removeSource, resolveSources, sourceKey, writeSources, type AppConfig } from './config.ts';

const base = { userName: 'metasong', dataRepoName: 'iam-data' };
const config: AppConfig = { hotkeys: {}, storage: { github: base } };

function memory(initial?: string) {
	const m = new Map<string, string>(initial === undefined ? [] : [['iam.github.sources', initial]]);
	return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}

describe('cacheDbName', () => {
	it('keeps the original database for the repository of config.json (letter case ignored)', () => {
		expect(cacheDbName(base, base)).toBe('iam_db_cache');
		expect(cacheDbName(base, { userName: 'MetaSong', dataRepoName: 'IAM-data' })).toBe('iam_db_cache');
	});
	it('uses another database per other repository', () => {
		expect(cacheDbName(base, { userName: 'metasong', dataRepoName: 'iam-test' })).toBe('iam_db_cache:metasong/iam-test');
		expect(cacheDbName(base, { userName: 'alice', dataRepoName: 'iam-data' })).toBe('iam_db_cache:alice/iam-data');
	});
});

describe('sources', () => {
	it('names a source by lower-case user/repo', () => {
		expect(sourceKey({ userName: 'MetaSong', dataRepoName: 'IAM-Data' })).toBe('metasong/iam-data');
	});
	it('puts the configured repository first and drops duplicates', () => {
		const list = resolveSources(config, [{ userName: 'alice', dataRepoName: 'notes' }, { userName: 'METASONG', dataRepoName: 'iam-data' }]);
		expect(list.map(sourceKey)).toEqual(['metasong/iam-data', 'alice/notes']);
	});
	it('reads only valid stored entries and survives garbage', () => {
		expect(readSources(memory('[{"userName":" a ","dataRepoName":"b","branch":"dev"},{"userName":"x"},5,null]'))).toEqual([{ userName: 'a', dataRepoName: 'b', branch: 'dev' }]);
		expect(readSources(memory('nope'))).toEqual([]);
		expect(readSources(memory('{"a":1}'))).toEqual([]);
		expect(readSources(memory())).toEqual([]);
	});
	it('adds a source once and removes it by key', () => {
		const a = addSource([], { userName: ' alice ', dataRepoName: 'notes', branch: ' ' });
		expect(a).toEqual([{ userName: 'alice', dataRepoName: 'notes' }]);
		expect(addSource(a, { userName: 'ALICE', dataRepoName: 'Notes' })).toBe(a);
		expect(addSource(a, { userName: 'bob' })).toBe(a);
		expect(removeSource(a, 'Alice/Notes')).toEqual([]);
	});
	it('stores a list and removes it when empty', () => {
		const s = memory();
		writeSources([{ userName: 'a', dataRepoName: 'b' }], s);
		expect(readSources(s)).toEqual([{ userName: 'a', dataRepoName: 'b' }]);
		writeSources([], s);
		expect(readSources(s)).toEqual([]);
	});
});
