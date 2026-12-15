// <iam-page-actions>: a page's own (context) actions, pinned over the right side of the app's top bar, left of the global
// buttons. The app publishes `--iam-bar-end` (how far the global buttons reach) and the scroll-hide variables, so a page
// only puts its buttons inside; it needs no position, offset or scroll-hide rules of its own.
//
//   <iam-page-actions class="head"> <ui-icon-button>...</ui-icon-button> </iam-page-actions>
//
// The buttons stay in the page's tree (slotted), so the page styles them. A page may keep a class on the element for that.
import { css, t, tag, UIElement } from '@std-ui/core';

@tag('iam-page-actions')
export class PageActions extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;

	static override styles = css`
		:host {
			position: fixed; top: 0; right: var(--iam-bar-end, calc(4 * var(--ui-touch) + 5 * var(--ui-space-2))); z-index: 9;
			transform: translateY(var(--iam-bar-offset, 0px)); transition: var(--iam-bar-transition, none);
			display: flex; align-items: center; gap: 0.25rem;
			height: calc(var(--ui-touch) + 2 * var(--ui-space-1));
		}
	`;

	protected override template() {
		return () => t`<slot></slot>`;
	}
}
