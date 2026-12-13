import { describe, expect, it } from 'vitest';
import { isColor, labelColor, randomColor } from './tag-color.ts';

describe('tag colors', () => {
	it('randomColor is six hex digits, also for the extremes', () => {
		expect(randomColor(() => 0)).toBe('000000');
		expect(randomColor(() => 0.999999)).toMatch(/^[0-9a-f]{6}$/);
		expect(isColor(randomColor())).toBe(true);
	});

	it('isColor accepts six hex digits only', () => {
		expect(isColor('ff5516')).toBe(true);
		expect(isColor('#ff5516')).toBe(false);
		expect(isColor('red')).toBe(false);
	});

	it('labelColor makes a css color, never anything else', () => {
		expect(labelColor('ff00AA')).toBe('#ff00AA');
		expect(labelColor('red; background: url(x)')).toBeUndefined();
	});
});
