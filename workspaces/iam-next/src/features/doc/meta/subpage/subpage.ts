// Replaces `i-subpage` (view part): links to the sub pages of a doc, titled from the cache when the title is known.
import { css, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import type { DocMeta } from '../../../../cache/model.ts';
import { modal } from '../../../../ui/overlay/native-dialog.ts';
import type { MergedSearch } from '../../../../search/merged-search.ts';
import '../../../../search/doc-search.ts';
import type { DocSearch } from '../../../../search/doc-search.ts';
import '../../../../ui/doc-card.ts';
import { svgIcon } from '../../../../ui/icons.ts';
import { sourceLabel } from '../../../../lib/source-label.ts';
import { docHref } from '../../../../lib/doc-link.ts';

@tag('iam-subpage')
export class SubPage extends UIElement {
	static override shadowRootOptions = { mode: 'open' } as const;
	static override styles = css`
		:host { display: block; }
		details { background: transparent; }
		summary { cursor: pointer; font-size: 1.125rem; padding: var(--iam-space-2) 0; display: flex; align-items: center; gap: var(--iam-space-2); }
		summary .add { display: inline-flex; align-items: center; justify-content: center; width: var(--iam-touch); height: var(--iam-touch); padding: 0; cursor: pointer; background: none; border: 1px solid transparent; border-radius: 50%; color: var(--iam-primary); }
		summary .add:hover { background: var(--iam-divider); }
		summary .add svg { width: 1.25rem; height: 1.25rem; }
		.remove { font: inherit; cursor: pointer; background: none; border: 0; color: inherit; padding: var(--iam-space-1) var(--iam-space-2); border-radius: var(--iam-radius-s); }
		.remove:hover { background: color-mix(in srgb, var(--iam-on-surface) 12%, transparent); }
		.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: var(--iam-space-4); padding-bottom: var(--iam-space-2); }
	`;

	/** Ids of the sub pages; set with a `.ids=` binding. */
	readonly ids = state<readonly number[]>([]);
	/** Format of a doc (its own, as the old widget navigated with doc.format); md until the meta is known. */
	readonly formatOf = state<(id: number) => string | undefined>(() => undefined);
	/** Title of a doc; read in the template, so titles that load later update the list. */
	readonly titleOf = state<(id: number) => string | undefined>(() => undefined);

	/** Full meta of a doc, for the card details (summary, version, dates). */
	readonly metaOf = state<(id: number) => DocMeta | undefined>(() => undefined);

	/** Editor only: adds a sub page; with it the widget shows the add button even without sub pages. */
	readonly addSubPage = state<((id: number) => void) | undefined>(undefined);
	/** Editor only: takes a sub page out of the list (the doc itself is not deleted). */
	readonly removeSubPage = state<((id: number) => void) | undefined>(undefined);
	/** The search the add popup shows (same box and results as the search page). */
	docSearch?: () => MergedSearch;

	#add(): void {
		const box = document.createElement('iam-doc-search') as DocSearch;
		box.style.minWidth = 'min(36rem, 85vw)';
		box.search.set(this.docSearch?.());
		const sheet = modal(box, 'Add subpage');
		box.pick.set(({ item }) => {
			this.addSubPage.peek()?.(item.id);
			sheet.close();
		});
	}

	/** Source of the doc (`user/repo`); sub pages live in the same repository. Empty: the default source. */
	readonly src = state<string | undefined>(undefined);

	protected override template() {
		return () => {
			const ids = this.ids.get();
			if (!ids.length && !this.addSubPage.get()) return;
			const href = (id: number) => docHref('doc', id, this.formatOf.get()(id) || 'md', this.src.get());
			const addButton = this.addSubPage.get()
				? t`<button type="button" class="add" title="Add subpage" aria-label="Add subpage" @click=${(e: Event) => { e.preventDefault(); this.#add(); }}>${unsafeHtml(svgIcon('plus'))}</button>`
				: null;
			const date = (d?: Date) => (d ? d.toLocaleDateString() : '');
			return t`<details open><summary>Subpages(${ids.length})${addButton}</summary><div class="cards">${ids.map((id) => {
				const m = this.metaOf.get()(id);
				const doc = { ...m, id, title: this.titleOf.get()(id) || m?.title || `#${id}` } as DocMeta;
				const remove = this.removeSubPage.get();
				const removeButton = remove
					? t`<button slot="action" type="button" class="remove" title="Remove from subpages" aria-label=${`Remove ${doc.title} from subpages`} @click=${() => remove(id)}>✕</button>`
					: null;
				const version = m?.version ? `v${m.version} ` : '';
				const dates = m?.createDate ? `${date(m.createDate)} - ${date(m.updateDate)}` : date(m?.updateDate);
				return t`<iam-doc-card .doc=${doc} .href=${href(id)} .srcLabel=${sourceLabel(this.src.get())}>${removeButton}<span slot="footer">${version}${dates}</span></iam-doc-card>`;
			})}</div></details>`;
		};
	}
}
