// Math, with the same syntax as the old viewer (`markdown-it-latex`):
//   inline code `$E = mc^2$`           KaTeX
//   inline code `@1/2 + 1/3@`          AsciiMath
//   fenced block ```math               KaTeX (display mode)
//   fenced block ```AsciiMath          AsciiMath (display mode)
// The markdown-it rules only emit a placeholder holding the source (readable as code until, or unless, it renders); the
// `mathDecorator` renders the placeholders after the doc is in the page. KaTeX is loaded with a dynamic `import()` the
// first time a doc has a formula, so docs without math do not pay for it. Errors render as the source text with an
// error class instead of throwing.
import type { MarkdownIt } from 'markdown-it';
import type { Decorator } from '../../../../markdown/decorate.ts';

const FENCE: Record<string, boolean> = { math: false, katex: false, latex: false, asciimath: true };

export function math(md: MarkdownIt): void {
	const esc = md.utils.escapeHtml;
	const placeholder = (source: string, ascii: boolean, display: boolean): string =>
		`<span class="iam-math" data-ascii="${ascii}" data-display="${display}"><code>${esc(source)}</code></span>`;

	const code = md.renderer.rules.code_inline!;
	md.renderer.rules.code_inline = (tokens, idx, options, env, self) => {
		const c = tokens[idx]!.content;
		const kind = c[0];
		if (c.length > 2 && c.at(-1) === kind && (kind === '$' || kind === '@')) return placeholder(c.slice(1, -1), kind === '@', false);
		return code(tokens, idx, options, env, self);
	};

	const fence = md.renderer.rules.fence!;
	md.renderer.rules.fence = (tokens, idx, options, env, self) => {
		const lang = tokens[idx]!.info.trim().split(/\s+/)[0]!.toLowerCase();
		if (lang in FENCE) return `<div class="math-block">${placeholder(tokens[idx]!.content, FENCE[lang]!, true)}</div>\n`;
		return fence(tokens, idx, options, env, self);
	};
}

type MathRender = typeof import('./math-render.ts');
let loading: Promise<MathRender> | undefined;

function loadMath(): Promise<MathRender> {
	loading ??= import('./math-render.ts');
	// A failed load (offline) may be retried by the next doc.
	loading.catch(() => (loading = undefined));
	return loading;
}

const PENDING = '.iam-math:not([data-done]):not([data-busy])';

/** Renders every formula placeholder of the article. Done or busy ones are skipped, so the editor preview can run this after every update. */
export const mathDecorator: Decorator = (article) => {
	const nodes = [...article.querySelectorAll<HTMLElement>(PENDING)];
	if (!nodes.length) return;
	nodes.forEach((n) => (n.dataset.busy = ''));
	let cancelled = false;
	void (async () => {
		try {
			let m: MathRender;
			try {
				m = await loadMath();
			} catch (e) {
				console.warn('math could not be loaded', e);
				return;
			}
			for (const node of nodes) {
				if (cancelled) return;
				const source = node.textContent ?? '';
				node.innerHTML = m.renderMath(source, node.dataset.ascii === 'true', node.dataset.display === 'true');
				node.dataset.done = '';
			}
		} finally {
			nodes.forEach((n) => n.removeAttribute('data-busy')); // never leave a formula stuck as busy
		}
	})();
	return () => {
		cancelled = true;
	};
};
