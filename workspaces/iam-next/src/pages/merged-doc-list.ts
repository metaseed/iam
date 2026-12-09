// The combined home list: one `DocList` per source, shown as one list, newest update first. A doc is named by its
// source (`user/repo`, see `sourceKey`) and its id, since ids are only unique inside a source. No UI here.
import { computed } from '@std-ui/core';
import type { DocMeta } from '../cache/model.ts';
import type { DocList } from './doc-list.ts';

export interface SourceList {
	/** `user/repo` of the source. */
	key: string;
	list: DocList;
}

export interface MergedDoc {
	src: string;
	meta: DocMeta;
}

/** Identity of a doc over all sources, for keys and the "being deleted" set. */
export const docRef = (src: string, id: number): string => `${src}#${id}`;

export function createMergedDocList(sources: readonly SourceList[]) {
	const all = <T>(read: (l: DocList) => T) => sources.map((s) => read(s.list));
	const byKey = new Map(sources.map((s) => [s.key, s.list]));

	return {
		sources: sources.map((s) => s.key),
		docs: computed<MergedDoc[]>(() =>
			sources
				.flatMap((s) => s.list.docs.get().map((meta) => ({ src: s.key, meta })))
				.sort((a, b) => b.meta.updateDate.getTime() - a.meta.updateDate.getTime()),
		),
		/** True while any source loads. */
		loading: computed(() => all((l) => l.loading.get()).some(Boolean)),
		loadingMore: computed(() => all((l) => l.loadingMore.get()).some(Boolean)),
		/** The first error of a source; the others still show their docs. */
		error: computed(() => all((l) => l.error.get()).find((e) => e !== undefined)),
		/** Which sources failed, to name them in the message. */
		failed: computed(() => sources.filter((s) => s.list.error.get() !== undefined).map((s) => s.key)),
		/** Nothing more to load in any source. */
		exhausted: computed(() => all((l) => l.exhausted.get()).every(Boolean)),
		/** At least one source has been read. */
		loaded: computed(() => all((l) => l.loaded.get()).some(Boolean)),

		load: () => Promise.all(all((l) => l.load())).then(() => undefined),
		refresh: () => Promise.all(all((l) => l.refresh())).then(() => undefined),
		more: () => Promise.all(sources.filter((s) => !s.list.exhausted.peek()).map((s) => s.list.more())).then(() => undefined),
		remove(src: string, id: number): Promise<void> {
			const list = byKey.get(src);
			return list ? list.remove(id) : Promise.reject(new Error(`Unknown data source: ${src}`));
		},
	};
}

export type MergedDocList = ReturnType<typeof createMergedDocList>;
