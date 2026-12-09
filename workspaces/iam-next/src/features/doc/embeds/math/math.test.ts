// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../../../markdown/render.ts';
import { mathDecorator } from './math.ts';
import { renderMath } from './math-render.ts';

const html = (s: string) => renderMarkdown(s).html;
const settle = () => new Promise((r) => setTimeout(r, 50));

describe('math markup (the markdown-it rules)', () => {
	it('emits a placeholder with the source, and loads nothing heavy', () => {
		const inline = html('`$E = mc^2$`');
		expect(inline).toContain('<span class="iam-math" data-ascii="false" data-display="false"><code>E = mc^2</code></span>');
		expect(inline).not.toContain('class="katex"');
		expect(html('`@1/2@`')).toContain('data-ascii="true" data-display="false"');
	});
	it('uses display mode for math fences', () => {
		expect(html('```math\nx^2\n```')).toContain('<div class="math-block"><span class="iam-math" data-ascii="false" data-display="true">');
		expect(html('```AsciiMath\nx^2\n```')).toContain('data-ascii="true" data-display="true"');
	});
	it('escapes the source', () => {
		expect(html('`$a<b$`')).toContain('<code>a&lt;b</code>');
	});
	it('leaves plain code and other fences alone', () => {
		expect(html('`plain`')).toContain('<code>plain</code>');
		expect(html('```js\nlet a\n```')).toContain('markdown-code');
	});
});

describe('renderMath', () => {
	it('renders KaTeX and AsciiMath, inline and display', () => {
		expect(renderMath('E = mc^2', false, false)).toContain('class="katex"');
		expect(renderMath('1/2', true, false)).toContain('class="katex"');
		expect(renderMath('x^2', false, true)).toContain('katex-display');
	});
	it('shows bad input as text instead of throwing', () => {
		expect(renderMath('\\frac{', false, false)).toContain('math-error');
	});
});

describe('mathDecorator', () => {
	function page(source: string): HTMLElement {
		const el = document.createElement('article');
		el.innerHTML = renderMarkdown(source).html;
		return el;
	}

	it('renders the placeholders after loading KaTeX, once', async () => {
		const el = page('a `$x^2$` and\n\n```math\ny\n```\n');
		expect(el.querySelector('.katex')).toBeNull();
		mathDecorator(el, { meta: {} }, null);
		await settle();
		expect(el.querySelectorAll('.katex').length).toBe(2);
		expect(el.querySelector('.katex-display')).not.toBeNull();
		expect([...el.querySelectorAll('.iam-math')].every((n) => n.hasAttribute('data-done') && !n.hasAttribute('data-busy'))).toBe(true);
		const before = el.innerHTML;
		mathDecorator(el, { meta: {} }, null); // done ones are skipped (the editor preview runs it after every update)
		await settle();
		expect(el.innerHTML).toBe(before);
	});
	it('keeps a bad formula as text with the error class', async () => {
		const el = page('`$\\frac{$`');
		mathDecorator(el, { meta: {} }, null);
		await settle();
		expect(el.querySelector('.math-error')).not.toBeNull();
	});
	it('does nothing without formulas', () => {
		const el = page('just text');
		expect(mathDecorator(el, { meta: {} }, null)).toBeUndefined();
	});
	it('stops when cancelled before KaTeX arrived', async () => {
		const el = page('`$x$`');
		const undo = mathDecorator(el, { meta: {} }, null) as () => void;
		undo();
		await settle();
		expect(el.querySelector('.katex')).toBeNull();
		expect(el.querySelector('.iam-math')!.hasAttribute('data-busy')).toBe(false);
	});
});
