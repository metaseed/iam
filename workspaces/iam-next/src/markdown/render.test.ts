import { describe, expect, it } from 'vitest';
import { renderBlocks, renderMarkdown, slugify, splitHeadMeta } from './render.ts';

describe('splitHeadMeta', () => {
	it('parses the leading yaml block', () => {
		const { meta, body } = splitHeadMeta('---\nauthor: a\ntag: [x, y]\n---\n# Hi');
		expect(meta).toEqual({ author: 'a', tag: ['x', 'y'] });
		expect(body).toBe('# Hi');
	});
	it('parses the block after the title line and keeps the title in the body (real doc layout)', () => {
		const { meta, body } = splitHeadMeta('# Workspace\n---\nauthor: a\ntag: []\n---\ntext');
		expect(meta).toEqual({ author: 'a', tag: [] });
		expect(body).toBe('# Workspace\ntext');
	});
	it('accepts blank lines before the title line (doc 312 starts with one)', () => {
		const { meta, body } = splitHeadMeta('\n# Auto Sync\n---\nauthor: a\nenable: [toc]\n---\n## Goal');
		expect(meta).toEqual({ author: 'a', enable: ['toc'] });
		expect(body).toBe('\n# Auto Sync\n## Goal');
	});
	it('returns the source unchanged without head meta', () => {
		expect(splitHeadMeta('# Hi')).toEqual({ meta: {}, body: '# Hi' });
	});
});

describe('renderMarkdown', () => {
	it('renders html and exposes meta', () => {
		const { html, meta } = renderMarkdown('---\ntag: [t]\n---\n# Title\n\ntext');
		expect(html).toContain('<h1 id="title">Title<a class="deep-link"');
		expect(meta.tag).toEqual(['t']);
	});
});

describe('heading ids', () => {
	it('gives headings unique ids', () => {
		const { html } = renderMarkdown('# Doc\n\n## Setup\n\n### Setup\n\n## 中文 标题\n\n## `code` here');
		for (const id of ['doc', 'setup', 'setup-1', '中文-标题', 'code-here']) expect(html).toContain(`id="${id}"`);
	});
	it('slugify falls back for symbol-only headings', () => {
		expect(slugify('  A  b! ')).toBe('a-b');
		expect(slugify('!!!')).toBe('section');
	});
});

describe('renderBlocks with raw html containers', () => {
	const src = '# T\n\n<details>\n<summary>Click</summary>\n\n## Heading\n\n1. a\n2. b\n\n</details>\n\nafter';

	it('keeps a <details> and the markdown inside it in one block', () => {
		const { blocks } = renderBlocks(src);
		const details = blocks.find((b) => b.includes('<details>'))!;
		expect(details).toContain('</details>');
		expect(details).toContain('<h2');
		expect(details).toContain('<li>b</li>');
		expect(blocks.at(-1)).toContain('after');
	});

	it('still joins to the same html as renderMarkdown', () => {
		expect(renderBlocks(src).blocks.join('')).toBe(renderMarkdown(src).html);
	});

	it('splits again once the container is closed, and ignores comments and self-closed tags', () => {
		expect(renderBlocks('<div>x</div>\n\nb\n\nc').blocks).toHaveLength(3);
		expect(renderBlocks('<!-- <div> -->\n\nb\n\nc').blocks).toHaveLength(3);
		expect(renderBlocks('<div/>\n\nb').blocks).toHaveLength(2);
	});
});
