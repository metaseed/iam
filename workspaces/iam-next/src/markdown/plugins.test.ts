import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './render.ts';

const html = (s: string) => renderMarkdown(s).html;

describe('basic plugins', () => {
	it('sub, sup, ins, mark', () => {
		const out = html('H~2~O x^2^ ++new++ ==hot==');
		expect(out).toContain('<sub>2</sub>');
		expect(out).toContain('<sup>2</sup>');
		expect(out).toContain('<ins>new</ins>');
		expect(out).toContain('<mark>hot</mark>');
	});
	it('emoji, abbr, definition list, footnote', () => {
		expect(html(':smile:')).toContain('😄');
		expect(html('*[HTML]: Hyper Text\n\nHTML')).toContain('<abbr title="Hyper Text">HTML</abbr>');
		expect(html('Term\n: Meaning')).toContain('<dl>');
		const fn = html('text[^1]\n\n[^1]: note');
		expect(fn).toContain('footnote-ref');
		expect(fn).toContain('note');
	});
});

describe('task lists', () => {
	it('renders enabled checkboxes inside labels and keeps inline formatting', () => {
		const out = html('- [ ] open **bold**\n- [x] done\n- plain');
		expect(out).toContain('<ul class="contains-task-list">');
		expect(out).toContain('<li class="task-list-item enabled">');
		expect(out).toMatch(/<input class="task-list-item-checkbox" id="(task-item-\d+)" type="checkbox"><label class="task-list-item-label" for="\1">open <strong>bold<\/strong><\/label>/);
		expect(out).toContain('checked=""');
		expect(out).toContain('<li>plain</li>');
	});
	it('gives every checkbox its own id and handles nested lists', () => {
		const out = html('- [ ] a\n  - [x] b');
		const ids = [...out.matchAll(/id="(task-item-\d+)"/g)].map((m) => m[1]);
		expect(new Set(ids).size).toBe(2);
		expect(out.match(/contains-task-list/g)).toHaveLength(2);
	});
	it('ignores brackets that are not at the start of an item', () => {
		expect(html('- text [ ] more')).not.toContain('checkbox');
	});
});

describe('warning container', () => {
	it('renders a titled box and escapes the title', () => {
		const out = html('::: warning <Careful>\nbody\n:::');
		expect(out).toContain('<div class="warning"><b>&lt;Careful&gt;</b>');
		expect(out).toContain('body');
		expect(out).toContain('</div>');
	});
	it('omits the heading without a title', () => {
		expect(html('::: warning\nx\n:::')).toContain('<div class="warning">\n');
	});
});

describe('images, video, deep links', () => {
	it('imsize sets width and height', () => {
		expect(html('![a](x.png =100x50)')).toMatch(/width="100".*height="50"|height="50".*width="100"/);
	});
	it('video embeds youtube', () => {
		expect(html('@[youtube](dQw4w9WgXcQ)')).toContain('youtube.com/embed/dQw4w9WgXcQ');
	});
	it('headings get a deep link', () => {
		expect(html('## Hi')).toContain('<a class="deep-link" href="#hi"');
	});
});

describe('image size details', () => {
	it('handles title and percent, leaves plain images to markdown-it', () => {
		const a = html('![x](a.png "T" =50%x)');
		expect(a).toContain('width="50%"');
		expect(a).toContain('title="T"');
		expect(a).not.toContain('height');
		expect(html('![x](a.png)')).toContain('<img src="a.png" alt="x" loading="lazy" decoding="async">');
	});
});
describe('lazy images', () => {
	it('marks plain and sized images', () => {
		const out = html('![a](x.png) ![b =40x](y.png)');
		expect(out.match(/loading="lazy"/g)?.length).toBe(2);
		expect(out.match(/decoding="async"/g)?.length).toBe(2);
	});
});
