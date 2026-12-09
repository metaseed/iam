import { describe, expect, it } from 'vitest';
import { cacheDbName } from './caches.ts';
import { addSource, normalizeConfig, readDefaultSource, readSources, removeSource, replaceSource, resolveSources, sourceKey, withRepoOverride, writeDefaultSource, writeSources, type AppConfig } from './config.ts';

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

describe('normalizeConfig', () => {
	it('puts the entry marked isDefault first, otherwise keeps the first one', () => {
		const c = normalizeConfig({ hotkeys: {}, storage: { sources: [{ userName: 'a', repoName: 'x' }, { dataSource: 'github', userName: 'b', repoName: 'y', branch: 'dev', isDefault: true }] } });
		expect(c.storage.github).toEqual({ userName: 'b', dataRepoName: 'y', branch: 'dev' });
		expect(c.storage.sources?.map(sourceKey)).toEqual(['b/y', 'a/x']);
		const d = normalizeConfig({ hotkeys: {}, storage: { sources: [{ userName: 'a', repoName: 'x' }, { userName: 'b', repoName: 'y' }] } });
		expect(d.storage.github).toEqual({ userName: 'a', dataRepoName: 'x' });
	});
	it('ignores other kinds of data source and incomplete entries', () => {
		const c = normalizeConfig({ hotkeys: {}, storage: { sources: [{ dataSource: 'gitlab', userName: 'a', repoName: 'x' }, { userName: 'a', repoName: ' ' }, { userName: 'b', repoName: 'y' }] } });
		expect(c.storage.sources?.map(sourceKey)).toEqual(['b/y']);
	});
	it('rejects a config without a usable source', () => {
		expect(() => normalizeConfig({ hotkeys: {} })).toThrow(/sources/);
		expect(() => normalizeConfig({ hotkeys: {}, storage: { sources: [] } })).toThrow(/sources/);
	});
	it('merges the file sources, the override on the default, and the browser ones without duplicates', () => {
		const c = normalizeConfig({ hotkeys: {}, storage: { sources: [{ userName: 'metasong', repoName: 'iam-data' }, { userName: 'alice', repoName: 'notes' }] } });
		const over = withRepoOverride(c, { dataRepoName: 'iam-test' });
		expect(resolveSources(over, [{ userName: 'ALICE', dataRepoName: 'notes' }, { userName: 'bob', dataRepoName: 'z' }]).map(sourceKey)).toEqual(['metasong/iam-test', 'alice/notes', 'bob/z']);
	});
});

describe('default source chosen in the browser', () => {
	const c = normalizeConfig({ hotkeys: {}, storage: { sources: [{ userName: 'metasong', repoName: 'iam-data', isDefault: true }, { userName: 'alice', repoName: 'notes' }] } });
	const extra = [{ userName: 'bob', dataRepoName: 'z' }];
	it('moves the chosen source to the front', () => {
		expect(resolveSources(c, extra, 'bob/z').map(sourceKey)).toEqual(['bob/z', 'metasong/iam-data', 'alice/notes']);
		expect(resolveSources(c, extra, 'Alice/Notes').map(sourceKey)).toEqual(['alice/notes', 'metasong/iam-data', 'bob/z']);
	});
	it('ignores a choice that does not exist any more', () => {
		expect(resolveSources(c, extra, 'gone/x').map(sourceKey)).toEqual(['metasong/iam-data', 'alice/notes', 'bob/z']);
	});
	it('stores and clears the choice', () => {
		const m = new Map<string, string>();
		const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
		writeDefaultSource('Bob/Z', s);
		expect(readDefaultSource(s)).toBe('bob/z');
		writeDefaultSource(undefined, s);
		expect(readDefaultSource(s)).toBeUndefined();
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
	it('replaces a source in place', () => {
		const list = [{ userName: 'a', dataRepoName: 'x' }, { userName: 'b', dataRepoName: 'y' }, { userName: 'c', dataRepoName: 'z' }];
		expect(replaceSource(list, 'b/y', { userName: 'b', dataRepoName: 'y2', branch: 'dev' }).map(sourceKey)).toEqual(['a/x', 'b/y2', 'c/z']);
		expect(replaceSource(list, 'a/x', { userName: 'c', dataRepoName: 'z' })).toBe(list); // would duplicate
		expect(replaceSource(list, 'a/x', { userName: '', dataRepoName: 'q' })).toBe(list); // incomplete
		expect(replaceSource(list, 'a/x', { userName: 'a', dataRepoName: 'x', branch: 'dev' })).toEqual([{ userName: 'a', dataRepoName: 'x', branch: 'dev' }, list[1], list[2]]);
	});
	it('stores a list and removes it when empty', () => {
		const s = memory();
		writeSources([{ userName: 'a', dataRepoName: 'b' }], s);
		expect(readSources(s)).toEqual([{ userName: 'a', dataRepoName: 'b' }]);
		writeSources([], s);
		expect(readSources(s)).toEqual([]);
	});
});
