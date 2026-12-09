import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../../../markdown/render.ts';
import { codeActions, parseLineRanges } from './code.ts';

const html = (s: string) => renderMarkdown(s).html;

describe('parseLineRanges', () => {
	it('parses singles and ranges and skips junk', () => {
		expect(parseLineRanges('1, 3-5,x,7')).toEqual([[1, 1], [3, 5], [7, 7]]);
		expect(parseLineRanges('5-3,0')).toEqual([]);
	});
});

describe('code blocks', () => {
	it('highlights with Prism and shows the language and buttons', () => {
		const out = html('```js\nconst a = 1;\n```');
		expect(out).toContain('<div class="markdown-code__lang">js</div>');
		expect(out).toContain('class="token keyword"');
		expect(out).toContain('data-code-action="copy"');
		expect(out).toContain('language-js');
	});
	it('falls back to js for unknown languages and escapes the name', () => {
		const out = html('```<b>x\nfoo\n```');
		expect(out).toContain('language-js');
		expect(out).toContain('&lt;b&gt;x');
	});
	it('highlights lines given as {1,3-4}', () => {
		const out = html('```js {1,3-4}\na\nb\nc\nd\n```');
		expect(out).toContain('--from:1;--count:1');
		expect(out).toContain('--from:3;--count:2');
		expect(out).toContain('<div class="markdown-code__lang">js</div>');
	});
	it('escapes html in code', () => {
		expect(html('```html\n<script>alert(1)</script>\n```')).not.toContain('<script>');
	});
	it('highlights several languages the old viewer supported', () => {
		for (const lang of ['ts', 'typescript', 'bash', 'cpp', 'csharp', 'css', 'json', 'python', 'sql', 'yaml', 'powershell', 'markdown', 'java', 'lisp']) {
			expect(html('```' + lang + '\nx\n```'), lang).toContain(`language-${lang}`);
		}
	});
});

describe('codeActions', () => {
	it('wraps and cleans up', () => {
		const root = document.createElement('div');
		root.innerHTML = html('```js\na\n```');
		const off = codeActions(root);
		const block = root.querySelector('.markdown-code')!;
		root.querySelector<HTMLElement>('[data-code-action="wrap"]')!.click();
		expect(block.classList.contains('code-wrapped')).toBe(true);
		off();
		root.querySelector<HTMLElement>('[data-code-action="wrap"]')!.click();
		expect(block.classList.contains('code-wrapped')).toBe(true);
	});
});
