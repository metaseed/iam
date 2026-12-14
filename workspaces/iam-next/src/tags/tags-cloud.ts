// The tags manager, shown in a dialog from the home page: the same `<iam-tag-manager>` as the editor page uses, one per
// data source (a tag is a label of one repository). A chip opens the editor of that tag (name, color, description, the
// docs that have it); the "find or create" input narrows the list and starts a new tag.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { getAllCaches } from '../caches.ts';
import { createTagActions, type TagActions } from './tag-actions.ts';
import './tag-manager.ts';
import type { TagManager } from './tag-manager.ts';
import { createMergedSearch, type MergedSearch } from '../search/merged-search.ts';
import { searchPart } from '../search/docs-search.ts';
import { randomColor } from './tag-color.ts';
import type { TagManagerActions } from './types.ts';
import { pageSkeleton, skeletonStyles } from '../ui/skeleton/skeleton.ts';

/** What the manager dialog may do for one source: everything, a new tag gets a random color. */
const managerActions = (actions: TagActions): TagManagerActions => ({
	allTags: actions.allTags,
	addTag: (name, color, description) => actions.create(name, color ?? randomColor(), description ?? ''),
	editTag: actions.edit,
	deleteTag: actions.remove,
	docsWithTag: (name) => actions.docsWithTag(name),
	removeTagFromDoc: actions.removeFromDoc,
	addDocToTag: actions.addToDoc,
});

interface Source {
	key: string;
	docSearch: () => MergedSearch;
	manager: TagManagerActions;
	actions: TagActions;
}

@tag('iam-tags-cloud')
export class TagsCloud extends UIElement {
	static override styles = [skeletonStyles, css`
		:host { display: block; }
		.source { margin: var(--ui-space-4) 0 var(--ui-space-2); font-size: var(--ui-font-size-small); font-weight: 500; color: var(--ui-on-surface-muted); }
		.source:first-child { margin-top: 0; }
	`];

	/** One manager per source, stacked; the default source is first. */
	readonly #sources = state<readonly Source[] | undefined>(undefined);
	/** A tag to show selected: its editor opens once the tags are loaded (the tag the page behind it is about). */
	select?: string;
	#started = false;

	protected override connect(): void {
		if (this.#started) return;
		this.#started = true;
		void getAllCaches().then((all) => {
			const sources = all.map((caches, i) => {
				const { key, store, storeCache, githubCache } = caches;
				let search: MergedSearch | undefined;
				const actions = createTagActions({ store, storeCache, githubCache, src: i === 0 ? undefined : key });
				return {
				key,
				docSearch: () => (search ??= createMergedSearch([searchPart(caches)])),
				manager: managerActions(actions),
				actions,
				};
			});
			this.#sources.set(sources);
			// the cached labels show meanwhile
			void Promise.all(sources.map(({ actions }) => actions.load())).then(() => requestAnimationFrame(() => this.#select(sources)));
		}, (e) => console.error('tags manager: caches', e));
	}

	/** Opens the editor of the select tag in the source that has it. */
	#select(sources: readonly Source[]): void {
		const name = this.select;
		if (!name) return;
		const managers = [...this.querySelectorAll<TagManager>('iam-tag-manager')];
		const i = sources.findIndex(({ actions }) => actions.lookup(name));
		if (i >= 0) managers[i]?.editTagNamed(name);
	}

	protected override template() {
		return () => {
			const sources = this.#sources.get();
			if (!sources) return pageSkeleton();
			if (!sources.length) return t`<p>No data source.</p>`;
			const many = sources.length > 1;
			return t`${sources.map(({ key, actions, manager, docSearch }) => t`${many ? t`<h3 class="source">${key}</h3>` : null}
				<iam-tag-manager .manage=${true} .search=${true}
					.lookup=${actions.lookup} .actions=${manager} .docSearch=${docSearch}></iam-tag-manager>`)}`;
		};
	}
}
