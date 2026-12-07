// Math, with the same syntax as the old viewer (`markdown-it-latex`):
//   inline code `$E = mc^2$`           KaTeX
//   inline code `@1/2 + 1/3@`          AsciiMath
//   fenced block ```math               KaTeX (display mode)
//   fenced block ```AsciiMath          AsciiMath (display mode)
// Errors render as the source text with an error class instead of throwing.
import type { MarkdownIt } from 'markdown-it';
import katex from 'katex';
import asciiMathModule from 'asciimath-to-latex';

// The package is CommonJS with `exports.default`; depending on the bundler the import is the function or the module.
const asciiMathToLatex: (s: string) => string =
	typeof asciiMathModule === 'function' ? asciiMathModule : (asciiMathModule as unknown as { default: (s: string) => string }).default;

function toHtml(source: string, ascii: boolean, displayMode: boolean): string {
	try {
		return katex.renderToString(ascii ? asciiMathToLatex(source) : source, { displayMode, throwOnError: true, output: 'htmlAndMathml' });
	} catch (e) {
		const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
		return `<span class="math-error" title="${esc(String(e instanceof Error ? e.message : e))}">${esc(source)}</span>`;
	}
}

const FENCE: Record<string, boolean> = { math: false, katex: false, latex: false, asciimath: true };

export function math(md: MarkdownIt): void {
	const code = md.renderer.rules.code_inline!;
	md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
		const c = tokens[idx]!.content;
		const kind = c[0];
		if (c.length > 2 && c.at(-1) === kind && (kind === '$' || kind === '@')) return toHtml(c.slice(1, -1), kind === '@', false);
		return code(tokens, idx, options, env, self);
	};

	const fence = md.renderer.rules.fence!;
	md.renderer.rules.fence = (tokens, idx, options, env, self) => {
		const lang = tokens[idx]!.info.trim().split(/\s+/)[0]!.toLowerCase();
		if (lang in FENCE) return `<div class="math-block">${toHtml(tokens[idx]!.content, FENCE[lang]!, true)}</div>\n`;
		return fence(tokens, idx, options, env, self);
	};
}
