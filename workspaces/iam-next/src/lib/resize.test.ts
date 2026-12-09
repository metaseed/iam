import { describe, expect, it } from 'vitest';
import { fitSize, resizeImage } from './resize.ts';

describe('resize', () => {
	it('fits the long side and keeps the ratio', () => {
		expect(fitSize(4000, 2000)).toEqual({ width: 1600, height: 800 });
		expect(fitSize(1000, 3000, 1500)).toEqual({ width: 500, height: 1500 });
	});
	it('never enlarges', () => {
		expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
		expect(fitSize(1, 5000)).toEqual({ width: 1, height: 1600 });
	});
	it('leaves gif, svg and unsupported environments alone', async () => {
		const gif = new File(['x'], 'a.gif', { type: 'image/gif' });
		expect(await resizeImage(gif)).toBe(gif);
		const png = new File(['x'], 'a.png', { type: 'image/png' });
		expect(await resizeImage(png)).toBe(png); // no createImageBitmap in jsdom
	});
});
