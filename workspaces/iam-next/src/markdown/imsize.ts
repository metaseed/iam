// Image sizes, in the two places the old plugin (`markdown-it-imsize`) accepted them:
//   ![alt =400x](src "title")      in the alt text, anywhere: `=400x`, `=x300`, `=*300`, `=300`, `=10%*300`, `=200*`
//   ![alt](src "title" =400x300)   after the link destination and optional title
//   ![alt =200*][id]               alt text size with a reference link
// The size is removed from the alt text. Sizes in the alt text win over the one after the link.
// The npm package pulls in the node-only `image-size`, which cannot load in the browser, so this is a small rule that
// handles only images that have a size; everything else is left to markdown-it's own image rule.
import type { MarkdownIt } from 'markdown-it';

export interface Size {
	width: string;
	height: string;
}

const SIZE = '=(\\d*%?)(?:[x*](\\d*%?))?';
const IN_ALT = new RegExp(`(^|\\s)${SIZE}(?=\\s|$)`);
const AFTER = new RegExp(`^${SIZE}`);

/** `=300x200`, `=300x`, `=x200`, `=*200`, `=200` (width only), at `pos`. Percentages are allowed. */
export function parseSize(src: string, pos: number, max: number): (Size & { pos: number }) | undefined {
	const m = AFTER.exec(src.slice(pos, max));
	if (!m || (!m[1] && !m[2])) return undefined;
	return { width: m[1] ?? '', height: m[2] ?? '', pos: pos + m[0].length };
}

/** Finds a size in alt text and returns it with the alt text without it. */
export function takeAltSize(label: string): { size?: Size; alt: string } {
	const m = IN_ALT.exec(label);
	if (!m || (!m[2] && !m[3])) return { alt: label };
	const alt = (label.slice(0, m.index) + (m[1] && m.index > 0 ? ' ' : '') + label.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
	return { size: { width: m[2] ?? '', height: m[3] ?? '' }, alt };
}

const px = (v: string) => (v.endsWith('%') ? v : `${v}px`);

export function imageSize(md: MarkdownIt): void {
	md.inline.ruler.before('image', 'image_size', (state, silent) => {
		const src = state.src;
		const max = state.posMax;
		if (src.charCodeAt(state.pos) !== 0x21 /* ! */ || src.charCodeAt(state.pos + 1) !== 0x5b /* [ */) return false;
		const labelStart = state.pos + 2;
		const labelEnd = md.helpers.parseLinkLabel(state, state.pos + 1, false);
		if (labelEnd < 0) return false;

		const skipSpaces = (p: number) => {
			while (p < max && (src.charCodeAt(p) === 0x20 || src.charCodeAt(p) === 0x0a)) p++;
			return p;
		};
		const label = src.slice(labelStart, labelEnd);
		const { size: altSize, alt } = takeAltSize(label);
		let size: Size | undefined = altSize;
		let href = '';
		let title = '';
		let pos = labelEnd + 1;

		if (src.charCodeAt(pos) === 0x28 /* ( */) {
			pos = skipSpaces(pos + 1);
			const dest = md.helpers.parseLinkDestination(src, pos, max);
			if (!dest.ok) return false;
			href = md.normalizeLink(dest.str);
			if (!md.validateLink(href)) return false;
			pos = dest.pos;
			const afterDest = pos;
			pos = skipSpaces(pos);
			const t = md.helpers.parseLinkTitle(src, pos, max);
			if (pos < max && pos !== afterDest && t.ok) {
				title = t.str;
				pos = skipSpaces(t.pos);
			}
			if (src.charCodeAt(pos - 1) === 0x20) {
				const after = parseSize(src, pos, max);
				if (after) {
					size ??= after;
					pos = skipSpaces(after.pos);
				}
			}
			if (src.charCodeAt(pos) !== 0x29 /* ) */) return false;
			pos++;
		} else {
			// reference style: ![alt =200*][id], ![alt =200*][], ![alt =200*]
			if (!altSize || !state.env.references) return false;
			pos = skipSpaces(pos);
			let id = alt;
			if (src.charCodeAt(pos) === 0x5b /* [ */) {
				const end = md.helpers.parseLinkLabel(state, pos);
				if (end >= 0) {
					id = src.slice(pos + 1, end) || alt;
					pos = end + 1;
				} else pos = labelEnd + 1;
			} else pos = labelEnd + 1;
			const ref = state.env.references[md.utils.normalizeReference(id)] as { href: string; title?: string } | undefined;
			if (!ref) return false;
			href = ref.href;
			title = ref.title ?? '';
		}
		if (!size) return false; // no size anywhere: markdown-it's own rule

		if (!silent) {
			const children: ReturnType<typeof state.push>[] = [];
			const inner = new state.md.inline.State(alt, state.md, state.env, children);
			inner.md.inline.tokenize(inner);
			const token = state.push('image', 'img', 0);
			token.attrs = [['src', href], ['alt', '']];
			token.children = children;
			token.content = alt;
			if (title) token.attrs.push(['title', title]);
			if (size.width) token.attrs.push(['width', size.width]);
			if (size.height) token.attrs.push(['height', size.height]);
			// The attributes alone lose against a stylesheet's `height: auto`, so the size is also set as a style.
			const css = [size.width && `width:${px(size.width)}`, size.height && `height:${px(size.height)}`].filter(Boolean).join(';');
			if (css) token.attrs.push(['style', css]);
		}
		state.pos = pos;
		return true;
	});
}
