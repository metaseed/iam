import { describe, expect, it, vi } from 'vitest';
import type { IamPopover } from './iam-popover.ts';

// jsdom has no matchMedia (the popover asks whether this is a handset)
window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() })) as unknown as typeof window.matchMedia;
await import('./iam-popover.ts');

function mount(open: boolean): { pop: IamPopover; outside: HTMLElement; opener: HTMLElement; closed: () => number } {
	const root = document.createElement('div');
	root.innerHTML = `<button class="opener"></button><p class="outside"></p><iam-popover ${open ? 'open' : ''} ignore=".opener"><input /></iam-popover>`;
	document.body.append(root);
	const pop = root.querySelector('iam-popover') as IamPopover;
	let n = 0;
	pop.addEventListener('is-open-change', () => n++);
	return { pop, outside: root.querySelector('.outside') as HTMLElement, opener: root.querySelector('.opener') as HTMLElement, closed: () => n };
}

const press = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));

describe('iam-popover', () => {
	it('is hidden until open', async () => {
		const { pop } = mount(false);
		await pop.updateComplete;
		expect(pop.hidden).toBe(true);
		pop.setAttribute('open', '');
		await pop.updateComplete;
		expect(pop.hidden).toBe(false);
	});

	it('closes on Escape and on a press outside, but not inside or on the opener', async () => {
		const { pop, outside, opener, closed } = mount(true);
		await pop.updateComplete;
		press(pop.querySelector('input')!);
		press(opener);
		expect(closed()).toBe(0);
		press(outside);
		expect(closed()).toBe(1);
		expect(pop.isOpen.get()).toBe(false); // it closed itself, for `.isOpen=${bind(signal)}`
		pop.isOpen.set(true);
		await pop.updateComplete;
		pop.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		expect(closed()).toBe(2);
	});

	it('focuses the autofocus element when it opens, else the first input', async () => {
		const root = document.createElement('div');
		root.innerHTML = '<iam-popover><input class="a" /><input class="b" autofocus /></iam-popover>';
		document.body.append(root);
		const pop = root.querySelector('iam-popover') as IamPopover;
		await pop.updateComplete;
		pop.isOpen.set(true);
		await pop.updateComplete;
		expect(document.activeElement).toBe(root.querySelector('.b'));
	});

	it('does not listen for presses while closed', async () => {
		const { pop, outside, closed } = mount(false);
		await pop.updateComplete;
		press(outside);
		expect(closed()).toBe(0);
	});
});
