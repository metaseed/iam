import { describe, expect, it } from 'vitest';
import { verifyToken } from './verify.ts';

const reply = (status: number, body: unknown = {}) => (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

describe('verifyToken', () => {
	it('returns the user', async () => {
		expect(await verifyToken('t', reply(200, { login: 'metasong', name: 'Song', email: null }))).toEqual({ login: 'metasong', name: 'Song', email: '' });
	});
	it('falls back to the login when there is no name', async () => {
		expect((await verifyToken('t', reply(200, { login: 'metasong', name: null }))).name).toBe('metasong');
	});
	it('says so when the token is rejected', async () => {
		await expect(verifyToken('t', reply(401))).rejects.toThrow(/rejected/);
	});
	it('reports other statuses and network failures', async () => {
		await expect(verifyToken('t', reply(500))).rejects.toThrow('500');
		await expect(verifyToken('t', (async () => { throw new TypeError('x'); }) as typeof fetch)).rejects.toThrow(/reach/);
	});
});
