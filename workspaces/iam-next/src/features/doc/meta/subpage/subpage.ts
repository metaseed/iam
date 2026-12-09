// Replaces `i-subpage` (view part): links to the sub pages of a doc, titled from the cache when the title is known.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { docHref } from '../../../../lib/doc-link.ts';

@tag('iam-subpage')
export class SubPage extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { display: block; }
		h2 { font-size: 1.125rem; margin: 0 0 var(--iam-space-2); }
		a { color: var(--iam-primary); }
		ul { margin: 0; padding-left: var(--iam-space-6); }
	`;

	/** Ids of the sub pages; set with a `.ids=` binding. */
	readonly ids = state<readonly number[]>([]);
	/** Format of a doc (its own, as the old widget navigated with doc.format); md until the meta is known. */
	readonly formatOf = state<(id: number) => string | undefined>(() => undefined);
	/** Title of a doc; read in the template, so titles that load later update the list. */
	readonly titleOf = state<(id: number) => string | undefined>(() => undefined);

	/** Source of the doc (`user/repo`); sub pages live in the same repository. Empty: the default source. */
	readonly src = state<string | undefined>(undefined);

	protected override template() {
		return () => {
			const ids = this.ids.get();
			if (!ids.length) return;
			return t`<nav aria-label="Sub pages"><h2>Sub pages</h2><ul>${ids.map(
				(id) => t`<li><a href=${docHref('doc', id, this.formatOf.get()(id) || 'md', this.src.get())}>${this.titleOf.get()(id) || `#${id}`}</a></li>`,
			)}</ul></nav>`;
		};
	}
}
