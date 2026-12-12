import { css } from '@std-ui/core';

// Code blocks and their syntax colours.
export const styles = css`
	/* code blocks */
	.markdown-code { position: relative; margin-block: 1rem; border: 1px solid var(--iam-divider); border-radius: var(--iam-radius-m); overflow: hidden; }
	.markdown-code__lang { padding: .15rem .6rem; font-size: .75rem; color: var(--iam-on-surface-muted); background: var(--iam-surface-2); }
	.markdown-code .code-buttons { position: absolute; z-index: 1; top: 0; right: 0; display: flex; gap: .15rem; padding: .2rem .3rem; opacity: 0; transition: opacity .15s; }
	.markdown-code:hover .code-buttons, .markdown-code:focus-within .code-buttons { opacity: 1; }
	.markdown-code .code-button { display: inline-flex; align-items: center; justify-content: center; border: 0; background: none; color: var(--iam-on-surface-muted); padding: .3rem; min-width: 0; min-height: 0; cursor: pointer; border-radius: 4px; }
	.markdown-code .code-button svg { width: 20px; height: 20px; }
	.markdown-code .code-button:hover { color: var(--iam-on-surface); }
	.markdown-code pre { position: relative; margin: 0; padding: .6rem .8rem; overflow-x: auto; line-height: 1.5; background: var(--iam-surface-2); font-family: var(--iam-font-code); }
	.markdown-code pre code { padding: 0; background: none; white-space: pre; font-family: var(--iam-font-code); }
	.markdown-code.code-wrapped pre code { white-space: pre-wrap; }
	.markdown-code:fullscreen { overflow: auto; background: var(--iam-surface); }
	.code-line-highlight { position: absolute; left: 0; right: 0; top: calc(.6rem + 1.5em * (var(--from) - 1)); height: calc(1.5em * var(--count)); background: color-mix(in srgb, var(--iam-warning) 18%, transparent); pointer-events: none; }
	.token.comment, .token.prolog, .token.doctype, .token.cdata { color: var(--iam-on-surface-muted); }
	.token.keyword, .token.atrule, .token.selector, .token.boolean { color: var(--iam-token-keyword); }
	.token.string, .token.char, .token.attr-value, .token.regex { color: var(--iam-token-string); }
	.token.number, .token.constant, .token.symbol, .token.property, .token.tag { color: var(--iam-token-number); }
	.token.function, .token.class-name { color: var(--iam-token-function); }
	.token.operator, .token.punctuation { color: var(--iam-on-surface-muted); }
`;
