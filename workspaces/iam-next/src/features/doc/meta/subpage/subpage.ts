// Replaces `i-subpage` (view part): links to the sub pages of a doc, titled from the cache when the title is known.
import { css, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import type { DocMeta } from '../../../../cache/model.ts';
import type { MergedSearch } from '../../../../search/merged-search.ts';
import { pickDoc } from '../../../../search/pick-doc.ts';
import '../../../../ui/doc-card.ts';
import { svgIcon } from '@std-ui/components';
import { sourceLabel } from '../../../../lib/source-label.ts';
import { docHref } from '../../../../lib/doc-link.ts';

@tag('iam-subpage')
export class SubPage extends UIElement {
	// light DOM, so the global base.css rules for <ui-accordion-item> apply (no `ui-root` needed for it)
	static override styles = css`
		/* set apart from the tags above and the content below: space plus hairlines */
		:host { display: block; margin-block: var(--ui-space-4); padding-block: var(--ui-space-3); border-block: 1px solid var(--ui-divider); }
		ui-accordion-item { position: relative; }
		/* the add button sits in the heading row, left of the accordion chevron */
		.add { position: absolute; top: 0; right: var(--ui-space-6, 2rem); transform: translateY(-15%); display: inline-flex; align-items: center; justify-content: center; width: var(--ui-touch); height: var(--ui-touch); padding: 0; cursor: pointer; background: none; border: 1px solid transparent; border-radius: 50%; color: var(--ui-primary); }
		.add:hover { background: var(--ui-divider); }
		.add svg { width: 1.25rem; height: 1.25rem; }
		.remove { font: inherit; cursor: pointer; background: none; border: 0; color: inherit; padding: var(--ui-space-1) var(--ui-space-2); border-radius: var(--ui-radius-s); }
		.remove:hover { background: color-mix(in srgb, var(--ui-on-surface) 12%, transparent); }
		.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: var(--ui-space-4); padding-bottom: var(--ui-space-2); }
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
		pickDoc(this.docSearch?.(), 'Add subpage', (id) => this.addSubPage.peek()?.(id));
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
			return t`<ui-accordion-item label=${`Subpages(${ids.length})`} open>${addButton}<div class="cards">${ids.map((id) => {
				const m = this.metaOf.get()(id);
				const doc = { ...m, id, title: this.titleOf.get()(id) || m?.title || `#${id}` } as DocMeta;
				const remove = this.removeSubPage.get();
				const removeButton = remove
					? t`<button slot="action" type="button" class="remove" title="Remove from subpages" aria-label=${`Remove ${doc.title} from subpages`} @click=${() => remove(id)}>✕</button>`
					: null;
				const version = m?.version ? `v${m.version} ` : '';
				const dates = m?.createDate ? `${date(m.createDate)} - ${date(m.updateDate)}` : date(m?.updateDate);
				return t`<iam-doc-card .doc=${doc} .href=${href(id)} .srcLabel=${sourceLabel(this.src.get())}>${removeButton}<span slot="footer">${version}${dates}</span></iam-doc-card>`;
			})}</div></ui-accordion-item>`;
		};
	}
}
