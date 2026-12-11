import { describe, expect, it } from 'vitest';
import { createPull, PULL_THRESHOLD, resist } from './pull-to-refresh.ts';

describe('createPull', () => {
	it('refreshes when released after pulling down from the top past the threshold', () => {
		const p = createPull();
		p.start(100, 0);
		expect(p.move(100 + PULL_THRESHOLD, 0)).toBe(PULL_THRESHOLD);
		expect(p.end()).toBe(true);
	});

	it('does not refresh on a short pull', () => {
		const p = createPull();
		p.start(100, 0);
		p.move(100 + PULL_THRESHOLD - 1, 0);
		expect(p.end()).toBe(false);
	});

	it('ignores a touch that starts below the top of the page', () => {
		const p = createPull();
		p.start(100, 50);
		expect(p.move(300, 50)).toBe(0);
		expect(p.end()).toBe(false);
	});

	it('gives up when the page scrolls during the pull, and when pulling up', () => {
		const p = createPull();
		p.start(100, 0);
		expect(p.move(300, 20)).toBe(0);
		expect(p.end()).toBe(false);
		p.start(100, 0);
		expect(p.move(40, 0)).toBe(0);
		expect(p.end()).toBe(false);
	});

	it('starts fresh after a release', () => {
		const p = createPull();
		p.start(0, 0);
		p.move(200, 0);
		p.end();
		expect(p.end()).toBe(false);
	});
});

describe('resist', () => {
	it('starts near 1:1, grows slower and never passes twice the threshold', () => {
		expect(resist(0)).toBe(0);
		expect(resist(10)).toBeGreaterThan(9);
		expect(resist(10)).toBeLessThan(10);
		expect(resist(200)).toBeGreaterThan(resist(100));
		expect(resist(100000)).toBeLessThanOrEqual(2 * PULL_THRESHOLD);
	});
	it('needs a deliberate pull (more than the threshold of raw distance) to arm', () => {
		expect(resist(PULL_THRESHOLD)).toBeLessThan(PULL_THRESHOLD);
		expect(resist(200)).toBeGreaterThanOrEqual(PULL_THRESHOLD);
	});
});
