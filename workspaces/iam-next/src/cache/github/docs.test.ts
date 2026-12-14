import { afterEach, describe, expect, it, vi } from 'vitest';
import { signIn, signOut } from '../../github/auth.ts';
import type { Repository } from '../../github/repository.ts';
import { HttpError } from '../../lib/http.ts';
import { GithubContext } from './context.ts';
import { GithubDocs } from './docs.ts';
import type { GithubMetas } from './metas.ts';

const notFound = () => new HttpError(404, 'Not Found', 'u', undefined, new Headers());
const docs = (repo: object) => new GithubDocs(new GithubContext(repo as Repository, { contentUrl: () => '' }), {} as GithubMetas);

afterEach(() => signOut());

describe('GithubDocs.readVersion', () => {
	it('reads through the raw endpoint', async () => {
		const repo = { getContentsRaw: vi.fn(async () => ({ content: 'old', sha: 's' })), getContents: vi.fn() };
		await expect(docs(repo).readVersion(1, 'md', 'abc')).resolves.toBe('old');
		expect(repo.getContents).not.toHaveBeenCalled();
	});

	it('signed in: a private repo (raw says 404) is read through the API', async () => {
		signIn({ name: 'n', email: 'e', token: 't' });
		const repo = { getContentsRaw: vi.fn(async () => { throw notFound(); }), getContents: vi.fn(async () => ({ content: 'old', sha: 's' })) };
		await expect(docs(repo).readVersion(1, 'md', 'abc')).resolves.toBe('old');
		expect(repo.getContents).toHaveBeenCalledWith('documents/1.md', 'abc');
	});

	it('signed out: the 404 is the answer', async () => {
		const repo = { getContentsRaw: vi.fn(async () => { throw notFound(); }), getContents: vi.fn() };
		await expect(docs(repo).readVersion(1, 'md', 'abc')).rejects.toMatchObject({ status: 404 });
		expect(repo.getContents).not.toHaveBeenCalled();
	});
});
