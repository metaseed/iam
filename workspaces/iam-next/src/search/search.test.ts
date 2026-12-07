import { describe, expect, it, vi } from 'vitest';
import type { SearchHit } from '../cache/github-cache.ts';
import type { DocMeta } from '../cache/model.ts';
import { DocStore } from '../store/doc-store.ts';
import { createSearch } from './search-state.ts';
import { fragmentsFor, fromGithub, mergeResults, searchLocal, type SearchItem } from './search.ts';

const meta = (id: number, title: string, extra: Partial<DocMeta> = {}): DocMeta => ({
	id, title, createDate: new Date(0), updateDate: new Date(0), summary: '', imageData: '', format: 'md', isDeleted: false, ...extra,
});
const item = (id: number, extra: Partial<SearchItem> = {}): SearchItem => ({ id, score: 0.5, title: `t${id}`, textMatches: [], sources: ['store'], ...extra });

describe('fragmentsFor', () => {
	const text = 'x'.repeat(100) + 'needle' + 'y'.repeat(100) + 'needle' + 'z'.repeat(5);

	it('cuts the text around a match with a margin, indices inside the fragment', () => {
		const [f] = fragmentsFor(text, [[100, 105]]);
		expect(f!.fragment).toBe('x'.repeat(30) + 'needle' + 'y'.repeat(30));
		expect(f!.matches).toEqual([{ text: 'needle', indices: [30, 36] }]);
	});

	it('joins close matches into one fragment and splits far ones', () => {
		expect(fragmentsFor('abc abc abc', [[0, 2], [4, 6], [8, 10]])).toHaveLength(1);
		const parts = fragmentsFor(text, [[100, 105], [206, 211]]);
		expect(parts).toHaveLength(2);
		expect(parts[1]!.fragment.endsWith('zzzzz')).toBe(true);
	});

	it('no matches, no fragments', () => {
		expect(fragmentsFor('abc', [])).toEqual([]);
	});
});

describe('searchLocal', () => {
	const docs = [
		{ meta: meta(1, 'Git basics'), content: { content: 'how to commit and push' } },
		{ meta: meta(2, 'Cooking'), content: { content: 'a long text. '.repeat(30) + 'the secret ingredient is saffron' } },
		{ meta: meta(3, 'Deleted git doc', { isDeleted: true }), content: { content: 'git' } },
	];

	it('finds by title, ranks the better match first, and skips deleted docs', () => {
		const r = searchLocal(docs, 'git');
		expect(r.map((x) => x.id)).toEqual([1]);
		expect(r[0]!.score).toBeGreaterThan(0);
		expect(r[0]!.sources).toEqual(['store']);
	});

	it('finds a word far into the content (the old default options missed these) and returns a fragment', () => {
		const r = searchLocal(docs, 'saffron');
		expect(r.map((x) => x.id)).toEqual([2]);
		expect(r[0]!.textMatches[0]!.fragment).toContain('saffron');
	});

	it('an empty query finds nothing', () => {
		expect(searchLocal(docs, '  ')).toEqual([]);
	});
});

describe('merge', () => {
	it('gives one entry per doc: best score, fragments of both once, both sources, first title', () => {
		const frag = { fragment: 'same', matches: [{ text: 's', indices: [0, 1] as [number, number] }] };
		const a = item(1, { score: 0.4, title: '', textMatches: [frag], sources: ['store'] });
		const b = item(1, { score: 0.9, title: 'Net title', textMatches: [frag, { fragment: 'other', matches: [] }], sources: ['netFile'] });
		const merged = mergeResults([a, item(2)], [b, item(3)]);
		expect(merged.map((x) => x.id)).toEqual([1, 2, 3]);
		expect(merged[0]).toMatchObject({ score: 0.9, title: 'Net title', sources: ['store', 'netFile'] });
		expect(merged[0]!.textMatches.map((m) => m.fragment)).toEqual(['same', 'other']);
		expect(a.textMatches).toHaveLength(1); // inputs are not changed
	});

	it('reads GitHub hits and drops text matches without a fragment', () => {
		const hits = [{ id: 5, score: 1, title: 'x', source: 'netIssue', text_matches: [{ fragment: 'f', matches: [{ text: 'f', indices: [0, 1] }] }, { object_type: 'Issue' }] }] as unknown as SearchHit[];
		expect(fromGithub(hits)[0]!.textMatches).toHaveLength(1);
	});
});

describe('search state', () => {
	function setup() {
		const store = new DocStore();
		store.metas.upsertMany([meta(1, 'Git basics', { tag: ['vcs'] }), meta(2, 'Cooking')]);
		store.contents.upsert({ id: 2, content: 'saffron risotto', sha: 's', format: 'md', isDeleted: false });
		const github = { search: vi.fn(async (): Promise<SearchHit[]> => []), docsWithTag: vi.fn(async () => [meta(9, 'Remote tagged', { tag: ['vcs'] })]) };
		return { store, github, search: createSearch({ store, github }) };
	}

	it('shows the local hits first, then merges GitHub in; a file hit without a title gets it from the store', async () => {
		const { github, search } = setup();
		let release!: (h: SearchHit[]) => void;
		github.search.mockImplementationOnce(() => new Promise((r) => (release = r)));
		const done = search.text('saffron');
		expect(search.results.get().map((r) => r.id)).toEqual([2]);
		expect(search.searching.get()).toBe(true);
		release([{ id: 1, score: 0.8, title: '', source: 'netFile' }, { id: 7, score: 0.2, title: 'Net only', source: 'netIssue' }]);
		await done;
		expect(search.results.get().map((r) => [r.id, r.title])).toEqual([[2, 'Cooking'], [1, 'Git basics'], [7, 'Net only']]);
		expect(search.searching.get()).toBe(false);
		expect(search.searched.get()).toBe(true);
	});

	it('a GitHub failure keeps the local hits and sets the error', async () => {
		const { github, search } = setup();
		github.search.mockRejectedValueOnce(new Error('rate limit'));
		await search.text('saffron');
		expect(search.results.get().map((r) => r.id)).toEqual([2]);
		expect((search.error.get() as Error).message).toBe('rate limit');
		expect(search.searched.get()).toBe(true);
	});

	it('only the latest search wins; an empty query clears', async () => {
		const { github, search } = setup();
		let release!: (h: SearchHit[]) => void;
		github.search.mockImplementationOnce(() => new Promise((r) => (release = r)));
		const old = search.text('saffron');
		await search.text('git'); // second search resolves first
		release([{ id: 7, score: 1, title: 'late', source: 'netIssue' }]);
		await old;
		expect(search.results.get().map((r) => r.id)).not.toContain(7);
		await search.text('');
		expect(search.results.get()).toEqual([]);
		expect(search.searched.get()).toBe(false);
	});

	it('refreshLocal redoes the local part when more docs reach the store, keeping the GitHub hits', async () => {
		const { store, github, search } = setup();
		github.search.mockResolvedValueOnce([{ id: 7, score: 0.2, title: 'Net only', source: 'netIssue' }]);
		await search.text('cooking');
		expect(search.results.get().map((r) => r.id)).toEqual([2, 7]);
		store.metas.upsert(meta(5, 'More cooking'));
		search.refreshLocal();
		expect(search.results.get().map((r) => r.id).sort()).toEqual([2, 5, 7]);
	});

	it('tag search lists the known docs with the tag, then GitHub ones', async () => {
		const { github, search } = setup();
		await search.tag('vcs');
		expect(github.docsWithTag).toHaveBeenCalledWith('vcs');
		expect(search.results.get().map((r) => r.id)).toEqual([1, 9]);
	});
});
