import { css } from '@std-ui/core';

// Code blocks and their syntax colours.
export const styles = css`
	/* code blocks */
	.markdown-code { position: relative; margin-block: 1rem; border: 1px solid var(--ui-divider); border-radius: var(--ui-radius-m); overflow: hidden; }
	.markdown-code__lang { padding: .15rem .6rem; font-size: .75rem; color: var(--ui-on-surface-muted); background: var(--ui-surface-2); }
	.markdown-code .code-buttons { position: absolute; z-index: 1; top: 0; right: 0; display: flex; gap: .15rem; padding: .2rem .3rem; opacity: 0; transition: opacity .15s; }
	.markdown-code:hover .code-buttons, .markdown-code:focus-within .code-buttons { opacity: 1; }
	.markdown-code .code-button { display: inline-flex; align-items: center; justify-content: center; border: 0; background: none; color: var(--ui-on-surface-muted); padding: .3rem; min-width: 0; min-height: 0; cursor: pointer; border-radius: 4px; }
	.markdown-code .code-button svg { width: 20px; height: 20px; }
	.markdown-code .code-button:hover { color: var(--ui-on-surface); }
	/* The font size is set on the pre (not the code): the highlight bands below are sized in \`em\` of the pre, so they only
	   line up with the code lines when both use the same font size. */
	.markdown-code pre { position: relative; margin: 0; padding: .6rem .8rem; overflow-x: auto; font-size: .875rem; line-height: 1.5; background: var(--ui-surface-2); font-family: var(--ui-font-code); }
	.markdown-code pre code { padding: 0; background: none; white-space: pre; font-family: var(--ui-font-code); font-size: inherit; }
	.markdown-code.code-wrapped pre code { white-space: pre-wrap; }
	/* line numbers: a counter per block, so a wrapped line is numbered once; the root class \`code-no-numbers\` turns them off */
	.markdown-code code { counter-reset: code-line; }
	.markdown-code .code-line { display: block; position: relative; min-height: 1.5em; padding-inline-start: calc(var(--digits, 1) * 1ch + 1.4em); }
	.markdown-code .code-line::before { counter-increment: code-line; content: counter(code-line); position: absolute; inset-block: 0; inset-inline-start: 0; box-sizing: content-box; width: calc(var(--digits, 1) * 1ch); padding-inline-end: .6em; text-align: end; color: var(--ui-on-surface-muted); border-inline-end: 1px solid var(--ui-divider); user-select: none; }
	.code-no-numbers .markdown-code .code-line { padding-inline-start: 0; }
	.code-no-numbers .markdown-code .code-line::before { display: none; }
	.markdown-code:fullscreen { overflow: auto; background: var(--ui-surface); }
	.code-line-highlight { position: absolute; left: 0; right: 0; top: calc(.6rem + 1.5em * (var(--from) - 1)); height: calc(1.5em * var(--count)); background: color-mix(in srgb, var(--ui-warning) 18%, transparent); pointer-events: none; }
	.token.comment, .token.prolog, .token.doctype, .token.cdata { color: var(--ui-on-surface-muted); }
	.token.keyword, .token.atrule, .token.selector, .token.boolean { color: var(--iam-token-keyword); }
	.token.string, .token.char, .token.attr-value, .token.regex { color: var(--iam-token-string); }
	.token.number, .token.constant, .token.symbol, .token.property, .token.tag { color: var(--iam-token-number); }
	.token.function, .token.class-name { color: var(--iam-token-function); }
	.token.operator, .token.punctuation { color: var(--ui-on-surface-muted); }
`;
