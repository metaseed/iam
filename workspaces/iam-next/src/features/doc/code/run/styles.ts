import { css } from '@std-ui/core';

// Console area under a runnable code block.
export const styles = css`
	.code-console { border-top: 1px solid var(--ui-divider); padding: .3rem .8rem; font: .8rem var(--ui-font-code); white-space: pre-wrap; }
	.code-console:empty { display: none; }
	.code-console-error { color: var(--ui-error); }
	.code-console-warn { color: var(--ui-warning); }
	.code-console-info { color: var(--ui-primary); }
	.code-console-debug { color: var(--ui-on-surface-muted); }
`;
