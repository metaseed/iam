// Where pages get the data sources: one `Repo` per source (`user/repo`), created on first use. Pages ask here instead of
// importing `caches.ts`, so there is one door to change or to fake in a test.
import { getAllCaches, getCaches, getSources } from '../caches.ts';
import { Repo } from '../repo/repo.ts';

export { Repo };

const repoOf = new WeakMap<object, Repo>();
const wrap = (caches: Awaited<ReturnType<typeof getCaches>>): Repo => {
	let repo = repoOf.get(caches);
	if (!repo) repoOf.set(caches, (repo = new Repo(caches)));
	return repo;
};

export const repos = {
	/** The repo of one source (`user/repo`); without a key, of the default source. */
	get: async (src?: string): Promise<Repo> => wrap(await getCaches(src)),
	/** The repos of every source, default first. */
	all: async (): Promise<Repo[]> => (await getAllCaches()).map(wrap),
	/** The sources in use, default first. */
	sources: getSources,
};
