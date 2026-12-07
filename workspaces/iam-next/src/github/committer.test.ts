import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Http } from '../lib/http.ts';
import { signIn, signOut } from './auth.ts';
import { Repository } from './repository.ts';

afterEach(() => signOut());

function fakeHttp() {
	const put = vi.fn(async () => ({ content: { sha: 's' }, commit: {} }));
	return { http: { put } as unknown as Http, put };
}

describe('committer of a write', () => {
	it('is sent with name and email when the user has an email', async () => {
		signIn({ name: 'N', email: 'n@x.com', token: 't' });
		const { http, put } = fakeHttp();
		await new Repository('o', 'r', http).newFile('documents/1.md', 'x', 'msg');
		expect((put.mock.calls[0] as unknown[])[1]).toMatchObject({ committer: { name: 'N', email: 'n@x.com' } });
	});

	it('is left out without an email (GitHub answers 422 to an empty email)', async () => {
		signIn({ name: 'N', email: '', token: 't' });
		const { http, put } = fakeHttp();
		await new Repository('o', 'r', http).newFile('documents/1.md', 'x', 'msg');
		const body = (put.mock.calls[0] as unknown[])[1] as Record<string, unknown>;
		expect(body.committer).toBeUndefined();
		expect(body.message).toBe('msg');
	});

	it('still refuses to write when signed out', () => {
		const { http } = fakeHttp();
		expect(() => new Repository('o', 'r', http).newFile('a.md', 'x', 'm')).toThrow();
	});
});
