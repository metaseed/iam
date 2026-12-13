import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { describe, expect, it } from 'vitest';
import { hostEnv } from '../feature.ts';
import { renderBlocks, renderMarkdown } from '../../../markdown/render.ts';
import { features } from '../index.ts';
import { attachEditItEditor } from './editor.ts';
import { goToLine } from './go-to-line.ts';

const view = (src: string, options?: object) => renderMarkdown(src, { ...hostEnv(features, 'view'), ...options });
const pencils = (html: string) => [...html.matchAll(/class="edit-it[^"]*" href="#edit" data-line="(\d+)"/g)].map((m) => Number(m[1]));

describe('edit-it markdown', () => {
	it('adds nothing without the host env', () => {
		expect(renderMarkdown('# T\n\ntext').html).not.toContain('edit-it');
	});
	it('gives paragraphs, headings and list items their 1-based source line', () => {
		expect(pencils(view('# Title\n\nfirst\n\n- a\n- b\n').html)).toEqual([1, 3, 5, 6]);
	});
	it('puts a pencil in the toolbar of a code block, and counts the head meta', () => {
		const { html } = view('# T\n---\ntag: [x]\n---\n\n```js\nlet a;\n```\n');
		expect(html).toContain('<div data-line="6" class="markdown-code">');
		expect(pencils(html)).toEqual([1, 6]);
		expect(html).toContain('class="edit-it code-button"');
	});
	it('gives each table row a pencil, in its first cell', () => {
		const html = view('intro\n\n| h1 | h2 |\n|---|---|\n| a | b |\n| c | d |\n').html;
		expect(pencils(html)).toEqual([1, 3, 5, 6]);
		expect(html).toMatch(/<td>c<a class="edit-it"/);
	});
	it('in the preview counts lines from the start of the block, so a block keeps its html when lines move', () => {
		const env = hostEnv(features, 'preview');
		const a = renderBlocks('first\n\n- x\n- y\n', env);
		const b = renderBlocks('new line\n\nfirst\n\n- x\n- y\n', env);
		expect([...a.blocks[1]!.matchAll(/data-line="([^"]+)"/g)].map((m) => m[1])).toEqual(['+0', '+1']);
		expect(b.blocks.slice(1)).toEqual(a.blocks);
	});
});

describe('goToLine', () => {
	it('puts the cursor at the start of the line, clamped to the document', () => {
		const v = new EditorView({ state: EditorState.create({ doc: 'a\nbb\nccc' }), parent: document.body });
		goToLine(v, 2);
		expect(v.state.selection.main.head).toBe(2);
		goToLine(v, 99);
		expect(v.state.selection.main.head).toBe(5);
		v.destroy();
	});
});

describe('clicking a pencil in the editor preview', () => {
	const source = '---\ntag: [x]\n---\n# Title\n\nintro\n\n- a\n- b\n\n| h |\n|---|\n| r1 |\n| r2 |\n\n```js\nlet a;\n```\n';
	const line = (v: EditorView) => v.state.doc.lineAt(v.state.selection.main.head).number;

	async function setup() {
		const { blocks, lines } = renderBlocks(source, hostEnv(features, 'preview'));
		const host = document.createElement('div');
		host.innerHTML = blocks.join('');
		document.body.append(host);
		const view = new EditorView({ state: EditorState.create({ doc: source }), parent: document.body });
		const elements = [...host.children] as HTMLElement[];
		const stop = attachEditItEditor({ host, view, blocks: { elements: () => elements } as never, lines: () => lines, showEditor: () => {}, query: () => undefined });
		const click = async (text: string) => {
			const owner = [...host.querySelectorAll('li, td, p, h1')].find((e) => e.firstChild?.textContent === text)!;
			owner.querySelector<HTMLElement>('.edit-it')!.click();
			await new Promise((r) => requestAnimationFrame(r));
			return line(view);
		};
		return { click, host, view, stop };
	}

	it('moves the cursor to the source line of the clicked paragraph, list item, table row and code block', async () => {
		const { click, host, view, stop } = await setup();
		expect(await click('Title')).toBe(4);
		expect(await click('intro')).toBe(6);
		expect(await click('b')).toBe(9);
		expect(await click('r2')).toBe(14);
		const code = host.querySelector<HTMLElement>('a.edit-it.code-button')!;
		code.click();
		await new Promise((r) => requestAnimationFrame(r));
		expect(line(view)).toBe(16);
		stop();
		view.destroy();
		host.remove();
	});
});