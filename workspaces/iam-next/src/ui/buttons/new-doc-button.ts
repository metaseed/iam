// "+" floating button that starts a new doc. With one source a click goes straight to a new doc; with several
// sources a click opens a small menu above the button to pick the data source. The button itself is `<ui-float-button>`.
//
//   <iam-new-doc-button .sources=${['user/repo', 'user/other']}></iam-new-doc-button>
import '@std-ui/components';
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { docHref } from '../../lib/doc-link.ts';

@tag('iam-new-doc-button')
export class NewDocButton extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		.menu {
			display: flex; flex-direction: column; min-width: 10rem; padding: var(--ui-space-1);
			background: var(--ui-surface-2); border-radius: var(--ui-radius-m); box-shadow: var(--ui-shadow-24);
		}
		.menu a { display: flex; justify-content: space-between; gap: var(--ui-space-4); padding: var(--ui-space-2) var(--ui-space-3); border-radius: var(--ui-radius-s); color: inherit; text-decoration: none; }
		.menu a:hover, .menu a:focus-visible { background: color-mix(in srgb, var(--ui-primary) 14%, transparent); }
		.menu small { color: var(--ui-on-surface-muted); }
	`;

	/** Sources as `user/repo`, the default first; set with a `.sources=` binding. */
	readonly sources = state<readonly string[]>([]);

	protected override disconnect(): void {
		// the page may be kept alive: do not come back with the menu open
		this.shadowRoot?.querySelector('ui-float-button')?.open.set(false);
	}

	protected override template() {
		return () => {
			const sources = this.sources.get();
			if (sources.length < 2) {
				return t`<ui-float-button href=${docHref('edit', 'new', 'md')} label="New doc"></ui-float-button>`;
			}
			return t`<ui-float-button label="New doc (choose the data source)" label-close="Close the menu">
				<nav class="menu" aria-label="Data source of the new doc">
					${sources.map((src, i) => t`<a href=${docHref('edit', 'new', 'md', i === 0 ? undefined : src)}>${src.split('/')[1] ?? src}${i === 0 ? t`<small>default</small>` : null}</a>`)}
				</nav>
			</ui-float-button>`;
		};
	}
}