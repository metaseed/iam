import { describe, expect, it } from 'vitest';
import { icons, svgIcon } from './icons.ts';

describe('icons', () => {
	it('returns the inline svg of a known icon', () => {
		expect(svgIcon('menu')).toContain('<svg');
	});
	it('returns an empty string for unknown icons', () => {
		expect(svgIcon('nope')).toBe('');
	});
	it('every icon is a well formed svg', () => {
		for (const [name, s] of Object.entries(icons)) {
			expect(s, name).toMatch(/^<svg[^>]*>.*<\/svg>$/);
		}
	});
});
