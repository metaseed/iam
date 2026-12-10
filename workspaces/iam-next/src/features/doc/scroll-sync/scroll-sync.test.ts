import { describe, expect, it } from 'vitest';
import { blockView } from '../../../markdown/block-view.ts';
import { renderBlocks } from '../../../markdown/render.ts';
import { blockToLine, lineToBlock } from './scroll-sync.ts';

describe('line <-> block mapping', () => {
	const lines = [0, 2, 6];
	it('finds the block and the fraction', () => {
		expect(lineToBlock(lines, 0, 10)).toEqual({ index: 0, fraction: 0 });
		expect(lineToBlock(lines, 1, 10)).toEqual({ index: 0, fraction: 0.5 });
		expect(lineToBlock(lines, 8, 10)).toEqual({ index: 2, fraction: 0.5 });
		expect(lineToBlock([], 3, 10)).toBeUndefined();
	});
	it('maps back', () => {
		expect(blockToLine(lines, 1, 0.5, 10)).toBe(4);
		expect(blockToLine(lines, 2, 1, 10)).toBe(10);
	});
});

describe('renderBlocks lines', () => {
	it('gives the source line where each block starts', () => {
		const { blocks, lines } = renderBlocks('# T\n\npara one\nstill one\n\n- a\n- b\n');
		expect(blocks).toHaveLength(3);
		expect(lines).toEqual([0, 2, 5]);
	});
	it('counts the lines of the removed head meta', () => {
		const src = '# T\n---\nauthor: x\nversion: 1\n---\n\nbody\n';
		const { lines } = renderBlocks(src);
		expect(lines).toEqual([0, 6]);
		expect(src.split('\n')[6]).toBe('body');
	});
});

describe('footnotes', () => {
	it('stay one block, and the blocks still join to the full html', async () => {
		const { renderMarkdown } = await import('../../../markdown/render.ts');
		const src = '# T\n\ntext[^1] and more[^2]\n\n[^1]: one\n[^2]: two\n\nafter\n';
		const { blocks, lines } = renderBlocks(src);
		expect(blocks.filter((b) => b.includes('footnotes-sep'))).toHaveLength(1);
		expect(blocks.join('')).toBe(renderMarkdown(src).html);
		expect(lines).toEqual([...lines].sort((a, b) => a - b));
	});
});

describe('blockView.elements', () => {
	it('lists the first element of each block', () => {
		const c = document.createElement('div');
		const v = blockView(c);
		v.update(['<h1>a</h1>\n', '<p>b</p>\n']);
		expect(v.elements().map((e) => e?.tagName)).toEqual(['H1', 'P']);
	});
});
