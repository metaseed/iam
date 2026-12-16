// Replaces `i-subpage` (view part): the sub pages of a doc as cards or as a tree, titled from the cache when the title is known.
import { confirm, svgIcon, type MenuItem } from '@std-ui/components';
import { css, state, t, tag, unsafeHtml, UIElement } from '@std-ui/core';
import type { DocMeta } from '../../../../cache/model.ts';
import { docHref, newSubDocHref } from '../../../../lib/doc-link.ts';
import { sourceLabel } from '../../../../lib/source-label.ts';
import '../../../../pages/doc-tree-view.ts';
import type { DocTreeView, RootList } from '../../../../pages/doc-tree-view.ts';
import { pickDoc } from '../../../../search/pick-doc.ts';
import { nav } from '../../../../services/nav.ts';
import type { EditActions } from '../../../../session/edit-actions.ts';
import '../../../../ui/doc-card.ts';
import '../../../../ui/icons.ts';
import { setSubpageLayout, subpageLayout } from './subpage-view.ts';

@tag('iam-subpage')
export class SubPage extends UIElement {
	// light DOM, so the global base.css rules for <ui-accordion-item> apply (no `ui-root` needed for it)
	static override styles = css`
		/* set apart from the tags above and the content below: space plus hairlines */
		:host { display: block; margin-block: var(--ui-space-4); padding-block: var(--ui-space-3); border-block: 1px solid var(--ui-divider); }
		ui-accordion-item { position: relative; }
		/* the icon buttons sit in the heading row, left of the accordion chevron */
		.tools { position: absolute; top: 0; right: var(--ui-space-6, 2rem); transform: translateY(-15%); display: flex; }
		.tools button { display: inline-flex; align-items: center; justify-content: center; width: var(--ui-touch); height: var(--ui-touch); padding: 0; cursor: pointer; background: none; border: 1px solid transparent; border-radius: 50%; color: var(--ui-primary); }
		.tools button:hover { background: var(--ui-divider); }
		.tools svg { width: 1.25rem; height: 1.25rem; }
		.remove { font: inherit; cursor: pointer; background: none; border: 0; color: inherit; padding: var(--ui-space-1) var(--ui-space-2); border-radius: var(--ui-radius-s); }
		.remove:hover { background: color-mix(in srgb, var(--ui-on-surface) 12%, transparent); }
		.cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr)); gap: var(--ui-space-4); padding-bottom: var(--ui-space-2); }
	`;

	/** Ids of the sub pages (view: from the doc's text, editor: from its draft); set with a `.ids=` binding. */
	readonly ids = state<readonly number[]>([]);
	/** Id of this doc: the root of the tree layout. */
	readonly docId = state<number | undefined>(undefined);
	/** Source of the doc (`user/repo`); sub pages live in the same repository. Empty: the default source. */
	readonly src = state<string | undefined>(undefined);
	/** Format of a doc (its own, as the old widget navigated with doc.format); md until the meta is known. */
	readonly formatOf = state<(id: number) => string | undefined>(() => undefined);
	/** Title of a doc; read in the template, so titles that load later update the list. */
	readonly titleOf = state<(id: number) => string | undefined>(() => undefined);
	/** Full meta of a doc, for the card details (summary, version, dates). */
	readonly metaOf = state<(id: number) => DocMeta | undefined>(() => undefined);
	/** Editor only: what changes the page (add / remove / save, the add popup's search). Its presence is the edit mode: the widget then shows the menu even without sub pages. */
	readonly actions = state<EditActions | undefined>(undefined);

