import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signIn, signOut } from '../github/auth.ts';
import { HttpError } from '../lib/http.ts';
import type { Issue, Label } from '../github/issues.ts';
import type { Repository } from '../github/repository.ts';
import { deserializeMeta, getFirstPicture, getSummary, getTitle, issueToDocMeta, metaFromContent, parseDocumentName, sanitizeTitle } from './doc-meta.ts';
import { GithubCache, pagesFor } from './github-cache.ts';
import { buildIndex, shardFileName } from './index-file.ts';
import type { DocMeta } from './model.ts';

const err = (status: number) => new HttpError(status, 'x', 'u', undefined, new Headers());

const issue = (number: number, extra: Partial<Issue> = {}): Issue => ({
	id: number, number, state: 'open', title: `t${number}`, body: null, labels: [],
	closed_at: null, created_at: '2020-01-01T00:00:00Z', updated_at: '2020-01-02T00:00:00Z', ...extra,
});

describe('doc-meta helpers', () => {
	it('extracts title, summary and first picture', () => {
		const md = '# My Title\n\n*short summary*\n\n![a](http://x/p.png =100x)\n';
		expect(getTitle(md)).toBe('My Title');
		expect(getSummary(md)).toBe('short summary');
		expect(getFirstPicture(md)).toBe('http://x/p.png');
		expect(getFirstPicture('![a](http://x/q.png)')).toBe('http://x/q.png');
		expect(getFirstPicture('none')).toBe('');
	});
	it('sanitizes titles and parses names', () => {
		expect(sanitizeTitle('a:b/c?')).toBe('a~b~c~');
		expect(parseDocumentName('My Doc_12.md')).toEqual({ sanitizedTitle: 'My Doc', id: 12, ext: 'md' });
		expect(parseDocumentName('12.md')).toEqual({ sanitizedTitle: '', id: 12, ext: 'md' });
	});
	it('round trips meta through the issue body and prefers issue dates', () => {
		const { meta, metaStr } = metaFromContent(5, '# T\n*s*', 'http://u', 'md', new Date('2020-01-01'), new Date('2020-02-02'));
		expect(deserializeMeta(metaStr)!.title).toBe('T');
		const { meta: back } = issueToDocMeta(issue(5, { body: metaStr, labels: [{ name: 'js' }], closed_at: '2021-01-01T00:00:00Z' }));
		expect(back).toMatchObject({ id: 5, title: 'T', summary: 's', isDeleted: true, tag: ['js'], format: 'md' });
		expect(back.updateDate.toISOString()).toBe('2020-01-02T00:00:00.000Z');
		expect(meta.id).toBe(5);
	});
	it('falls back to defaults without a meta body', () => {
		expect(issueToDocMeta(issue(9)).meta).toMatchObject({ id: 9, format: 'md', isDeleted: false });
	});
});

describe('pagesFor', () => {
	it('picks first, last and neighbouring pages', () => {
		expect(pagesFor(120, 120, true)).toEqual([1]); // first page
		expect(pagesFor(10, 120, true)).toEqual([3]); // last page (120 ids, page size 50)
		expect(pagesFor(60, 120, true)).toEqual([2]); // near floor
		expect(pagesFor(110, 120, false)).toEqual([1]); // first page, not below
		expect(pagesFor(75, 200, true)).toEqual([3, 4]); // far from floor: also next page
		expect(pagesFor(80, 200, false)).toEqual([2, 3]); // near floor and above: previous page too
	});
});

function fakeRepo(over: Record<string, unknown> = {}) {
	const issueApi = { list: vi.fn(), get: vi.fn(), create: vi.fn(), edit: vi.fn() };
	const repo = { issue: issueApi, getContents: vi.fn(), newFile: vi.fn(), newBinaryFile: vi.fn(), updateFile: vi.fn(), getSha: vi.fn(), delFile: vi.fn(), searchIssue: vi.fn(), searchCode: vi.fn(), ...over };
	const cache = new GithubCache(repo as unknown as Repository, { contentUrl: (id, t, f) => `http://app/doc?id=${id}&f=${f}&t=${t}`, useRaw: () => false });
	return { repo, issueApi, cache };
}

