import { css } from '@std-ui/core';

// Console area under a runnable code block.
export const styles = css`
	.code-console { border-top: 1px solid var(--iam-divider); padding: .3rem .8rem; font: .8rem var(--iam-font-code); white-space: pre-wrap; }
	.code-console:empty { display: none; }
	.code-console-error { color: var(--iam-error); }
	.code-console-warn { color: var(--iam-warning); }
	.code-console-info { color: var(--iam-primary); }
	.code-console-debug { color: var(--iam-on-surface-muted); }
`;