	/**
	 * The one model both layouts show: this page's list, and how to change it, which only exists while the page is edited.
	 * The tree is given this, so the two layouts can never disagree.
	 */
	readonly #root: RootList = {
		ids: () => this.ids.get(),
		edit: () => {
			const a = this.actions.get();
			return a && { add: a.addSubPage, remove: a.removeSubPage, save: a.saveDoc };
		},
	};

	protected override template() {
		return () => {
			const ids = this.#root.ids();
			const editing = !!this.actions.get();
			if (!ids.length && !editing) return;
			const docId = this.docId.get();
			const asTree = subpageLayout() === 'tree' && docId !== undefined;
			const heading = `Subpages(${ids.length})`;
			const body = asTree ? this.#tree(docId) : this.#cards(ids);
			return t`<ui-accordion-item label=${heading} open>${this.#tools(docId, ids.length > 0, asTree)}${body}</ui-accordion-item>`;
		};
	}

	/** The icon buttons in the heading row: the layout switch, and in the editor the menu that adds sub pages. */
	#tools(docId: number | undefined, hasSubPages: boolean, asTree: boolean) {
		const label = asTree ? 'Show as cards' : 'Show as tree';
		const layoutButton = docId !== undefined && hasSubPages
			? t`<button type="button" title=${label} aria-label=${label} aria-pressed=${String(asTree)} @click=${() => void this.#switchLayout(asTree)}>${unsafeHtml(svgIcon(asTree ? 'cards' : 'tree'))}</button>`
			: null;
		return t`<span class="tools">${layoutButton}${this.actions.get() ? this.#addMenu(docId) : null}</span>`;
	}

	/** Editor only: "New sub doc" opens the editor on a new doc that this page then lists; "Add sub page" picks an existing one. */
	#addMenu(docId: number | undefined) {
		const items: MenuItem[] = [
			...(docId !== undefined ? [{ id: 'new', label: 'New sub doc', icon: 'doc-add', go: () => nav.go(newSubDocHref(docId, this.src.get())) }] : []),
			{ id: 'add', label: 'Add sub page', icon: 'plus', go: () => this.#pickSubPage() },
		];
		return t`<ui-dropdown class="more" align="end" label="Actions" .items=${items}><ui-icon-button slot="trigger" icon="more-vert" label="Actions"><button type="button"></button></ui-icon-button></ui-dropdown>`;
	}

	#pickSubPage(): void {
		const actions = this.actions.peek();
		pickDoc(actions?.docSearch(), 'Add subpage', (id) => actions?.addSubPage(id));
	}

	/** Cards <-> tree. Leaving the tree throws its unsaved edits away, so ask first. */
	async #switchLayout(fromTree: boolean): Promise<void> {
		const tree = this.querySelector<DocTreeView>('iam-doc-tree');
		if (fromTree && tree?.hasUnsaved && !(await confirm('Discard the unsaved changes in the tree?', { title: 'Unsaved changes', ok: 'Discard' }))) return;
		setSubpageLayout(fromTree ? 'cards' : 'tree');
	}

	#tree(docId: number) {
		return t`<iam-doc-tree .rootId=${docId} .root=${this.#root} .src=${this.src.get()}></iam-doc-tree>`;
	}

	#cards(ids: readonly number[]) {
		const remove = this.actions.get()?.removeSubPage;
		const date = (d?: Date) => (d ? d.toLocaleDateString() : '');
		return t`<div class="cards">${ids.map((id) => {
			const m = this.metaOf.get()(id);
			const doc = { ...m, id, title: this.titleOf.get()(id) || m?.title || `#${id}` } as DocMeta;
			const removeButton = remove
				? t`<button slot="action" type="button" class="remove" title="Remove from subpages" aria-label=${`Remove ${doc.title} from subpages`} @click=${() => remove(id)}>✕</button>`
				: null;
			const version = m?.version ? `v${m.version} ` : '';
			const dates = m?.createDate ? `${date(m.createDate)} - ${date(m.updateDate)}` : date(m?.updateDate);
			const href = docHref('doc', id, this.formatOf.get()(id) || 'md', this.src.get());
			return t`<iam-doc-card .doc=${doc} .href=${href} .srcLabel=${sourceLabel(this.src.get())}>${removeButton}<span slot="footer">${version}${dates}</span></iam-doc-card>`;
		})}</div>`;
	}
}
