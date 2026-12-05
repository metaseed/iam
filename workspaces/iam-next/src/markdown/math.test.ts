import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './render.ts';

const html = (s: string) => renderMarkdown(s).html;

describe('math', () => {
	it('renders KaTeX and AsciiMath inline', () => {
		expect(html('`$E = mc^2$`')).toContain('class="katex"');
		expect(html('`@1/2@`')).toContain('class="katex"');
		expect(html('`plain`')).toContain('<code>plain</code>');
	});
	it('renders math fences in display mode', () => {
		expect(html('```math\nx^2\n```')).toContain('katex-display');
		expect(html('```AsciiMath\nx^2\n```')).toContain('katex-display');
	});
	it('leaves other fences alone', () => {
		expect(html('```js\nlet a\n```')).toContain('<pre><code class="language-js">');
	});
	it('shows bad input as text instead of throwing', () => {
		expect(html('`$\\frac{$`')).toContain('math-error');
	});
});
