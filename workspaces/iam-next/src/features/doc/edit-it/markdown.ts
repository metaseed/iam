// The pencils in the html. With `env.editIt` set, a pencil `<a class="edit-it" data-line="n">` is put after the text of
// each paragraph, heading, list item and table row (in its first cell), and in the toolbar of each code block (all fences are marked with `data-line`).
// `n` is the 1-based source line (head meta included) for `'absolute'`; for `'relative'` (the editor preview) it is
// `+k`, the lines from the start of the top-level block, so a block's html does not change when lines above it move.
import type { MarkdownIt } from 'markdown-it';
import { svgIcon } from '@std-ui/components';
import type { RenderEnv } from '../feature.ts';

const pencil = (line: string, extra = '', title = 'Edit') =>
	`<a class="edit-it${extra}" href="#edit" data-line="${line}" title="${title}" aria-label="${title}">${svgIcon('edit')}</a>`;

export function editItMarkdown(md: MarkdownIt): void {
	md.core.ruler.push('edit_it', (state) => {
		const env = state.env as RenderEnv;
		if (!env.editIt) return;
		const skip = env.skip;
		let base = 0;
		let row: number | undefined; // source line of the table row whose first cell has not got its pencil yet
		const line = (n: number) => (env.editIt === 'relative' ? `+${Math.max(0, n - base)}` : String((skip && n >= skip.at ? n + skip.count : n) + 1));
		state.tokens.forEach((token, i) => {
			if (token.level === 0 && token.nesting >= 0 && token.map) base = token.map[0];
			if (token.type === 'fence' && token.map) token.attrSet('data-line', line(token.map[0]));
			if (token.type === 'tr_open' && token.map) row = token.map[0];
			const before = state.tokens[i - 1]?.type;
			if (token.type === 'inline' && row !== undefined && (before === 'th_open' || before === 'td_open')) {
				token.children?.push(Object.assign(new state.Token('html_inline', '', 0), { content: pencil(line(row)) }));
				row = undefined;
				return;
			}
			if (token.type !== 'inline' || !token.map || (before !== 'paragraph_open' && before !== 'heading_open')) return;
			token.children?.push(Object.assign(new state.Token('html_inline', '', 0), { content: pencil(line(token.map[0])) }));
		});
	});

	// Fences are drawn by custom rules (code, math, mermaid) that ignore token attributes: mark their first tag, and
	// give code blocks the pencil in their toolbar. Registered last, so this wraps the others.
	const drawFence = md.renderer.rules.fence!;
	md.renderer.rules.fence = (tokens, idx, options, env, self) => {
		const html = drawFence(tokens, idx, options, env, self);
		const line = tokens[idx]!.attrGet('data-line') as string | null;
		if (!line) return html;
		return html.replace(/^<(\w+)/, `<$1 data-line="${line}"`).replace('<div class="code-buttons">', `<div class="code-buttons">${pencil(line, ' code-button', 'Edit code')}`);
	};
}