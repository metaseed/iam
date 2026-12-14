// `[[toc]]` on a line of its own: an inline table of contents at that place of the doc (the old `toc` markdown-it plugin).
// It lists the h2-h4 headings of the whole doc as nested links to their ids, wherever the marker sits. The links are
// built while rendering, after the core rules gave the headings their ids, so they always match the ids in the html.
import type { MarkdownIt, Token } from 'markdown-it';
import { svgIcon } from '@std-ui/components';
import '../../../../ui/icons.ts';

const MARKER = /^\[\[toc\]\]$/i;
/** The levels listed, as in the old plugin. */
const LEVELS = [2, 3, 4];

interface Entry {
	level: number;
	id: string;
	text: string;
}

// The whole token stream of a render, by its env (renderer rules only see their own block's tokens when the preview
// renders the doc block by block).
const streams = new WeakMap<object, Token[]>();

function headingsOf(tokens: readonly Token[]): Entry[] {
	const found: Entry[] = [];
	tokens.forEach((token, i) => {
		const inline = tokens[i + 1];
		if (token.type !== 'heading_open' || inline?.type !== 'inline') return;
		const level = Number(token.tag.slice(1));
		const id = String(token.attrGet('id') ?? '');
		if (!LEVELS.includes(level) || !id) return;
		let permalink = false; // the hover link `#` that the heading_ids rule appended is not part of the title
		const text = (inline.children ?? [])
			.map((c) => {
				if (c.type === 'link_open') permalink = c.attrGet('class') === 'deep-link';
				if (c.type === 'link_close') return ((permalink = false), '');
				return !permalink && (c.type === 'text' || c.type === 'code_inline') ? c.content : '';
			})
			.join('')
			.trim();
		found.push({ level, id, text });
	});
	return found;
}

/** Nested `<ul>`: a heading deeper than the one before opens a list inside that item; a shallower one closes lists. */
export function tocHtml(entries: readonly Entry[], escape: (s: string) => string): string {
	if (!entries.length) return '';
	let html = '';
	const open: number[] = []; // the level of each list that is open
	for (const e of entries) {
		if (!open.length) {
			html += '<ul>';
			open.push(e.level);
		} else if (e.level > open.at(-1)!) {
			html += '<ul>';
			open.push(e.level);
		} else {
			html += '</li>';
			while (open.length > 1 && e.level < open.at(-1)!) {
				html += '</ul></li>';
				open.pop();
			}
		}
		html += `<li><a href="#${escape(e.id)}">${escape(e.text)}</a>`;
	}
	return html + '</li>' + '</ul></li>'.repeat(open.length - 1) + '</ul>';
}

export function tocMarkdown(md: MarkdownIt): void {
	md.block.ruler.before('paragraph', 'toc', (state, startLine, _endLine, silent) => {
		const start = state.bMarks[startLine]! + state.tShift[startLine]!;
		const line = state.src.slice(start, state.eMarks[startLine]!).trim();
		if (state.sCount[startLine]! - state.blkIndent >= 4 || !MARKER.test(line)) return false;
		if (silent) return true;
		const token = state.push('toc', 'nav', 0);
		token.block = true;
		token.markup = '[[toc]]';
		token.map = [startLine, startLine + 1];
		state.line = startLine + 1;
		return true;
	}, { alt: ['paragraph', 'reference', 'blockquote', 'list'] });

	md.core.ruler.push('toc_stream', (state) => {
		streams.set(state.env as object, state.tokens);
	});

	md.renderer.rules.toc = (_tokens, _idx, _options, env) => {
		const list = tocHtml(headingsOf(streams.get(env as object) ?? []), md.utils.escapeHtml);
		const body = list && `<details open><summary>${svgIcon('list-bullet')}Contents</summary>${list}</details>`;
		return `<nav class="table-of-contents" aria-label="Table of contents">${body}</nav>\n`;
	};
}
