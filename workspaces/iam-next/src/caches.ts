// The app's sets of caches (store -> IndexedDB -> GitHub), one per data repository ("source"), created on first use.
// The sources are the repository of `config.json` (with the Me page override) plus the extra ones stored in this browser;
// the first is the default. Every set has its own store, its own IndexedDB and numeric doc ids, so ids are only unique
// inside a source: outside the caches a doc is named by `src` (see `sourceKey`) and `id`.
import { createCaches } from './cache/index.ts';
import { loadBaseConfig, loadSources, sourceKey, type GithubRepoConfig } from './config.ts';
import { cacheSchema } from './lib/schema.ts';

export type Caches = ReturnType<typeof createCaches> & { source: GithubRepoConfig; key: string };

const sets = new Map<string, Promise<Caches>>();

/** One IndexedDB per repository, so docs of `iam-data` never show up while `iam-test` is in use. The repository of
 *  `config.json` keeps the original name, so existing caches and unsaved drafts stay where they were. */
export function cacheDbName(base: GithubRepoConfig, used: GithubRepoConfig): string {
	return sourceKey(base) === sourceKey(used) ? cacheSchema.name : `${cacheSchema.name}:${sourceKey(used)}`;
}

function open(source: GithubRepoConfig, defaultSource: GithubRepoConfig): Promise<Caches> {
	const key = sourceKey(source);
	let p = sets.get(key);
	if (!p) {
		p = loadBaseConfig().then((base) => {
			const caches = createCaches({ github: source, dbName: cacheDbName(base.storage.github, source), src: key === sourceKey(defaultSource) ? undefined : key });
			caches.start();
			return Object.assign(caches, { source, key });
		});
		p.catch(() => sets.delete(key)); // let a later call retry
		sets.set(key, p);
	}
	return p;
}

/** The sources in use, default first. */
export const getSources = (): Promise<GithubRepoConfig[]> => loadSources();

/** The caches of one source (`user/repo`, any letter case); without a key, of the default source. */
export async function getCaches(src?: string): Promise<Caches> {
	const sources = await loadSources();
	const wanted = src?.toLowerCase();
	const source = wanted ? sources.find((s) => sourceKey(s) === wanted) : sources[0];
	if (!source) throw new Error(src ? `Unknown or switched off data source: ${src}` : 'No data source is switched on (see the Me page)');
	return open(source, sources[0]!);
}

/** The caches of every source, default first (a failing source does not hide the others). */
export async function getAllCaches(): Promise<Caches[]> {
	const sources = await loadSources();
	const all = await Promise.allSettled(sources.map((s) => open(s, sources[0]!)));
	return all.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
}
