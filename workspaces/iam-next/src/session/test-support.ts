// A small stand-in for a `Repo` (a real `DocStore`, fake lower levels) for the session tests.
import type { Caches } from '../caches.ts';
import { Repo } from '../repo/repo.ts';
import { DocStore } from '../store/doc-store.ts';
import { StoreCache } from '../store/store-cache.ts';

export function createDocStoreForTest(over: { update?: (...args: never[]) => Promise<unknown> } = {}): { repo: Repo; store: DocStore } {
	const store = new DocStore();
	store.contents.upsert({ id: 7, content: '# Seven', sha: 'a', format: 'md', isDeleted: false });
	store.metas.upsert({ id: 7, title: 'Seven', createDate: new Date(0), updateDate: new Date(0), isDeleted: false, tag: [] } as never);
	const next = {
		readBulkMeta: async function* () {},
		readMeta: async function* () {},
		readContent: async function* () {},
		create: async () => { throw new Error('not used'); },
		update: over.update ?? (async () => { throw new Error('not used'); }),
		delete: async () => {},
		dirtyIds: async () => [] as number[],
	};
	const storeCache = new StoreCache(store, next as never);
	const githubCache = { listLabels: async () => [], history: async () => [], readCommit: async () => undefined, readVersion: async () => '' };
	return { store, repo: new Repo({ store, storeCache, githubCache, source: {}, key: 'x' } as unknown as Caches) };
}
