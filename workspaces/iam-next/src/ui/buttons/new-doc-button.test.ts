import { afterEach, describe, expect, it, vi } from 'vitest';
import './new-doc-button.ts';
import type { NewDocButton } from './new-doc-button.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));

async function make(sources: string[]): Promise<NewDocButton> {
	const el = document.createElement('iam-new-doc-button') as NewDocButton;
	document.body.append(el);
	el.sources.set(sources);
	await tick();
	return el;
}

const fab = (el: NewDocButton) => el.shadowRoot!.querySelector<HTMLAnchorElement>('.fab')!;
const menuLinks = (el: NewDocButton) => [...el.shadowRoot!.querySelectorAll<HTMLAnchorElement>('.menu a')];

afterEach(() => {
	document.body.innerHTML = '';
	vi.useRealTimers();
});

describe('<iam-new-doc-button>', () => {
	it('links the button to a new doc in the default source', async () => {
		const el = await make(['u/a', 'u/b']);
		expect(fab(el).getAttribute('href')).toBe('/edit?id=new&f=md');
		expect(el.shadowRoot!.querySelector('.menu')).toBeNull();
	});

	it('opens the source menu on right click, default first and without src, others with src', async () => {
		const el = await make(['u/a', 'u/b']);
		const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
		fab(el).dispatchEvent(e);
		await tick();
		expect(e.defaultPrevented).toBe(true);
		const links = menuLinks(el);
		expect(links.map((a) => a.textContent)).toEqual(['\u2713adefault', 'b']);
		expect(links[0]!.getAttribute('href')).toBe('/edit?id=new&f=md');
		expect(links[1]!.getAttribute('href')).toBe('/edit?id=new&f=md&src=u%2Fb');
	});

	it('closes the menu on Escape', async () => {
		const el = await make(['u/a', 'u/b']);
		fab(el).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		await tick();
		expect(menuLinks(el)).toHaveLength(2);
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await tick();
		expect(menuLinks(el)).toHaveLength(0);
	});

	it('has no menu with a single source', async () => {
		const el = await make(['u/a']);
		fab(el).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
		await tick();
		expect(menuLinks(el)).toHaveLength(0);
	});
});
