// Styles of rendered markdown (typography, code blocks, math, diagrams, run console, ...). Shared by the doc view and,
// later, the editor preview: put it in the `static styles` of whatever element holds the rendered html (light DOM, so
// std-ui scopes the sheet to that element's tag with `@scope`). Colours are the iam tokens (`ui/tokens.css`).
// Typography follows the old app (`styles/_typography-variables.scss`, `0-base/_typography.scss`): body 18px / 28px,
// h1 28px, h2 24px, h3 20px, h4 19px, numbered h2-h5 (1., 1.1., ...), italic blockquote with a dark rule.
import { css } from '@std-ui/core';

export const markdownStyles = css`
	/* typography */
	article { line-height: var(--iam-line-height); overflow-wrap: anywhere; }
	h1, h2, h3, h4, h5, h6 { font-weight: 500; line-height: 1.3; margin: 1.5em 0 .5em; }
	h1 { font-size: 1.75rem; counter-reset: the-h2; margin-top: .5em; }
	h2 { font-size: 1.5rem; counter-reset: the-h3; text-transform: capitalize; }
	h3 { font-size: 1.25rem; counter-reset: the-h4; }
	h4 { font-size: 1.1875rem; counter-reset: the-h5; }
	h5, h6 { font-size: 1.125rem; }
	h2::before { counter-increment: the-h2; content: counter(the-h2) '. '; }
	h3::before { counter-increment: the-h3; content: counter(the-h2) '.' counter(the-h3) '. '; }
	h4::before { counter-increment: the-h4; content: counter(the-h2) '.' counter(the-h3) '.' counter(the-h4) '. '; }
	h5::before { counter-increment: the-h5; content: counter(the-h2) '.' counter(the-h3) '.' counter(the-h4) '.' counter(the-h5) '. '; }
	p, ul, ol, dl, table, blockquote { margin-block: 0 1em; }
	ul, ol { padding-inline-start: 1.75em; }
	a { color: var(--iam-primary); }
	blockquote { margin-inline: 0; padding-inline-start: 20px; border-inline-start: 3px solid var(--iam-on-surface); color: var(--iam-on-surface-muted); font-style: italic; }
	hr { height: .2em; margin: 24px 0; padding: 0; border: 0; background: var(--iam-divider); }
	table { border-collapse: collapse; display: block; max-width: 100%; overflow-x: auto; }
	th, td { padding: .4em .8em; border: 1px solid var(--iam-divider); }
	th { background: var(--iam-surface-2); font-weight: 500; }
	code { font-family: var(--iam-font-code); font-size: .875rem; padding: .1em .3em; border-radius: var(--iam-radius-s); background: var(--iam-divider); white-space: pre-wrap; }
	kbd { display: inline-block; padding: 3px 5px; font-size: 11px; line-height: 10px; vertical-align: middle; color: var(--iam-on-surface); background: var(--iam-surface-2); border: 1px solid var(--iam-outline); border-bottom-width: 2px; border-radius: 3px; }
	mark { background: color-mix(in srgb, var(--iam-warning) 30%, transparent); color: inherit; }
	ins::before { content: '\\21b1'; font-size: .8rem; }
	ins::after { content: '\\21b0'; font-size: .8rem; }

	/* heading deep links (old markdown-it-anchor permalink) */
	.deep-link { margin-left: .35em; color: var(--iam-on-surface-muted); text-decoration: none; visibility: hidden; }
	:is(h1, h2, h3, h4, h5, h6):hover > .deep-link, .deep-link:focus-visible { visibility: visible; }
	img { max-width: 100%; }
	img:not([height]) { height: auto; }
	.task-list-item { list-style: none; margin-inline-start: -20px; }
	input.task-list-item-checkbox[checked] + .task-list-item-label { text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--iam-error) 60%, transparent); }
	div.warning { border-inline-start: 4px solid var(--iam-warning); background: var(--iam-surface-2); padding: .5rem 1rem; margin-block: 1rem; border-radius: var(--iam-radius-s); }

	.math-block { overflow-x: auto; text-align: center; }
	.math-block > .iam-math { display: block; }
	.math-error { color: var(--iam-error); font-family: monospace; }

	/* code blocks */
	.markdown-code { position: relative; margin-block: 1rem; border: 1px solid var(--iam-divider); border-radius: var(--iam-radius-m); overflow: hidden; }
	.markdown-code__lang { padding: .15rem .6rem; font-size: .75rem; color: var(--iam-on-surface-muted); background: var(--iam-surface-2); }
	.markdown-code .code-buttons { position: absolute; z-index: 1; top: 0; right: 0; display: flex; gap: .15rem; padding: .2rem .3rem; opacity: 0; transition: opacity .15s; }
	.markdown-code:hover .code-buttons, .markdown-code:focus-within .code-buttons { opacity: 1; }
	.markdown-code .code-button { display: inline-flex; align-items: center; justify-content: center; border: 0; background: none; color: var(--iam-on-surface-muted); padding: .3rem; min-width: 0; min-height: 0; cursor: pointer; border-radius: 4px; }
	.markdown-code .code-button svg { width: 20px; height: 20px; }
	.markdown-code .code-button:hover { color: var(--iam-on-surface); }
	.markdown-code pre { position: relative; margin: 0; padding: .6rem .8rem; overflow-x: auto; line-height: 1.5; background: var(--iam-surface-2); }
	.markdown-code pre code { padding: 0; background: none; white-space: pre; font-family: var(--iam-font-code); }
	.markdown-code.code-wrapped pre code { white-space: pre-wrap; }
	.markdown-code:fullscreen { overflow: auto; background: var(--iam-surface); }
	.code-line-highlight { position: absolute; left: 0; right: 0; top: calc(.6rem + 1.5em * (var(--from) - 1)); height: calc(1.5em * var(--count)); background: color-mix(in srgb, var(--iam-warning) 18%, transparent); pointer-events: none; }
	.token.comment, .token.prolog, .token.doctype, .token.cdata { color: var(--iam-on-surface-muted); }
	.token.keyword, .token.atrule, .token.selector, .token.boolean { color: #c678dd; }
	.token.string, .token.char, .token.attr-value, .token.regex { color: #6a9955; }
	.token.number, .token.constant, .token.symbol, .token.property, .token.tag { color: #d19a66; }
	.token.function, .token.class-name { color: #4a8fe0; }
	.token.operator, .token.punctuation { color: var(--iam-on-surface-muted); }

	.mermaid-diagram { margin: 1em 0; overflow-x: auto; text-align: center; }
	.mermaid-diagram .mermaid-source { text-align: left; white-space: pre; }
	.mermaid-diagram.mermaid-done svg { max-width: 100%; height: auto; }
	.mermaid-diagram.mermaid-error { outline: 1px solid var(--iam-error); }

	.code-console { border-top: 1px solid var(--iam-divider); padding: .3rem .8rem; font: .8rem var(--iam-font-code); white-space: pre-wrap; }
	.code-console:empty { display: none; }
	.code-console-error { color: var(--iam-error); }
	.code-console-warn { color: var(--iam-warning); }
	.code-console-info { color: var(--iam-primary); }
	.code-console-debug { color: var(--iam-on-surface-muted); }
`;
