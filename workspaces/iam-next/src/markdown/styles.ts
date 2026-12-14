// Styles of rendered markdown (typography, lists, tables, images; each feature adds its own, see eatures/). Shared by the doc view and,
// later, the editor preview: put it in the `static styles` of whatever element holds the rendered html (light DOM, so
// std-ui scopes the sheet to that element's tag with `@scope`). Colours are the design tokens (`--ui-*` from `@std-ui/components`, `--iam-*` from `ui/app-tokens.css`).
// Typography follows the old app (`styles/_typography-variables.scss`, `0-base/_typography.scss`): body 18px / 28px,
// h1 28px, h2 24px, h3 20px, h4 19px, numbered h2-h5 (1., 1.1., ...), italic blockquote with a dark rule.
import { css } from '@std-ui/core';

export const markdownStyles = css`
	/* typography */
	article { line-height: var(--ui-line-height); overflow-wrap: anywhere; }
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
	a { color: var(--ui-primary); }
	blockquote { margin-inline: 0; padding-inline-start: 20px; border-inline-start: 3px solid var(--ui-on-surface); color: var(--ui-on-surface-muted); font-style: italic; }
	hr { height: .2em; margin: 24px 0; padding: 0; border: 0; background: var(--ui-divider); }
	table { border-collapse: collapse; display: block; max-width: 100%; overflow-x: auto; }
	th, td { padding: .4em .8em; border: 1px solid var(--ui-divider); }
	th { background: var(--ui-surface-2); font-weight: 500; }
	code { font-family: var(--ui-font-code); font-size: .875rem; padding: .1em .3em; border-radius: var(--ui-radius-s); background: var(--ui-divider); white-space: pre-wrap; }
	/* indented code (no fence): one block with a background, not a chip per line; fences are drawn by \`.markdown-code\` */
	:not(.markdown-code) > pre { margin-block: 0 1em; padding: .6rem .8rem; overflow-x: auto; line-height: 1.5; background: var(--ui-surface-2); border-radius: var(--ui-radius-m); }
	:not(.markdown-code) > pre > code { display: block; padding: 0; border-radius: 0; background: none; white-space: pre; }
	kbd { display: inline-block; padding: 3px 5px; font-size: 11px; line-height: 10px; vertical-align: middle; color: var(--ui-on-surface); background: var(--ui-surface-2); border: 1px solid var(--ui-outline); border-bottom-width: 2px; border-radius: 3px; }
	mark { background: #ff0; color: #000; }
	ins::before { content: '\\21b1'; font-size: .8rem; }
	ins::after { content: '\\21b0'; font-size: .8rem; }

	/* heading deep links (old markdown-it-anchor permalink) */
	.deep-link { margin-left: .35em; color: var(--ui-on-surface-muted); text-decoration: none; visibility: hidden; }
	:is(h1, h2, h3, h4, h5, h6):hover > .deep-link, .deep-link:focus-visible { visibility: visible; }
	img { max-width: 100%; }
	img:not([height]) { height: auto; }
	.task-list-item { list-style: none; margin-inline-start: -20px; }
	/* base.css styles '.ui-root label' as a form-field label (grid, small, muted): keep the task text inline, like the item text */
	.task-list-item > label.task-list-item-label { display: inline; font-size: inherit; color: inherit; }
	input.task-list-item-checkbox[checked] + .task-list-item-label { text-decoration: line-through; text-decoration-color: color-mix(in srgb, var(--ui-error) 60%, transparent); }
	div.warning { border-inline-start: 4px solid var(--ui-warning); background: var(--ui-surface-2); padding: .5rem 1rem; margin-block: 1rem; border-radius: var(--ui-radius-s); }
`;
