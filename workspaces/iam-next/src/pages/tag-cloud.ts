// State of the tags cloud (port of `TagsCloudComponent` + `TagsCloudService`): the repository's labels as chips, one
// selected for editing (name, color, description) or a new one being drafted, plus the docs that carry the selected
// tag. No UI here, so it is unit tested with a fake GitHub cache.
import { computed, state } from '@std-ui/core';
import type { DocMeta } from '../cache/model.ts';
import type { GithubCache } from '../cache/github-cache.ts';
import type { DocStore, Tag } from '../store/doc-store.ts';

export interface TagCloudDeps {
	store: DocStore;
	github: Pick<GithubCache, 'listLabels' | 'createLabel' | 'editLabel' | 'deleteLabel' | 'docsWithTag'>;
}

export const isColor = (color: string): boolean => /^[0-9a-f]{6}$/i.test(color);
export const randomColor = (random = Math.random): string => Math.floor(random() * 0xffffff).toString(16).padStart(6, '0');

export function createTagCloud({ store, github }: TagCloudDeps) {
	const tags = computed(() => [...store.tags.get({ depth: 1 })].sort((a, b) => a.name.localeCompare(b.name)));
	/** Name of the tag being edited; `undefined` while a new tag is drafted. */
	const selected = state<string | undefined>(undefined);
	const name = state('');
	const color = state('');
	const description = state('');
	const docs = state<DocMeta[]>([]);
	const loading = state(false);
	const error = state<unknown>(undefined);
	const docsLoading = state(false);

	const current = (): Tag | undefined => (selected.get() === undefined ? undefined : store.tags.getByKey(selected.get()!));

	let docsRun = 0;
	async function loadDocs(tag: string | undefined): Promise<void> {
		const run = ++docsRun;
		docs.set([]);
		if (tag === undefined) return;
		docsLoading.set(true);
		try {
			const found = await github.docsWithTag(tag);
			if (run === docsRun) docs.set(found);
		} catch (e) {
			if (run === docsRun) error.set(e);
		} finally {
			if (run === docsRun) docsLoading.set(false);
		}
	}

	function fill(tag: Tag | undefined): void {
		name.set(tag?.name ?? '');
		color.set(tag?.color ?? randomColor());
		description.set(tag?.description ?? '');
	}

	/** Runs a write; the error is kept for the UI and rethrown to the caller. */
	async function write<T>(fn: () => Promise<T>): Promise<T> {
		loading.set(true);
		error.set(undefined);
		try {
			return await fn();
		} catch (e) {
			error.set(e);
			throw e;
		} finally {
			loading.set(false);
		}
	}

	const nameTaken = (n: string) => store.tags.hasKey(n); // tracked: read by computeds
	const colorOk = () => isColor(color.get());

	const api = {
		tags,
		selected,
		name,
		color,
		description,
		docs,
		docsLoading,
		loading,
		error,

		/** Reads all labels from GitHub into the store (the cached ones show meanwhile). */
		async load(): Promise<void> {
			loading.set(true);
			error.set(undefined);
			try {
				await github.listLabels();
			} catch (e) {
				error.set(e);
			} finally {
				loading.set(false);
			}
		},

		/** Selects a tag for editing, or starts a new one with a random color when `tagName` is undefined. */
		select(tagName: string | undefined): void {
			selected.set(tagName);
			fill(tagName === undefined ? undefined : store.tags.peekByKey(tagName));
			void loadDocs(tagName);
		},

		newColor: (): void => color.set(randomColor()),

		/** An existing tag was changed in the form (and is valid): the apply button shows. */
		canApply: computed((): boolean => {
			const tag = current();
			const n = name.get().trim();
			if (!tag || !n || !colorOk()) return false;
			if (n !== tag.name && nameTaken(n)) return false;
			return n !== tag.name || color.get().toLowerCase() !== (tag.color ?? '').toLowerCase() || description.get() !== (tag.description ?? '');
		}),

		/** The form holds a name that no tag has yet: add it as a new tag (also from a selected tag, as a copy). */
		canAdd: computed((): boolean => {
			const n = name.get().trim();
			return !!n && colorOk() && !nameTaken(n);
		}),

		async apply(): Promise<void> {
			const old = selected.peek();
			if (old === undefined || !api.canApply.peek()) return;
			const n = name.peek().trim();
			const label = await write(() => github.editLabel(old, { newName: n !== old ? n : undefined, color: color.peek().toLowerCase(), description: description.peek() }));
			if (label.name !== old) store.tags.removeKey(old);
			store.tags.upsert({ name: label.name, color: label.color, description: label.description, default: label.default });
			selected.set(label.name);
		},

		async add(): Promise<void> {
			if (!api.canAdd.peek()) return;
			const label = await write(() => github.createLabel({ name: name.peek().trim(), color: color.peek().toLowerCase(), description: description.peek() }));
			store.tags.upsert({ name: label.name, color: label.color, description: label.description, default: label.default });
			api.select(label.name);
		},

		/** The caller confirms first: GitHub removes the tag from every doc that has it. */
		async remove(): Promise<void> {
			const old = selected.peek();
			if (old === undefined) return;
			await write(() => github.deleteLabel(old));
			store.tags.removeKey(old);
			api.select(undefined);
		},
	};
	return api;
}

export type TagCloud = ReturnType<typeof createTagCloud>;
