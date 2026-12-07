// Styles of rendered markdown (code blocks, math, diagrams, run console, ...). Shared by the doc view and, later,
// the editor preview: put it in the `static styles` of whatever element holds the rendered html (light DOM, so
// std-ui scopes the sheet to that element's tag with `@scope`).
import { css } from '@std-ui/core';

export const markdownStyles = css`
	/* heading deep links (old markdown-it-anchor permalink) */
	.deep-link { margin-left: .35em; color: var(--wa-color-text-quiet); text-decoration: none; visibility: hidden; }
	:is(h1, h2, h3, h4, h5, h6):hover > .deep-link, .deep-link:focus-visible { visibility: visible; }
	img { max-width: 100%; }
	img:not([height]) { height: auto; }
	.task-list-item { list-style: none; }
	div.warning { border-inline-start: 4px solid var(--wa-color-warning-fill-loud, orange); background: var(--wa-color-warning-fill-quiet, transparent); padding: .5rem 1rem; margin-block: 1rem; }

	.math-block { overflow-x: auto; text-align: center; }
	.math-error { color: var(--wa-color-danger-fill-loud, red); font-family: monospace; }

	/* code blocks */
	.markdown-code { position: relative; margin-block: 1rem; border: 1px solid var(--wa-color-surface-border); border-radius: var(--wa-border-radius-m); overflow: hidden; }
	.markdown-code__lang { padding: .15rem .6rem; font-size: .75rem; color: var(--wa-color-text-quiet); background: var(--wa-color-surface-lowered); }
	.markdown-code .code-buttons { position: absolute; top: 0; right: 0; display: flex; opacity: 0; transition: opacity .15s; }
	.markdown-code:hover .code-buttons, .markdown-code:focus-within .code-buttons { opacity: 1; }
	.markdown-code .code-button { font: inherit; font-size: .7rem; border: 0; background: none; color: var(--wa-color-text-quiet); padding: .15rem .45rem; cursor: pointer; }
	.markdown-code .code-button:hover { color: var(--wa-color-text-normal); }
	.markdown-code pre { position: relative; margin: 0; padding: .6rem .8rem; overflow-x: auto; line-height: 1.5; background: var(--wa-color-surface-default); }
	.markdown-code pre code { white-space: pre; font-family: var(--wa-font-family-code, monospace); }
	.markdown-code.code-wrapped pre code { white-space: pre-wrap; }
	.markdown-code:fullscreen { overflow: auto; background: var(--wa-color-surface-default); }
	.code-line-highlight { position: absolute; left: 0; right: 0; top: calc(.6rem + 1.5em * (var(--from) - 1)); height: calc(1.5em * var(--count)); background: color-mix(in srgb, var(--wa-color-warning-fill-loud, orange) 18%, transparent); pointer-events: none; }
	.token.comment, .token.prolog, .token.doctype, .token.cdata { color: var(--wa-color-text-quiet); }
	.token.keyword, .token.atrule, .token.selector, .token.boolean { color: #c678dd; }
	.token.string, .token.char, .token.attr-value, .token.regex { color: #6a9955; }
	.token.number, .token.constant, .token.symbol, .token.property, .token.tag { color: #d19a66; }
	.token.function, .token.class-name { color: #4a8fe0; }
	.token.operator, .token.punctuation { color: var(--wa-color-text-quiet); }

	.mermaid-diagram { margin: 1em 0; overflow-x: auto; text-align: center; }
	.mermaid-diagram .mermaid-source { text-align: left; white-space: pre; }
	.mermaid-diagram.mermaid-done svg { max-width: 100%; height: auto; }
	.mermaid-diagram.mermaid-error { outline: 1px solid var(--wa-color-danger-fill-loud, red); }

	.code-console { border-top: 1px solid var(--wa-color-surface-border); padding: .3rem .8rem; font: .8rem var(--wa-font-family-code, monospace); white-space: pre-wrap; }
	.code-console:empty { display: none; }
	.code-console-error { color: var(--wa-color-danger-text, red); }
	.code-console-warn { color: var(--wa-color-warning-text, orange); }
	.code-console-info { color: var(--wa-color-brand-text, blue); }
	.code-console-debug { color: var(--wa-color-text-quiet); }
`;
