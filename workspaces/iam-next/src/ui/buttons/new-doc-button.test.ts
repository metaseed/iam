import { afterEach, describe, expect, it } from 'vitest';
import './new-doc-button.ts';
import type { NewDocButton } from './new-doc-button.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));

async function make(sources: string[]): Promise<NewDocButton> {
	const el = document.createElement('iam-new-doc-button') as NewDocButton;
	document.body.append(el);
	el.sources.set(sources);
	await tick();
	await tick();
	return el;
}

const float = (el: NewDocButton) => el.shadowRoot!.querySelector('ui-float-button')!;
const fab = (el: NewDocButton) => float(el).shadowRoot!.querySelector<HTMLElement>('.fab')!;
const menuLinks = (el: NewDocButton) => [...float(el).querySelectorAll<HTMLAnchorElement>('.menu a')];

afterEach(() => {
	document.body.innerHTML = '';
});

describe('<iam-new-doc-button>', () => {
	it('is a plain link to a new doc with a single source', async () => {
		const el = await make(['u/a']);
		expect(fab(el).tagName).toBe('A');
		expect(fab(el).getAttribute('href')).toBe('/edit?id=new&f=md');
		expect(menuLinks(el)).toHaveLength(0);
	});

	it('with several sources the button opens the menu: default first and without src, others with src', async () => {
		const el = await make(['u/a', 'u/b']);
		expect(fab(el).tagName).toBe('BUTTON');
		expect(float(el).open.get()).toBe(false);
		fab(el).click();
		await tick();
		expect(float(el).open.get()).toBe(true);
		const links = menuLinks(el);
		expect(links.map((a) => a.textContent)).toEqual(['adefault', 'b']);
		expect(links[0]!.getAttribute('href')).toBe('/edit?id=new&f=md');
		expect(links[1]!.getAttribute('href')).toBe('/edit?id=new&f=md&src=u%2Fb');
	});

	it('closes the menu on Escape and when a source is picked', async () => {
		const el = await make(['u/a', 'u/b']);
		fab(el).click();
		await tick();
		document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
		await tick();
		expect(float(el).open.get()).toBe(false);
		fab(el).click();
		await tick();
		menuLinks(el)[1]!.addEventListener('click', (e) => e.preventDefault());
		menuLinks(el)[1]!.click();
		await tick();
		expect(float(el).open.get()).toBe(false);
	});
});