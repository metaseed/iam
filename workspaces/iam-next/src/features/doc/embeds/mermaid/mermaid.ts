// Mermaid diagrams (old `mermaid.plugin.ts`). The markdown-it rule only emits a placeholder holding the source; the
// `mermaidDecorator` renders the placeholders after the doc is in the page. Mermaid is loaded with a dynamic `import()`
// the first time a doc has a diagram, so docs without one do not pay for it.
//
// Same detection as the old plugin: a fence tagged `mermaid`, or an untagged fence whose first line is `gantt`,
// `sequenceDiagram` or `graph TB|BT|RL|LR|TD`.
import type { MarkdownIt } from 'markdown-it';
import type { Decorator } from '../../../../markdown/decorate.ts';

const GRAPH = /^graph (?:TB|BT|RL|LR|TD);?$/;

export function isMermaidFence(info: string, code: string): boolean {
	if (info.trim() === 'mermaid') return true;
	if (info.trim() !== '') return false;
	const first = (code.trim().split(/\n/)[0] ?? '').trim();
	return first === 'gantt' || first === 'sequenceDiagram' || GRAPH.test(first);
}

export function mermaid(md: MarkdownIt): void {
	const fence = md.renderer.rules.fence!;
	md.renderer.rules.fence = (tokens, idx, options, env, self) => {
		const token = tokens[idx]!;
		if (!isMermaidFence(token.info, token.content)) return fence(tokens, idx, options, env, self);
		// The source stays readable as text until (or unless) the diagram renders.
		return `<div class="mermaid-diagram"><pre class="mermaid-source">${md.utils.escapeHtml(token.content.trim())}</pre></div>\n`;
	};
}

type Mermaid = typeof import('mermaid').default;
let loading: Promise<Mermaid> | undefined;

function loadMermaid(): Promise<Mermaid> {
	loading ??= import('mermaid').then((m) => {
		m.default.initialize({ startOnLoad: false, theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'default' });
		return m.default;
	});
	// A failed load (offline) may be retried by the next doc.
	loading.catch(() => (loading = undefined));
	return loading;
}

let counter = 0;

/** Renders every `.mermaid-diagram` in the article; a diagram that fails keeps its source and shows the error. */
export const mermaidDecorator: Decorator = (article) => {
	// A diagram that is done or being rendered is skipped, so the editor preview can run this after every update.
	const blocks = [...article.querySelectorAll<HTMLElement>('.mermaid-diagram:not(.mermaid-done):not(.mermaid-busy):not(.mermaid-error)')];
	if (!blocks.length) return;
	blocks.forEach((b) => b.classList.add('mermaid-busy'));
	let cancelled = false;
	void (async () => {
		try {
			let m: Mermaid;
			try {
				m = await loadMermaid();
			} catch (e) {
				console.warn('mermaid could not be loaded', e);
				return;
			}
			for (const block of blocks) {
				if (cancelled) return;
				const source = block.querySelector('.mermaid-source')?.textContent ?? '';
				try {
					const { svg } = await m.render(`mermaid-${++counter}`, source);
					if (cancelled) return;
					block.innerHTML = svg;
					block.classList.add('mermaid-done');
				} catch (e) {
					block.classList.add('mermaid-error');
					block.title = String(e instanceof Error ? e.message : e);
				}
			}
		} finally {
			blocks.forEach((b) => b.classList.remove('mermaid-busy')); // never leave a block stuck as busy
		}
	})();
	return () => {
		cancelled = true;
	};
};
