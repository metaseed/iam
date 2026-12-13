// What the tag manager (`<iam-tag-manager>`) needs from the app, built from one source's caches: the tags of the
// repository (its labels), create / change / delete a tag, and the docs that have a tag. The editor page and the tags
// dialog both use it, so a tag behaves the same in both. Writes need a signed-in user; a failure is shown in a
// snackbar and thrown again so the caller can keep its state.
import type { GithubCache } from '../cache/github-cache.ts';
import type { StoreCache } from '../store/store-cache.ts';
import type { DocStore, Tag } from '../store/doc-store.ts';
import type { TagDoc } from './types.ts';
import { docHref } from '../lib/doc-link.ts';
import { describeError } from '../lib/errors.ts';
import { isSignedIn } from '../github/auth.ts';
import { snackbar } from '../ui/overlay/native-snackbar.ts';
import { metaForText } from '../markdown/meta-for-text.ts';
import { addTagToText, removeTagFromText } from './tag-text.ts';

export interface TagActionsDeps {
	store: DocStore;
	storeCache: StoreCache;
	githubCache: GithubCache;
	/** Source (`user/repo`) of the docs for their links; absent for the default source. */
	src?: string;
}

/** The last (newest) value an async generator yields: the cached copy comes first, then a newer one. */
async function lastOf<T>(gen: AsyncGenerator<T>): Promise<T> {
	let last: T | undefined;
	for await (const v of gen) last = v;
	if (last === undefined) throw new Error('Nothing was read.');
	return last;
}

export function createTagActions({ store, storeCache, githubCache, src }: TagActionsDeps) {
	const fail = (what: string, e: unknown): never => {
		console.warn(`tags: ${what}`, e);
		snackbar(`Could not ${what}: ${describeError(e, { signedIn: isSignedIn() })}${isSignedIn() ? '' : ' Writing needs a signed-in user.'}`, { variant: 'danger' });
		throw e;
	};

	return {
		/** Every tag of the repository, by name. */
		allTags: (): readonly Tag[] => [...store.tags.get({ depth: 1 })].sort((a, b) => a.name.localeCompare(b.name)),
		lookup: (name: string): Tag | undefined => store.tags.getByKey(name),

		/** Reads the labels of the repository into the store (the cached ones show meanwhile). */
		async load(): Promise<void> {
			try {
				await githubCache.listLabels();
			} catch (e) {
				console.warn('tags: labels', e);
			}
		},

		/** Makes the tag a label of the repository; it shows at once and is taken back if GitHub says no. */
		async create(name: string, color: string, description = ''): Promise<void> {
			if (store.tags.hasKey(name)) return;
			store.tags.upsert({ name, color, description });
			try {
				await githubCache.createLabel({ name, color, description });
			} catch (e) {
				store.tags.removeKey(name);
				fail(`create the tag "${name}"`, e);
			}
		},

		/** Changes the color, description and (with `newName`) the name; GitHub keeps the tag on its docs. */
		async edit(name: string, { newName, color, description }: { newName?: string; color: string; description: string }): Promise<void> {
			try {
				const l = await githubCache.editLabel(name, { newName, color, description });
				if (l.name !== name) store.tags.removeKey(name);
				store.tags.upsert({ name: l.name, color: l.color, description: l.description, default: l.default });
			} catch (e) {
				fail(`change the tag "${name}"`, e);
			}
		},

		/** Deletes the label; GitHub removes it from every doc that has it. */
		async remove(name: string): Promise<void> {
			try {
				await githubCache.deleteLabel(name);
				store.tags.removeKey(name);
				snackbar(`Tag "${name}" deleted.`);
			} catch (e) {
				fail(`delete the tag "${name}"`, e);
			}
		},

		/** The docs that have the tag (title and link), except `exceptId`. */
		async docsWithTag(name: string, exceptId?: number): Promise<TagDoc[]> {
			const docs = await githubCache.docsWithTag(name);
			return docs.filter((d) => d.id !== exceptId).map((d) => ({ id: d.id, title: d.title, href: docHref('doc', d.id, d.format || 'md', src) }));
		},

		/** Takes the tag out of another doc: its head meta is changed and the doc is saved (one commit). */
		async removeFromDoc(docId: number, name: string): Promise<void> {
			try {
				const meta = store.getMeta(docId) ?? (await lastOf(storeCache.readMeta(docId)));
				const content = await lastOf(storeCache.readContent(docId, meta.format));
				const text = removeTagFromText(content.content, name);
				await storeCache.update({ ...metaForText(meta, text), tag: meta.tag?.filter((n) => n !== name) }, { ...content, content: text }, `remove tag ${name}`, true);
				githubCache.forgetTag(name);
				snackbar(`Tag "${name}" removed from "${meta.title}".`);
			} catch (e) {
				fail(`remove the tag "${name}" from that doc`, e);
			}
		},

		/** Puts the tag on another doc: its head meta is changed and the doc is saved (one commit). */
		async addToDoc(docId: number, name: string): Promise<TagDoc> {
			try {
				const meta = store.getMeta(docId) ?? (await lastOf(storeCache.readMeta(docId)));
				const content = await lastOf(storeCache.readContent(docId, meta.format));
				const text = addTagToText(content.content, name);
				await storeCache.update({ ...metaForText(meta, text), tag: [...new Set([...(meta.tag ?? []), name])] }, { ...content, content: text }, `add tag ${name}`, true);
				githubCache.forgetTag(name);
				snackbar(`Tag "${name}" added to "${meta.title}".`);
				// returned, because the search behind the list can take a while to know the new label
				return { id: docId, title: meta.title, href: docHref('doc', docId, meta.format || 'md', src) };
			} catch (e) {
				return fail(`add the tag "${name}" to that doc`, e);
			}
		},
	};
}

export type TagActions = ReturnType<typeof createTagActions>;
