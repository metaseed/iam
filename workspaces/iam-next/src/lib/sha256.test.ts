import { describe, expect, it } from 'vitest';
import { sha256, sha256Plain } from './sha256.ts';

const bytes = (s: string) => new TextEncoder().encode(s);
const hex = (a: Uint8Array) => [...a].map((b) => b.toString(16).padStart(2, '0')).join('');

describe('sha256', () => {
	it('the fallback matches the known vectors', () => {
		expect(hex(sha256Plain(bytes('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
		expect(hex(sha256Plain(bytes('')))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
		expect(hex(sha256Plain(bytes('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))).toBe('248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
	});

	it('the fallback agrees with crypto.subtle on a long input', async () => {
		const data = bytes('y'.repeat(1000) + 'héllo ✓');
		const expected = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
		expect(hex(sha256Plain(data))).toBe(hex(expected));
		expect(hex(await sha256(data))).toBe(hex(expected));
	});
});