describe('GithubCache', () => {
	it('readBulkMeta reads the first page for an initial fetch and reports the id range', async () => {
		const { issueApi, cache } = fakeRepo();
		issueApi.list.mockResolvedValue([issue(30), issue(29), issue(28)]);
		const onIdRange = vi.fn();
		const c = new GithubCache((cache as unknown as { repo: Repository }).repo, { contentUrl: () => '', onIdRange });
		const metas = await c.readBulkMeta(undefined, true);
		expect(metas.map((m) => m.id)).toEqual([30, 29, 28]);
		expect(issueApi.list).toHaveBeenCalledTimes(1);
		expect(issueApi.list).toHaveBeenCalledWith({ state: 'all', page: 1, per_page: 50, sort: 'created' });
		expect(onIdRange).toHaveBeenCalledWith({ high: 30, low: 27 });
	});

	it('readBulkMeta fetches the neighbouring page and removes duplicates', async () => {
		const { issueApi, cache } = fakeRepo();
		const page1 = Array.from({ length: 50 }, (_, i) => issue(200 - i));
		const page3 = Array.from({ length: 50 }, (_, i) => issue(100 - i));
		issueApi.list.mockImplementation(async (o: { page: number }) => (o.page === 1 ? page1 : o.page === 3 ? page3 : [issue(100)]));
		const metas = await cache.readBulkMeta(120, true); // ratio 1.62 -> page 2, near ceiling -> [2, 3]
		const ids = metas.map((m) => m.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(issueApi.list.mock.calls.map((c) => c[0].page)).toEqual([1, 2, 3]);
	});

	it('readBulkMeta returns earlier pages when a later page fails, but throws if nothing was read', async () => {
		const { issueApi, cache } = fakeRepo();
		const page1 = Array.from({ length: 50 }, (_, i) => issue(200 - i));
		issueApi.list.mockImplementation(async (o: { page: number }) => {
			if (o.page === 1) return page1;
			throw err(500);
		});
		const metas = await cache.readBulkMeta(120, true);
		expect(metas).toHaveLength(50);

		const fresh = fakeRepo();
		fresh.issueApi.list.mockRejectedValue(err(500));
		await expect(fresh.cache.readBulkMeta(undefined, true)).rejects.toMatchObject({ status: 500 });
	});

	it('readContent falls back to the issue meta on 404 and honours deletion', async () => {
		const { repo, issueApi, cache } = fakeRepo();
		repo.getContents.mockRejectedValueOnce(err(404));
		issueApi.get.mockResolvedValue(issue(7, { closed_at: '2021-01-01T00:00:00Z' }));
		expect(await cache.readContent(7, 'md')).toMatchObject({ id: 7, isDeleted: true });
	});

	it('readContent retries with title-prefixed then bare paths, then fails', async () => {
		const { repo, issueApi, cache } = fakeRepo();
		repo.getContents.mockRejectedValue(err(404));
		issueApi.get.mockResolvedValue(issue(7, { title: 'a:b' }));
		await expect(cache.readContent(7, 'md')).rejects.toThrow('could not get content');
		expect(repo.getContents.mock.calls.map((c) => c[0])).toEqual(['documents/7.md', 'documents/7.md', 'documents/7']);
	});

	describe('raw reads (no API quota)', () => {
		const raw = (content: string) => ({ content, sha: 'rawsha' });
		const make = (useRaw: boolean) => {
			const { repo, issueApi } = fakeRepo({ getContentsRaw: vi.fn() });
			const cache = new GithubCache(repo as unknown as Repository, { contentUrl: () => 'u', useRaw: () => useRaw });
			return { repo: repo as typeof repo & { getContentsRaw: ReturnType<typeof vi.fn> }, issueApi, cache };
		};

		it('readContent uses only the raw endpoint while signed out', async () => {
			const { repo, cache } = make(true);
			repo.getContentsRaw.mockResolvedValue(raw('# T'));
			expect(await cache.readContent(7, 'md')).toMatchObject({ id: 7, content: '# T', sha: 'rawsha', format: 'md' });
			expect(repo.getContentsRaw).toHaveBeenCalledWith('documents/7.md');
			expect(repo.getContents).not.toHaveBeenCalled();
		});

		it('readContent falls back to raw when the API quota is used up', async () => {
			const { repo, cache } = make(false);
			repo.getContents.mockRejectedValue(err(403));
			repo.getContentsRaw.mockResolvedValue(raw('# T'));
			expect(await cache.readContent(7, 'md')).toMatchObject({ content: '# T' });
		});

		it('readContent on 404 with the quota gone tries the bare name instead of failing on the meta', async () => {
			const { repo, issueApi, cache } = make(true);
			// only the bare file exists; the meta fallback (documents/7.md) is a 404 too
			repo.getContentsRaw.mockImplementation(async (path: string) => {
				if (path === 'documents/7') return raw('# bare');
				throw err(404);
			});
			issueApi.get.mockRejectedValue(err(403));
			expect(await cache.readContent(7, 'md')).toMatchObject({ content: '# bare', format: '' });
			expect(repo.getContentsRaw.mock.calls.map((c) => c[0])).toEqual(['documents/7.md', 'index.json', 'documents/7.md', 'documents/7']); // read, index (404), meta fallback read, bare name
		});

		describe('sharded index', () => {
			const doc = (id: number, extra: Partial<DocMeta> = {}): DocMeta => ({ id, title: `T${id}`, summary: '', imageData: '', format: 'md', isDeleted: false, createDate: new Date('2020-01-01'), updateDate: new Date('2021-01-01'), ...extra });
			/** Makes the fake raw endpoint serve an index built from `docs` (shards of 100), everything else 404. */
			const serve = (repo: { getContentsRaw: ReturnType<typeof vi.fn> }, docs: DocMeta[], labels: Label[] = [{ name: 'x', color: '00ff00' }]) => {
				const { manifest, shards } = buildIndex(docs, labels);
				const files = new Map<string, string>([['index.json', JSON.stringify(manifest)], ...[...shards].map(([n, s]) => [shardFileName(n), JSON.stringify(s)] as [string, string])]);
				repo.getContentsRaw.mockImplementation(async (path: string) => {
					const text = files.get(path);
					if (text === undefined) throw err(404);
					return raw(text);
				});
				return files;
			};
			const paths = (repo: { getContentsRaw: ReturnType<typeof vi.fn> }) => repo.getContentsRaw.mock.calls.map((c) => c[0] as string);

			it('lists the newest shard signed out with no API call, and feeds labels and the id range', async () => {
				const { repo, issueApi } = make(true);
				const onLabels = vi.fn();
				const onIdRange = vi.fn();
				const cache = new GithubCache(repo as unknown as Repository, { contentUrl: () => 'u', useRaw: () => true, onLabels, onIdRange });
				serve(repo, [doc(3), doc(5), doc(4)]);
				expect((await cache.readBulkMeta(undefined, true)).map((m) => m.id)).toEqual([5, 4, 3]);
				expect(issueApi.list).not.toHaveBeenCalled();
				expect(onLabels).toHaveBeenCalledWith([{ name: 'x', color: '00ff00' }]);
				expect(onIdRange).toHaveBeenCalledWith({ high: 5, low: 0 }); // the shard covers ids 1-100, so the list is at its end
				expect(paths(repo)).toEqual(['index.json', 'index-0.json']);
			});

			it('a fresh page is topped up from older shards until it has a page of docs; older pages follow the range', async () => {
				const { repo } = make(true);
				const onIdRange = vi.fn();
				const cache = new GithubCache(repo as unknown as Repository, { contentUrl: () => 'u', useRaw: () => true, onIdRange });
				const many = Array.from({ length: 60 }, (_, i) => doc(i + 1)); // shard 0 (60 docs)
				serve(repo, [...many, doc(120), doc(130)]); // shard 1 has only two docs
				const first = await cache.readBulkMeta(undefined, true);
				expect(first.length).toBe(62); // shard 1 (2 docs) plus shard 0, to reach a page of 50
				expect(onIdRange).toHaveBeenLastCalledWith({ high: 130, low: 0 });
				onIdRange.mockClear();
				serve(repo, [...many.slice(0, 2), ...Array.from({ length: 60 }, (_, i) => doc(i + 101))]); // shard 1 is full: one shard is a page
				const cache2 = new GithubCache(repo as unknown as Repository, { contentUrl: () => 'u', useRaw: () => true, onIdRange });
				expect((await cache2.readBulkMeta(undefined, true)).length).toBe(60);
				expect(onIdRange).toHaveBeenLastCalledWith({ high: 160, low: 100 });
				expect((await cache2.readBulkMeta(101, true)).map((m) => m.id)).toEqual([2, 1]); // below 101 is shard 0
				expect(onIdRange).toHaveBeenLastCalledWith({ high: 2, low: 0 });
				expect(await cache2.readBulkMeta(1, true)).toEqual([]); // nothing below the first doc
			});

			it('readMeta reads only the shard of the doc', async () => {
				const { repo, issueApi, cache } = make(true);
				serve(repo, [doc(7), doc(150, { title: 'far' })]);
				expect(await cache.readMeta(150)).toMatchObject({ id: 150, title: 'far', updateDate: new Date('2021-01-01') });
				expect(issueApi.get).not.toHaveBeenCalled();
				expect(paths(repo)).toEqual(['index.json', 'index-1.json']);
			});

			it('keeps files for the refresh time', async () => {
				const { repo, cache } = make(true);
				serve(repo, [doc(1)]);
				await cache.readBulkMeta(undefined, true);
				await cache.readMeta(1);
				expect(paths(repo)).toEqual(['index.json', 'index-0.json']);
			});

			it('falls back to the API signed out when the repo has no index', async () => {
				const { repo, issueApi, cache } = make(true);
				repo.getContentsRaw.mockRejectedValue(err(404));
				issueApi.list.mockResolvedValue([issue(9)]);
				expect((await cache.readBulkMeta(undefined, true)).map((m) => m.id)).toEqual([9]);
			});

			it('falls back to the API when a shard is missing', async () => {
				const { repo, issueApi, cache } = make(true);
				const files = serve(repo, [doc(1), doc(150)]);
				files.delete('index-1.json');
				issueApi.list.mockResolvedValue([issue(9)]);
				expect((await cache.readBulkMeta(undefined, true)).map((m) => m.id)).toEqual([9]);
			});

			it('signed in, the API is used first; the index only when the quota is gone', async () => {
				const { repo, issueApi, cache } = make(false);
				serve(repo, [doc(1), doc(2)]);
				issueApi.list.mockResolvedValueOnce([issue(8)]);
				expect((await cache.readBulkMeta(undefined, true)).map((m) => m.id)).toEqual([8]);
				issueApi.list.mockRejectedValueOnce(err(403));
				expect((await cache.readBulkMeta(undefined, true)).map((m) => m.id)).toEqual([2, 1]);
			});

			it('lists labels from the manifest alone, and the docs of a tag from all shards, with no API call', async () => {
				const { repo, issueApi } = make(true);
				const labelList = vi.fn();
				(repo as unknown as { label: unknown }).label = { list: labelList };
				serve(repo, [doc(1, { tag: ['b'] }), doc(2, { tag: ['a'] }), doc(3, { tag: ['a'], isDeleted: true }), doc(150, { tag: ['a'] })], [{ name: 'a', color: '111111' }, { name: 'b' }]);
				const onLabels = vi.fn();
				const cache = new GithubCache(repo as unknown as Repository, { contentUrl: () => 'u', useRaw: () => true, onLabels });
				expect((await cache.listLabels()).map((l) => l.name)).toEqual(['a', 'b']);
				expect(paths(repo)).toEqual(['index.json']); // no shard needed for labels
				expect((await cache.docsWithTag('a')).map((m) => m.id)).toEqual([150, 2]); // 3 is deleted, 1 has another tag
				expect(paths(repo).sort()).toEqual(['index-0.json', 'index-1.json', 'index.json']);
				expect(labelList).not.toHaveBeenCalled();
				expect(issueApi.list).not.toHaveBeenCalled();
			});

			it('tag reads fall back to the index when the quota is gone, and the quota error stays without an index', async () => {
				const { repo, issueApi } = make(false);
				const cache = new GithubCache(repo as unknown as Repository, { contentUrl: () => 'u', useRaw: () => false });
				(repo as unknown as { label: unknown }).label = { list: vi.fn().mockRejectedValue(err(403)) };
				issueApi.list.mockRejectedValue(err(403));
				serve(repo, [doc(1, { tag: ['a'] })], [{ name: 'a' }]);
				expect((await cache.listLabels()).map((l) => l.name)).toEqual(['a']);
				expect((await cache.docsWithTag('a')).map((m) => m.id)).toEqual([1]);
				const bare = make(false);
				bare.repo.getContentsRaw.mockRejectedValue(err(404));
				bare.issueApi.list.mockRejectedValue(err(403));
				await expect(bare.cache.docsWithTag('a')).rejects.toMatchObject({ status: 403 });
			});

			describe('tag lookup without an index', () => {
				const withSearch = (repo: object, impl: ReturnType<typeof vi.fn>) => ((repo as { searchIssuesByLabel: unknown }).searchIssuesByLabel = impl);

				it('signed out uses the label search (its own quota) and not the issue list', async () => {
					const { repo, issueApi, cache } = make(true);
					repo.getContentsRaw.mockRejectedValue(err(404));
					const search = vi.fn().mockResolvedValue({ total_count: 2, incomplete_results: false, items: [issue(9), issue(4)] });
					withSearch(repo, search);
					expect((await cache.docsWithTag('markdown')).map((m) => m.id)).toEqual([9, 4]);
					expect(search).toHaveBeenCalledWith('markdown', 1);
					expect(issueApi.list).not.toHaveBeenCalled();
				});

				it('pages through the search results', async () => {
					const { repo, cache } = make(true);
					repo.getContentsRaw.mockRejectedValue(err(404));
					const page = (from: number, n: number) => Array.from({ length: n }, (_, i) => issue(from - i));
					const search = vi.fn().mockResolvedValueOnce({ total_count: 130, incomplete_results: false, items: page(130, 100) }).mockResolvedValueOnce({ total_count: 130, incomplete_results: false, items: page(30, 30) });
					withSearch(repo, search);
					expect((await cache.docsWithTag('big')).length).toBe(130);
					expect(search.mock.calls.map((c) => c[1])).toEqual([1, 2]);
				});

				it('signed out falls back to the issue list when the search fails', async () => {
					const { repo, issueApi, cache } = make(true);
					repo.getContentsRaw.mockRejectedValue(err(404));
					withSearch(repo, vi.fn().mockRejectedValue(err(403)));
					issueApi.list.mockResolvedValue([issue(7)]);
					expect((await cache.docsWithTag('x')).map((m) => m.id)).toEqual([7]);
				});

				it('remembers an answer for a short time, not a failure', async () => {
					const { repo, cache } = make(true);
					repo.getContentsRaw.mockRejectedValue(err(404));
					const search = vi.fn().mockResolvedValue({ total_count: 1, incomplete_results: false, items: [issue(1)] });
					withSearch(repo, search);
					await cache.docsWithTag('a');
					await cache.docsWithTag('a');
					expect(search).toHaveBeenCalledTimes(1);
					await cache.docsWithTag('b');
					expect(search).toHaveBeenCalledTimes(2);
				});

				it('skips the search until its reset after a 403', async () => {
					const { repo, issueApi, cache } = make(true);
					repo.getContentsRaw.mockRejectedValue(err(404));
					const search = vi.fn().mockRejectedValue(err(403));
					withSearch(repo, search);
					issueApi.list.mockResolvedValue([issue(7)]);
					await cache.docsWithTag('a');
					await cache.docsWithTag('b');
					expect(search).toHaveBeenCalledTimes(1); // the second lookup went straight to the list
					expect(issueApi.list).toHaveBeenCalledTimes(2);
				});

				it('signed in with the core quota gone, no index: the label search answers', async () => {
					const { repo, issueApi, cache } = make(false);
					repo.getContentsRaw.mockRejectedValue(err(404));
					issueApi.list.mockRejectedValue(err(403));
					withSearch(repo, vi.fn().mockResolvedValue({ total_count: 1, incomplete_results: false, items: [issue(5)] }));
					expect((await cache.docsWithTag('x')).map((m) => m.id)).toEqual([5]);
				});

				it('when nothing works the quota error of the issue list is thrown', async () => {
					const { repo, issueApi, cache } = make(false);
					repo.getContentsRaw.mockRejectedValue(err(404));
					issueApi.list.mockRejectedValue(err(403));
					withSearch(repo, vi.fn().mockRejectedValue(err(403)));
					await expect(cache.docsWithTag('x')).rejects.toMatchObject({ status: 403 });
				});
			});

			it('ignores an unusable manifest', async () => {
				const { repo, issueApi, cache } = make(true);
				repo.getContentsRaw.mockResolvedValue(raw('<html>not json'));
				issueApi.list.mockResolvedValue([issue(9)]);
				expect((await cache.readBulkMeta(undefined, true)).map((m) => m.id)).toEqual([9]);
			});
		});

		it('readMeta builds a meta from the file when the quota is used up', async () => {
			const { repo, issueApi, cache } = make(true);
			issueApi.get.mockRejectedValue(err(403));
			repo.getContentsRaw.mockResolvedValue(raw('# Title\n---\nversion: 1.2.0\nsubPage: [3, 4]\ntag: [x]\n---\n*sum*'));
			const meta = await cache.readMeta(7);
			expect(meta).toMatchObject({ id: 7, title: 'Title', version: '1.2.0', subPage: [3, 4], tag: ['x'], isDeleted: false });
			expect(meta.updateDate.getTime()).toBe(0);
		});

		it('readMeta rethrows the quota error when the file cannot be read either', async () => {
			const { repo, issueApi, cache } = make(true);
			issueApi.get.mockRejectedValue(err(403));
			repo.getContentsRaw.mockRejectedValue(err(404));
			await expect(cache.readMeta(7)).rejects.toMatchObject({ status: 403 });
		});

		it('readMeta does not hide other errors', async () => {
			const { issueApi, cache } = make(true);
			issueApi.get.mockRejectedValue(err(500));
			await expect(cache.readMeta(7)).rejects.toMatchObject({ status: 500 });
		});
	});

	it('readContent rethrows non-404 errors', async () => {
		const { repo, cache } = fakeRepo();
		repo.getContents.mockRejectedValue(err(500));
		await expect(cache.readContent(1, 'md')).rejects.toMatchObject({ status: 500 });
	});

	it('update commits the file then writes meta into the issue', async () => {
		const { repo, issueApi, cache } = fakeRepo();
		repo.updateFile.mockResolvedValue({ content: { sha: 'new' }, commit: { committer: { date: '2022-02-02T00:00:00Z' } } });
		repo.delFile.mockRejectedValue(err(404));
		issueApi.edit.mockResolvedValue(issue(3));
		const { meta } = metaFromContent(3, '# T', 'u', 'md', new Date('2020-01-01'), undefined);
		const doc = await cache.update(meta, { id: 3, content: '# T\n---\nversion: 2.0.0\n---\n', sha: 'old', format: 'md', isDeleted: false }, 'tweak');
		expect(repo.updateFile).toHaveBeenCalledWith('documents/3.md', expect.any(String), 'old', 'T, ver: 2.0.0, change: tweak');
		expect(doc.content.sha).toBe('new');
		expect(doc.meta.updateDate.toISOString()).toBe('2022-02-02T00:00:00.000Z');
		expect(issueApi.edit).toHaveBeenCalledWith(3, expect.objectContaining({ title: 'T', body: expect.stringContaining('type:iam') }));
	});

	it('uploadFile puts the base64 under the doc folder and returns the download url', async () => {
		const { repo, cache } = fakeRepo();
		repo.newBinaryFile.mockResolvedValue({ content: { download_url: 'https://raw.example/a.png' } });
		const url = await cache.uploadFile(7, 'image', 'my pic.png', 'QUJD');
		expect(url).toBe('https://raw.example/a.png');
		const [path, base64, message] = repo.newBinaryFile.mock.calls[0]!;
		expect(path).toMatch(/^documents\/7\/image\/\d{8}T\d{9}Z-my-pic\.png$/);
		expect(base64).toBe('QUJD');
		expect(message).toContain('doc 7');
		repo.newBinaryFile.mockResolvedValue({ content: {} });
		await expect(cache.uploadFile(7, 'image', 'a.png', 'QQ==')).rejects.toThrow(/address/);
	});

	it('delete closes the issue and tolerates a missing file', async () => {
		const { repo, issueApi, cache } = fakeRepo();
		issueApi.edit.mockResolvedValue(issue(4, { state: 'closed', closed_at: '2021-01-01T00:00:00Z' }));
		repo.delFile.mockRejectedValue(err(404));
		await expect(cache.delete(4)).resolves.toBeUndefined();
		repo.delFile.mockRejectedValue(err(500));
		await expect(cache.delete(4)).rejects.toMatchObject({ status: 500 });
	});

	it('create reuses a closed issue, overwrites an existing file on 422, and closes the issue on failure', async () => {
		const { repo, issueApi, cache } = fakeRepo();
		issueApi.list.mockResolvedValue([issue(8, { state: 'closed' })]);
		repo.newFile.mockRejectedValue(err(422));
		repo.getSha.mockResolvedValue({ sha: 's0' });
		repo.updateFile.mockResolvedValue({ content: { sha: 's1' }, commit: {} });
		issueApi.edit.mockResolvedValue(issue(8));
		const doc = await cache.create('# New\n', 'md');
		expect(doc.meta.id).toBe(8);
		expect(doc.content.sha).toBe('s1');
		expect(issueApi.create).not.toHaveBeenCalled();

		repo.newFile.mockRejectedValue(err(500));
		await expect(cache.create('# New\n', 'md')).rejects.toMatchObject({ status: 500 });
		expect(issueApi.edit).toHaveBeenLastCalledWith(8, { state: 'closed' });
	});

	describe('search', () => {
		beforeEach(() => signIn({ name: 'u', email: 'u@x', token: 't' }));
		afterEach(() => signOut());

		it('merges issue and file hits, issue titles win', async () => {
			const { repo, cache } = fakeRepo();
			repo.searchIssue.mockResolvedValue({ items: [{ number: 1, score: 2, title: 'Real Title' }, { number: 9, score: 1, title: 'Only Issue' }] });
			repo.searchCode.mockResolvedValue({ items: [{ name: 'File_1.md', score: 3 }] });
			const hits = await cache.search('q');
			expect(hits.map((h) => [h.id, h.title, h.source])).toEqual([[1, 'Real Title', 'netFile'], [9, 'Only Issue', 'netIssue']]);
		});

		it('signed out, the code search (which GitHub only allows signed in) is not asked for', async () => {
			signOut();
			const { repo, cache } = fakeRepo();
			repo.searchIssue.mockResolvedValue({ items: [{ number: 4, score: 1, title: 'Issue hit' }] });
			expect((await cache.search('q')).map((h) => h.id)).toEqual([4]);
			expect(repo.searchCode).not.toHaveBeenCalled();
		});

		it('one failing part keeps the other; both failing throws', async () => {
			const { repo, cache } = fakeRepo();
			repo.searchCode.mockRejectedValue(err(401));
			repo.searchIssue.mockResolvedValue({ items: [{ number: 4, score: 1, title: 'Issue hit' }] });
			expect((await cache.search('q')).map((h) => h.id)).toEqual([4]);
			repo.searchIssue.mockRejectedValue(err(403));
			await expect(cache.search('q')).rejects.toMatchObject({ status: 403 });
		});
	});
});
