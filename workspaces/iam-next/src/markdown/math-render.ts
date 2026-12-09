// The heavy half of the math support: KaTeX and the AsciiMath converter. Only `math.ts` (the decorator) imports this,
// with a dynamic `import()`, so docs without math do not load it.
import katex from 'katex';
import asciiMathModule from 'asciimath-to-latex';

// The package is CommonJS with `exports.default`; depending on the bundler the import is the function or the module.
const asciiMathToLatex: (s: string) => string =
	typeof asciiMathModule === 'function' ? asciiMathModule : (asciiMathModule as unknown as { default: (s: string) => string }).default;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** KaTeX html for a formula; an error gives the source text with a `math-error` class (and the message as title). */
export function renderMath(source: string, ascii: boolean, displayMode: boolean): string {
	try {
		return katex.renderToString(ascii ? asciiMathToLatex(source) : source, { displayMode, throwOnError: true, output: 'htmlAndMathml' });
	} catch (e) {
		return `<span class="math-error" title="${esc(String(e instanceof Error ? e.message : e))}">${esc(source)}</span>`;
	}
}
