import { describe, expect, it, vi } from 'vitest';
import type { Http } from '../lib/http.ts';
import { Repository } from './repository.ts';

describe('searchIssuesByLabel', () => {
	const call = async (label: string, page?: number) => {
		const get = vi.fn(async () => ({ total_count: 0, incomplete_results: false, items: [] }));
		await new Repository('metasong', 'iam-data', { get } as unknown as Http).searchIssuesByLabel(label, page);
		return (get.mock.calls[0] as unknown[]) as [string, { params: Record<string, unknown> }];
	};

	it('asks the search endpoint for open issues of the repo with the quoted label', async () => {
		const [url, { params }] = await call('markdown', 2);
		expect(url).toBe('/search/issues');
		expect(params).toEqual({ q: 'repo:metasong/iam-data state:open is:issue label:"markdown"', per_page: 100, page: 2, sort: 'updated' });
	});

	it('keeps spaces together and escapes quotes in the label', async () => {
		expect((await call('my tag')) [1].params.q).toContain('label:"my tag"');
		expect((await call('say "hi"'))[1].params.q).toContain('label:"say \\"hi\\""');
	});
});
