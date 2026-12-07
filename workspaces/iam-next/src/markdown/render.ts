// Framework-free markdown pipeline. Phase 0 includes only markdown-it core + front-matter ("head meta");
// the ~20 plugins of the old viewer are ported in Phase 4.
import MarkdownIt from 'markdown-it';
import { load } from 'js-yaml';
import { useBasicPlugins } from './plugins.ts';

export interface HeadMeta {
	author?: string;
	version?: string;
	tag?: string[];
	subPage?: number[];
	enable?: string[];
}

/**
 * Splits the `---` yaml block (head meta) from the body. As in the old `getHeadMeta`, the block normally follows the
 * first line (`# Title`), so the title line is kept in the body; a block at the very start is accepted too.
 */
export function splitHeadMeta(source: string): { meta: HeadMeta; body: string; skip?: { at: number; count: number } } {
	const m = /^((?:[ \t]*\r?\n)*[^\n]*\r?\n)?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
	if (!m) return { meta: {}, body: source };
	const lines = (s: string) => s.split('\n').length - 1;
	// body line `at` and later are `count` lines further down in the source (the yaml block was removed)
	const skip = { at: lines(m[1] ?? ''), count: lines(m[0]) - lines(m[1] ?? '') };
	let meta: HeadMeta = {};
	try {
		meta = (load(m[2]!, { json: true }) as HeadMeta | null) ?? {};
	} catch {
		/* malformed head meta: render the body anyway */
	}
	return { meta, body: (m[1] ?? '') + source.slice(m[0].length), skip };
}

export interface TocItem {
	/** 1-6 */
	level: number;
	id: string;
	text: string;
}

/** Heading text to an id: lower case, spaces to `-`, letters (any script), digits, `_` and `-` kept. */
export function slugify(text: string): string {
	return text.trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '') || 'section';
}

const md = new MarkdownIt({ html: true, linkify: true, typographer: true });
// linkify-it v6 (markdown-it 15) turned fuzzy links off; keep bare `example.com` linkified.
md.linkify.set({ fuzzyLink: true });
useBasicPlugins(md);

// Gives every heading a unique `id`, so deep links work from the first render.
md.core.ruler.push('heading_ids', (state) => {
	const used = new Map<string, number>();
	state.tokens.forEach((token, i) => {
		if (token.type !== 'heading_open') return;
		const text = (state.tokens[i + 1]?.children ?? []).map((c) => (c.type === 'text' || c.type === 'code_inline' ? c.content : '')).join('');
		const base = slugify(text);
		const n = used.get(base) ?? 0;
		used.set(base, n + 1);
		const id = n === 0 ? base : `${base}-${n}`;
		token.attrSet('id', id);
		// Hover link to the heading (old `anchor` permalink); the href is relative to the document URL.
		const mk = (type: string, tag: string, nesting: 1 | 0 | -1) => new state.Token(type, tag, nesting);
		const open = mk('link_open', 'a', 1);
		open.attrs = [['class', 'deep-link'], ['href', `#${id}`], ['aria-label', 'Link to this heading']];
		const symbol = mk('text', '', 0);
		symbol.content = '#';
		state.tokens[i + 1]?.children?.push(open, symbol, mk('link_close', 'a', -1));
	});
});

/**
 * Renders the whole body once, then returns the html of each top-level block (paragraph, list, fence, ...) in
 * order. Rendering the whole doc first keeps footnotes, reference links and definition lists working; only the
 * output is split. Joining the blocks gives the same html as `renderMarkdown`.
 */
export function renderBlocks(source: string): { blocks: string[]; lines: number[]; meta: HeadMeta } {
	const { meta, body, skip } = splitHeadMeta(source);
	const env = {};
	const tokens = md.parse(body, env);
	const blocks: string[] = [];
	// 0-based line of the source where each block starts (for scroll sync); kept apart from the html so that a
	// line shift does not make every later block look changed
	const lines: number[] = [];
	const toSource = (n: number) => (skip && n >= skip.at ? n + skip.count : n);
	let start = 0;
	// markdown-it-footnote gives the tokens inside its section level 0 too; keep the whole section as one block
	let inFootnotes = false;
	tokens.forEach((token, i) => {
		if (token.type === 'footnote_block_open') inFootnotes = true;
		const closes = token.type === 'footnote_block_close';
		if (closes) inFootnotes = false;
		if ((closes || !inFootnotes) && token.level === 0 && token.nesting <= 0) {
			const map = tokens.slice(start, i + 1).find((tk) => tk.map)?.map;
			// never before the previous block: the footnote section's inner tokens report lines out of order
			lines.push(Math.max(lines[lines.length - 1] ?? 0, map ? toSource(map[0]) : 0));
			blocks.push(md.renderer.render(tokens.slice(start, i + 1), md.options, env));
			start = i + 1;
		}
	});
	return { blocks, lines, meta };
}

export function renderMarkdown(source: string): { html: string; meta: HeadMeta } {
	const { meta, body } = splitHeadMeta(source);
	return { html: md.render(body), meta };
}
