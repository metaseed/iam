// Styles the tag chips and the tag manager share (each element has its own shadow root, so each adopts these).
import { css } from '@std-ui/core';

/** The colored chip (`--tag-color`) and the round icon button. */
export const tagChipStyles = css`
	.chip { display: inline-flex; align-items: center; padding: 0 var(--ui-space-3); border: 1px solid color-mix(in srgb, var(--tag-color, var(--ui-outline)) 60%, var(--ui-on-surface)); border-radius: var(--ui-radius-full);
		font-size: var(--ui-font-size-small);
		/* the label color alone can be too light or dark for the theme: mix it into the text color */
		color: color-mix(in srgb, var(--tag-color, var(--ui-on-surface)) 40%, var(--ui-on-surface));
		background: color-mix(in srgb, var(--tag-color, transparent) 13%, transparent); }
	a.chip, .chip a { color: inherit; text-decoration: none; }
	a.chip:hover, .chip a:hover { text-decoration: underline; }
	button.chip { cursor: pointer; font: inherit; font-size: var(--ui-font-size-small); }
	.icon { all: unset; box-sizing: border-box; display: inline-grid; place-items: center; width: 1.5rem; height: 1.5rem; border-radius: 50%; cursor: pointer; color: var(--ui-on-surface-muted); }
	.icon:hover, .icon:focus-visible { background: color-mix(in srgb, var(--ui-on-surface) 12%, transparent); color: var(--ui-on-surface); }
	.icon svg { width: 1rem; height: 1rem; }
	.icon:disabled { opacity: .35; cursor: default; pointer-events: none; }
`;
