import { describe, expect, it } from 'vitest';
import { nextOffset, snap } from './scroll-hide.ts';

describe('scroll-hide', () => {
	const h = 56;
	it('follows the scroll: down pushes the bar out, up pulls it in', () => {
		expect(nextOffset(0, 20, 200, h)).toBe(-20);
		expect(nextOffset(-20, 100, 300, h)).toBe(-h);
		expect(nextOffset(-h, -30, 270, h)).toBe(-26);
		expect(nextOffset(-26, -100, 170, h)).toBe(0);
	});
	it('is shown at the top and never leaves a gap above the content', () => {
		expect(nextOffset(-h, -10, 0, h)).toBe(0);
		expect(nextOffset(0, 30, 30, h)).toBe(-30);
		expect(nextOffset(0, 80, 40, h)).toBe(-40);
	});
	it('settles to the nearer end, but only hides when the page is scrolled past the bar', () => {
		expect(snap(-10, 500, h)).toBe(0);
		expect(snap(-40, 500, h)).toBe(-h);
		expect(snap(-40, 30, h)).toBe(0);
	});
});
