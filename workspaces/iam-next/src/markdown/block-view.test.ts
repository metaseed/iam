// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { blockView } from './block-view.ts';
import { renderBlocks, renderMarkdown } from './render.ts';

const setup = () => {
	const el = document.createElement('div');
	return { el, view: blockView(el) };
};

describe('blockView', () => {
	it('renders blocks and keeps unchanged nodes on update', () => {
		const { el, view } = setup();
		view.update(['<p>a</p>\n', '<p>b</p>\n', '<p>c</p>\n']);
		const [pa, , pc] = [...el.children];
		const res = view.update(['<p>a</p>\n', '<p>B</p>\n', '<p>c</p>\n']);
		expect(res).toEqual({ removed: 1, inserted: 1 });
		expect(el.textContent).toBe('a\nB\nc\n');
		expect(el.children[0]).toBe(pa);
		expect(el.children[2]).toBe(pc);
	});

	it('inserts, deletes and appends', () => {
		const { el, view } = setup();
		view.update(['<p>a</p>', '<p>c</p>']);
		const pc = el.children[1];
		view.update(['<p>a</p>', '<p>b</p>', '<p>c</p>']);
		expect(el.innerHTML).toBe('<p>a</p><p>b</p><p>c</p>');
		expect(el.children[2]).toBe(pc);
		view.update(['<p>a</p>', '<p>c</p>']);
		expect(el.innerHTML).toBe('<p>a</p><p>c</p>');
		view.update(['<p>a</p>', '<p>c</p>', '<p>d</p>']);
		expect(el.innerHTML).toBe('<p>a</p><p>c</p><p>d</p>');
		view.update([]);
		expect(el.innerHTML).toBe('');
	});

	it('handles blocks with no nodes in the middle', () => {
		const { el, view } = setup();
		view.update(['<p>a</p>', '', '<p>c</p>']);
		view.update(['<p>a</p>', '<p>x</p>', '<p>c</p>']);
		expect(el.innerHTML).toBe('<p>a</p><p>x</p><p>c</p>');
	});

	it('clear removes only its nodes', () => {
		const { el, view } = setup();
		const other = el.appendChild(document.createElement('i'));
		view.update(['<p>a</p>']);
		view.clear();
		expect([...el.children]).toEqual([other]);
	});
});

describe('renderBlocks', () => {
	const doc = '# Title\n\ntext[^1] and [ref]\n\n- a\n- b\n\n```js\nlet x\n```\n\n[ref]: https://example.com\n\n[^1]: note\n';

	it('joins to the same html as renderMarkdown', () => {
		expect(renderBlocks(doc).blocks.join('')).toBe(renderMarkdown(doc).html);
	});

	it('splits at top-level blocks', () => {
		const { blocks } = renderBlocks('# T\n\npara\n\n- a\n- b\n\n```\ncode\n```\n');
		expect(blocks).toHaveLength(4);
		expect(blocks[2]).toContain('<li>b</li>');
	});

	it('changing one paragraph changes one block', () => {
		const a = renderBlocks('# T\n\none\n\ntwo\n\nthree\n').blocks;
		const b = renderBlocks('# T\n\none\n\nTWO\n\nthree\n').blocks;
		expect(a.map((x, i) => x === b[i])).toEqual([true, true, false, true]);
	});
});
