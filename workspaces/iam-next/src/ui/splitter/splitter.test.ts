import { describe, expect, it } from 'vitest';
import './index.ts';
import type { IamSplitter, IamSplitterScrollSync } from './index.ts';

const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

function make(inner = '<div slot="start">1</div><div>2</div>', vertical = false): IamSplitter {
	const splitter = document.createElement('iam-splitter') as IamSplitter;
	if (vertical) splitter.setAttribute('vertical', '');
	splitter.innerHTML = inner;
	document.body.append(splitter);
	return splitter;
}

describe('<iam-splitter>', () => {
	it('renders a focusable separator between the panes and exposes the position', () => {
		const splitter = make();
		const sep = splitter.querySelector<HTMLElement>('[role=separator]')!;
		expect([...splitter.children].map((el) => el.textContent)).toEqual(['1', '', '2']);
		expect(splitter.children[1]).toBe(sep);
		expect(sep.tabIndex).toBe(0);
		expect(sep.getAttribute('aria-valuenow')).toBe('50');
		expect(splitter.style.getPropertyValue('--iam-splitter-pos')).toBe('50%');
		splitter.remove();
		document.body.append(splitter);
		expect(splitter.querySelectorAll('[role=separator]').length).toBe(1);
		expect(splitter.children.length).toBe(3);
		splitter.remove();
	});

	it('moves with the arrow keys within 10-90, fires iam-splitter-change and updates aria-valuenow', async () => {
		const splitter = make();
		const sep = splitter.querySelector<HTMLElement>('[role=separator]')!;
		const seen: number[] = [];
		splitter.addEventListener('iam-splitter-change', (e) => seen.push((e as CustomEvent<number>).detail));
		key(sep, 'ArrowRight');
		expect(splitter.position).toBe(52);
		await splitter.updateComplete;
		expect(sep.getAttribute('aria-valuenow')).toBe('52');
		key(sep, 'Home');
		expect(splitter.position).toBe(10);
		key(sep, 'ArrowLeft'); // already at the limit: no change, no event
		key(sep, 'End');
		expect(splitter.position).toBe(90);
		expect(seen).toEqual([52, 10, 90]);
		splitter.remove();
	});

	it('uses Up/Down when vertical, and follows the vertical attribute', async () => {
		const splitter = make(undefined, true);
		const sep = splitter.querySelector<HTMLElement>('[role=separator]')!;
		expect(sep.getAttribute('aria-orientation')).toBe('horizontal');
		key(sep, 'ArrowDown');
		expect(splitter.position).toBe(52);
		splitter.removeAttribute('vertical');
		await splitter.updateComplete;
		expect(sep.getAttribute('aria-orientation')).toBe('vertical');
		splitter.remove();
	});

	it('puts slot="divider" children on the divider; their keys and pointers do not move it', () => {
		const splitter = make('<button slot="divider">x</button><div slot="start">1</div><div>2</div>');
		const sep = splitter.querySelector<HTMLElement>('[role=separator]')!;
		const button = sep.querySelector('button')!;
		expect(button.textContent).toBe('x');
		key(button, 'ArrowRight');
		button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
		expect(splitter.position).toBe(50);
		splitter.remove();
	});
});

describe('<iam-splitter-scroll-sync>', () => {
	it('toggles synced and fires a bubbling iam-splitter-scroll-sync', async () => {
		const splitter = make('<iam-splitter-scroll-sync slot="divider"></iam-splitter-scroll-sync><div slot="start">1</div><div>2</div>');
		const link = splitter.querySelector<IamSplitterScrollSync>('iam-splitter-scroll-sync')!;
		const button = link.querySelector('button')!;
		expect(link.parentElement!.getAttribute('role')).toBe('separator');
		expect(button.getAttribute('aria-pressed')).toBe('false');
		const seen: boolean[] = [];
		splitter.addEventListener('iam-splitter-scroll-sync', (e) => seen.push((e as CustomEvent<boolean>).detail));
		button.click();
		await link.updateComplete;
		expect(link.synced.get()).toBe(true);
		expect(button.getAttribute('aria-pressed')).toBe('true');
		expect(seen).toEqual([true]);
		link.synced.set(false);
		await link.updateComplete;
		expect(button.getAttribute('aria-pressed')).toBe('false');
		splitter.remove();
	});
});
