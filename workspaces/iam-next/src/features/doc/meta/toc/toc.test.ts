import { render, t } from '@std-ui/core';
import { describe, expect, it } from 'vitest';
import './toc.ts';
import { renderBlocks, renderMarkdown } from '../../../../markdown/render.ts';
import { activeHeading, PRIMARY_MAX } from './toc.ts';

const tick = () => new Promise((r) => setTimeout(r));
const items = (n: number) => Array.from({ length: n }, (_, i) => ({ level: 2, id: `h${i}`, text: `H${i}` }));

function make(n: number) {
	const host = document.createElement('div');
	document.body.append(host);
	render(t`<iam-toc .items=${items(n)}></iam-toc>`, host);
	const el = host.querySelector('iam-toc')!;
	return { el, host, links: () => [...el.shadowRoot!.querySelectorAll('section a')], root: el.shadowRoot! };
}

describe('<iam-toc> embedded list', () => {
	it('shows a Contents heading and every entry when there are few', async () => {
		const { links, root, host } = make(PRIMARY_MAX);
		await tick();
		expect(links()).toHaveLength(PRIMARY_MAX);
		expect(root.querySelector('section .heading')!.textContent).toBe('Contents');
		expect(root.querySelector('button.heading')).toBeNull();
		host.remove();
	});

	it('collapses after the primary entries and expands with the heading button', async () => {
		const { links, root, host } = make(PRIMARY_MAX + 3);
		await tick();
		expect(links()).toHaveLength(PRIMARY_MAX);
		root.querySelector<HTMLButtonElement>('button.heading')!.click();
		await tick();
		expect(links()).toHaveLength(PRIMARY_MAX + 3);
		host.remove();
	});

});

describe('activeHeading', () => {
	const ids = ['a', 'b', 'c'];
	it('is the last heading at or above the offset', () => {
		expect(activeHeading(new Map([['a', -300], ['b', 40], ['c', 500]]), ids)).toBe('b');
	});
	it('is the first heading before any has been reached', () => {
		expect(activeHeading(new Map([['a', 200], ['b', 400], ['c', 600]]), ids)).toBe('a');
	});
	it('is undefined without headings', () => {
		expect(activeHeading(new Map(), [])).toBeUndefined();
	});
});

describe('[[toc]] marker', () => {
	const html = (src: string) => renderMarkdown(src).html;

	it('renders nested links to the h2-h4 headings, with the ids of the headings', () => {
		const out = html('# T\n\n[[toc]]\n\n## A\n\n### A1\n\n### A2\n\n## B\n\n##### deep');
		expect(out).toContain('<nav class="table-of-contents"');
		expect(out).toContain('<ul><li><a href="#a">A</a><ul><li><a href="#a1">A1</a></li><li><a href="#a2">A2</a></li></ul></li><li><a href="#b">B</a></li></ul>');
		const nav = /<nav class="table-of-contents".*?<\/nav>/s.exec(out)![0];
		expect(nav).not.toContain('href="#t"');
		expect(nav).not.toContain('href="#deep"');
		expect(out).not.toContain('<p>[[toc]]');
	});

	it('uses the unique ids of repeated headings and escapes the text', () => {
		const out = html('[[toc]]\n\n## x `<b>`\n\n## Same\n\n## Same');
		expect(out).toContain('<a href="#same-1">Same</a>');
		expect(out).toContain('x &lt;b&gt;');
	});

	it('works block by block (the preview) and leaves other text alone', () => {
		const { blocks } = renderBlocks('# T\n\n[[toc]]\n\n## A');
		expect(blocks.some((b) => b.includes('<a href="#a">A</a>'))).toBe(true);
		expect(html('see [[toc]] here')).not.toContain('table-of-contents');
	});
});
