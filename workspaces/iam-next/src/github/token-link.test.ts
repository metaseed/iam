import { describe, expect, it } from 'vitest';
import { tokenUrl } from './token-link.ts';

describe('tokenUrl', () => {
	const params = (url: string) => new URL(url).searchParams;

	it('asks for contents and issues write and metadata read', () => {
		const url = tokenUrl();
		expect(url.startsWith('https://github.com/settings/personal-access-tokens/new?')).toBe(true);
		const p = params(url);
		expect(p.get('contents')).toBe('write');
		expect(p.get('issues')).toBe('write');
		expect(p.get('metadata')).toBe('read');
		expect(p.get('expires_in')).toBe('90');
		expect(p.has('target_name')).toBe(false);
	});

	it('names the owner and keeps the expiry in GitHub range', () => {
		expect(params(tokenUrl({ owner: ' alice ' })).get('target_name')).toBe('alice');
		expect(params(tokenUrl({ expiresInDays: 0 })).get('expires_in')).toBe('1');
		expect(params(tokenUrl({ expiresInDays: 9999 })).get('expires_in')).toBe('366');
	});
});
