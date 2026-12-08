import { describe, expect, it } from 'vitest';
import { swipeOf } from './swipe.ts';

describe('swipeOf', () => {
	it('accepts a long, quick, mostly horizontal move', () => {
		expect(swipeOf(-120, 10, 200)).toBe('left');
		expect(swipeOf(120, -20, 200)).toBe('right');
	});
	it('rejects short, slow or diagonal moves', () => {
		expect(swipeOf(-40, 0, 100)).toBeUndefined();
		expect(swipeOf(-200, 0, 900)).toBeUndefined();
		expect(swipeOf(-100, 80, 200)).toBeUndefined();
	});
});
