import { css } from '@std-ui/core';

// Edit pencils: only in an editable host (`.editable`), at the end of the hovered block; touch: after a tap.
export const styles = css`
	/* edit pencils (see renderMarkdown): only in an editable doc (\`.editable\`), at the end of the hovered block; touch: after a tap */
	.edit-it { display: none; vertical-align: middle; margin-inline-start: .25rem; color: var(--ui-on-surface-muted); visibility: hidden; cursor: pointer; }
	.edit-it svg { width: 1.25rem; height: 1.25rem; }
	.editable .edit-it { display: inline-flex; }
	.editable :is(p, li, h1, h2, h3, h4, h5, h6, dd, dt):hover:not(:has(li:hover)) > .edit-it, .editable tr:hover > :first-child > .edit-it, .edit-it:focus-visible { visibility: visible; }
	.edit-it:hover { color: var(--ui-primary); }
	.markdown-code .edit-it { margin: 0; visibility: visible; }
`;
