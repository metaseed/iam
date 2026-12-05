// `![alt](src "title" =100x50)`: image size after the link destination (and optional title).
// The npm `markdown-it-imsize` pulls in the node-only `image-size` package, which cannot load in the browser, so this
// is a small rule that handles only images with a size. Everything else is left to markdown-it's own image rule.
import type MarkdownIt from 'markdown-it';

/** `=300x200`, `=300x`, `=x200`, `=200` (width only), at `pos`. Percentages are allowed. */
export function parseSize(src: string, pos: number, max: number): { width: string; height: string; pos: number } | undefined {
	const m = /^=(\d*%?)(?:[x*](\d*%?))?/.exec(src.slice(pos, max));
	if (!m || m[0].length === 1 || (!m[1] && !m[2])) return undefined;
	return { width: m[1] ?? '', height: m[2] ?? '', pos: pos + m[0].length };
}

export function imageSize(md: MarkdownIt): void {
	md.inline.ruler.before('image', 'image_size', (state, silent) => {
		const src = state.src;
		const max = state.posMax;
		if (src.charCodeAt(state.pos) !== 0x21 /* ! */ || src.charCodeAt(state.pos + 1) !== 0x5b /* [ */) return false;
		const labelStart = state.pos + 2;
		const labelEnd = md.helpers.parseLinkLabel(state, state.pos + 1, false);
		if (labelEnd < 0 || src.charCodeAt(labelEnd + 1) !== 0x28 /* ( */) return false;

		const skipSpaces = (p: number) => {
			while (p < max && (src.charCodeAt(p) === 0x20 || src.charCodeAt(p) === 0x0a)) p++;
			return p;
		};
		let pos = skipSpaces(labelEnd + 2);
		const dest = md.helpers.parseLinkDestination(src, pos, max);
		if (!dest.ok) return false;
		const href = md.normalizeLink(dest.str);
		if (!md.validateLink(href)) return false;
		pos = dest.pos;
		const afterDest = pos;
		pos = skipSpaces(pos);

		let title = '';
		const t = md.helpers.parseLinkTitle(src, pos, max);
		if (pos < max && pos !== afterDest && t.ok) {
			title = t.str;
			pos = skipSpaces(t.pos);
		}
		if (src.charCodeAt(pos - 1) !== 0x20) return false; // the size must follow a space
		const size = parseSize(src, pos, max);
		if (!size) return false;
		pos = skipSpaces(size.pos);
		if (src.charCodeAt(pos) !== 0x29 /* ) */) return false;
		pos++;

		if (!silent) {
			const children: ReturnType<typeof state.push>[] = [];
			const inner = new state.md.inline.State(src.slice(labelStart, labelEnd), state.md, state.env, children);
			inner.md.inline.tokenize(inner);
			const token = state.push('image', 'img', 0);
			token.attrs = [['src', href], ['alt', '']];
			token.children = children;
			token.content = src.slice(labelStart, labelEnd);
			if (title) token.attrs.push(['title', title]);
			if (size.width) token.attrs.push(['width', size.width]);
			if (size.height) token.attrs.push(['height', size.height]);
		}
		state.pos = pos;
		return true;
	});
}
