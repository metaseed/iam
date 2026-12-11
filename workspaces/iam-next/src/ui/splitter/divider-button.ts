// The round icon button the divider controls (`<iam-splitter-scroll-sync>`, `<iam-splitter-collapse>`) render.
import { css } from '@std-ui/core';

export const dividerButtonStyles = css`
	:host { display: block; }
	button {
		display: grid;
		place-items: center;
		width: 1.5rem;
		height: 1.5rem;
		padding: 0;
		border: 1px solid var(--iam-divider);
		border-radius: 50%;
		background: var(--iam-surface-2);
		color: var(--iam-on-surface-muted);
		cursor: pointer;
	}
	button:hover { color: var(--iam-on-surface); }
	svg { width: 0.9rem; height: 0.9rem; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
`;
