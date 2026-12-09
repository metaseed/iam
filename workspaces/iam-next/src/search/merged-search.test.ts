import { describe, expect, it } from 'vitest';
import { state } from '@std-ui/core';
import { createMergedSearch } from './merged-search.ts';
import type { Search } from './search-state.ts';
import type { SearchItem } from './search.ts';

const item = (id: number, score: number): SearchItem => ({ id, score, title: `doc ${id}`, textMatches: [], sources: ['store'] });

function fake(items: SearchItem[], opts: { error?: unknown; searched?: boolean } = {}) {
	const calls: string[] = [];
	const search = {
		results: state(items),
		searching: state(false),
		searched: state(opts.searched ?? true),
		error: state<unknown>(opts.error),
		text: (q: string) => { calls.push(`text:${q}`); return Promise.resolve(); },
		tag: (n: string) => { calls.push(`tag:${n}`); return Promise.resolve(); },
		refreshLocal: () => { calls.push('refresh'); },
	} as unknown as Search;
	return { search, calls };
}

describe('createMergedSearch', () => {
	it('merges the results of all sources, best score first, each hit with its source', () => {
		const a = fake([item(1, 0.4), item(2, 0.9)]);
		const b = fake([item(1, 0.7)]);
		const merged = createMergedSearch([{ key: 'u/a', search: a.search }, { key: 'u/b', search: b.search }]);
		expect(merged.results.get().map((h) => `${h.src}#${h.item.id}`)).toEqual(['u/a#2', 'u/b#1', 'u/a#1']);
	});

	it('is searched only when every source is, and reports the first error', () => {
		const a = fake([], { searched: true });
		const b = fake([], { searched: false, error: new Error('boom') });
		const merged = createMergedSearch([{ key: 'u/a', search: a.search }, { key: 'u/b', search: b.search }]);
		expect(merged.searched.get()).toBe(false);
		expect((merged.error.get() as Error).message).toBe('boom');
	});

	it('sends text, tag and refresh to every source', async () => {
		const a = fake([]);
		const b = fake([]);
		const merged = createMergedSearch([{ key: 'u/a', search: a.search }, { key: 'u/b', search: b.search }]);
		await merged.text('x');
		await merged.tag('t');
		merged.refreshLocal();
		expect(a.calls).toEqual(['text:x', 'tag:t', 'refresh']);
		expect(b.calls).toEqual(['text:x', 'tag:t', 'refresh']);
	});
});
