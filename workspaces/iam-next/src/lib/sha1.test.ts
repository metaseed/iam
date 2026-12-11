import { describe, expect, it } from 'vitest';
import { sha1Hex, sha1HexPlain } from './sha1.ts';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('sha1', () => {
	it('the fallback matches the known vectors', () => {
		expect(sha1HexPlain(bytes('abc'))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
		expect(sha1HexPlain(bytes(''))).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
		expect(sha1HexPlain(bytes('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'))).toBe('84983e441c3bd26ebaae4aa1f95129e5e54670f1');
	});

	it('the fallback agrees with crypto.subtle on a long input', async () => {
		const data = bytes('x'.repeat(1000) + 'héllo ✓');
		const expected = [...new Uint8Array(await crypto.subtle.digest('SHA-1', data))].map((b) => b.toString(16).padStart(2, '0')).join('');
		expect(sha1HexPlain(data)).toBe(expected);
		expect(await sha1Hex(data)).toBe(expected);
	});
});
