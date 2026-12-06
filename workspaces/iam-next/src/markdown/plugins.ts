// markdown-it plugins of the old viewer that need no DOM and no framework.
import type MarkdownIt from 'markdown-it';
import type { Token } from 'markdown-it';
import sub from 'markdown-it-sub';
import sup from 'markdown-it-sup';
import ins from 'markdown-it-ins';
import mark from 'markdown-it-mark';
import abbr from 'markdown-it-abbr';
import deflist from 'markdown-it-deflist';
import footnote from 'markdown-it-footnote';
import container from 'markdown-it-container';
import { imageSize } from './imsize.ts';
import { math } from './math.ts';
import { lisp } from './lisp.ts';
import { mermaid } from './mermaid.ts';
import { codeBlocks } from './code.ts';
import video from 'markdown-it-video';
import { full as emoji } from 'markdown-it-emoji';

const TODO = /^\[( |x|X|)\] /;

/**
 * GitHub style task lists: `- [ ] todo`, `- [x] done`. Checkboxes are enabled (as in the old viewer) and wrapped
 * with their text in a `<label>`, so clicking the text toggles the box. Unlike the old plugin the label keeps the
 * inline formatting of the item (the old one re-inserted the raw source text).
 */
export function taskLists(md: MarkdownIt): void {
	let counter = 0;
	md.core.ruler.after('inline', 'task-lists', (state) => {
		const tokens = state.tokens;
		for (let i = 2; i < tokens.length; i++) {
			const inline = tokens[i]!;
			if (inline.type !== 'inline' || tokens[i - 1]!.type !== 'paragraph_open' || tokens[i - 2]!.type !== 'list_item_open') continue;
			const m = TODO.exec(inline.content);
			const first = inline.children?.[0];
			if (!m || !first || first.type !== 'text' || !first.content.startsWith(m[0])) continue;

			first.content = first.content.slice(m[0].length);
			inline.content = inline.content.slice(m[0].length);

			const id = `task-item-${++counter}`;
			const html = (content: string): Token => Object.assign(new state.Token('html_inline', '', 0), { content });
			const checked = m[1] === 'x' || m[1] === 'X' ? ' checked=""' : '';
			inline.children!.unshift(
				html(`<input class="task-list-item-checkbox" id="${id}"${checked} type="checkbox">`),
				html(`<label class="task-list-item-label" for="${id}">`),
			);
			inline.children!.push(html('</label>'));

			tokens[i - 2]!.attrJoin('class', 'task-list-item enabled');
			for (let j = i - 3; j >= 0; j--) {
				if (tokens[j]!.level === tokens[i - 2]!.level - 1 && tokens[j]!.nesting === 1) {
					if (!tokens[j]!.attrGet('class')?.includes('contains-task-list')) tokens[j]!.attrJoin('class', 'contains-task-list');
					break;
				}
			}
		}
	});
}

/** `::: warning Title` ... `:::` renders `<div class="warning"><b>Title</b>...</div>` (old `ContainerPlugin`). */
export function warningContainer(md: MarkdownIt, name = 'warning'): void {
	const regex = new RegExp(`^${name}\\s*(.*)$`);
	md.use(container, name, {
		validate: (params: string) => regex.test(params.trim()),
		render: (tokens: Token[], idx: number) => {
			const token = tokens[idx]!;
			if (token.nesting !== 1) return '</div>\n';
			const title = regex.exec(token.info.trim())?.[1] ?? '';
			return `<div class="${name}">${title ? `<b>${md.utils.escapeHtml(title)}</b>` : ''}\n`;
		},
	});
}

/** Everything the old viewer used from the npm plugins, plus the two small ones above. */
/** Images load when they come near the viewport (native lazy loading; replaces the old `lozad` observer). */
export function lazyImages(md: MarkdownIt): void {
	md.core.ruler.push('lazy_images', (state) => {
		for (const block of state.tokens) {
			for (const token of block.children ?? []) {
				if (token.type !== 'image') continue;
				if (token.attrIndex('loading') < 0) token.attrPush(['loading', 'lazy']);
				if (token.attrIndex('decoding') < 0) token.attrPush(['decoding', 'async']);
			}
		}
	});
}

export function useBasicPlugins(md: MarkdownIt): void {
	md.use(sub).use(sup).use(ins).use(mark).use(abbr).use(deflist).use(footnote).use(emoji).use(imageSize).use(video, { youtube: { width: 640, height: 390 } }).use(codeBlocks).use(lisp).use(mermaid).use(math).use(taskLists).use(lazyImages).use(warningContainer);
}
