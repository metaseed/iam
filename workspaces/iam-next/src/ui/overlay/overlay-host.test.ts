import { describe, expect, it, vi } from 'vitest';
import { onOverlayHostChange, registerOverlayHost, topOverlayHost } from './overlay-host.ts';

describe('overlay host', () => {
	it('is the page (none) until something registers', () => {
		expect(topOverlayHost()).toBeUndefined();
	});

	it('the latest registered is the top one, and the one below comes back when it goes', () => {
		const a = document.createElement('div');
		const b = document.createElement('div');
		const dropA = registerOverlayHost(a);
		const dropB = registerOverlayHost(b);
		expect(topOverlayHost()).toBe(b);
		dropB();
		expect(topOverlayHost()).toBe(a);
		dropA();
		expect(topOverlayHost()).toBeUndefined();
	});

	it('dropping twice does nothing, and a host dropped under another leaves the top alone', () => {
		const a = document.createElement('div');
		const b = document.createElement('div');
		const dropA = registerOverlayHost(a);
		const dropB = registerOverlayHost(b);
		dropA();
		dropA();
		expect(topOverlayHost()).toBe(b);
		dropB();
	});

	it('tells the listeners when the hosts change, until they stop', () => {
		const run = vi.fn();
		const stop = onOverlayHostChange(run);
		const drop = registerOverlayHost(document.createElement('div'));
		drop();
		expect(run).toHaveBeenCalledTimes(2);
		stop();
		registerOverlayHost(document.createElement('div'))();
		expect(run).toHaveBeenCalledTimes(2);
	});
});
