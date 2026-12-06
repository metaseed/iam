// Inline lisp (old `lisp.ts` plugin): `*( ... )*` in a paragraph is evaluated and its result is put in the page as html.
// The expression ends at the first `)*` where the parentheses balance. An error renders as a visible `lisp-error`
// span (the old plugin logged it and returned the error object, which printed as `[object Object]`).
import type MarkdownIt from 'markdown-it';
import type { StateInline } from 'markdown-it';
import { execute } from '../lib/littlelisp.ts';

const MARKER = /\*\([\s\S]*?\)\*/gm;
const balanced = (s: string) => {
	let n = 0;
	for (const ch of s) {
		if (ch === '(') n++;
		else if (ch === ')') n--;
	}
	return n === 0;
};

export function lisp(md: MarkdownIt): void {
	md.inline.ruler.before('emphasis', 'lisp', (state: StateInline, silent: boolean) => {
		if (silent) return false;
		const start = state.pos;
		if (state.src.charCodeAt(start) !== 0x2a /* * */ || state.src.charCodeAt(start + 1) !== 0x28 /* ( */) return false;
		MARKER.lastIndex = start;
		const match = MARKER.exec(state.src);
		// Only a match that starts here counts (the old one used the global regex and could match later text).
		if (!match || match.index !== start || !balanced(match[0])) return false;
		state.pos += match[0].length;
		const token = state.push('lisp_body', 'lisp-body', 0);
		token.content = match[0].slice(1, -1);
		return true;
	});

	md.renderer.rules.lisp_body = (tokens, idx) => {
		try {
			const r = execute(tokens[idx]!.content);
			return r === undefined || r === null ? '' : Array.isArray(r) ? r.join('') : String(r);
		} catch (e) {
			console.error(e);
			return `<span class="lisp-error">${md.utils.escapeHtml(String(e instanceof Error ? e.message : e))}</span>`;
		}
	};
}
