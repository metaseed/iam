import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../../../markdown/render.ts';
import { isMermaidFence } from './mermaid.ts';

describe('mermaid', () => {
	it('detects tagged and untagged diagram fences', () => {
		expect(isMermaidFence('mermaid', 'x')).toBe(true);
		expect(isMermaidFence('', 'gantt\n title a')).toBe(true);
		expect(isMermaidFence('', 'sequenceDiagram\nA->>B: hi')).toBe(true);
		expect(isMermaidFence('', 'graph LR;\nA-->B')).toBe(true);
		expect(isMermaidFence('', 'graph XX\nA')).toBe(false);
		expect(isMermaidFence('js', 'gantt')).toBe(false);
	});
	it('renders a placeholder with the escaped source', () => {
		const html = renderMarkdown('```mermaid\ngraph TD\nA-->B<c>\n```').html;
		expect(html).toContain('class="mermaid-diagram"');
		expect(html).toContain('A--&gt;B&lt;c&gt;');
	});
	it('leaves other fences alone', () => {
		expect(renderMarkdown('```js\nlet a\n```').html).toContain('markdown-code');
	});
});
