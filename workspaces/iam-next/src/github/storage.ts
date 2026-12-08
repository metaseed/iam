// Port of `GithubStorage.init()`: opens the data repository once, creating it when it does not exist (needs sign-in).
import { HttpError, type Http } from '../lib/http.ts';
import { Logger } from '../lib/logger.ts';
import { createGithubHttp, NotSignedInError, Repository } from './repository.ts';
import { credentials } from './auth.ts';

const log = Logger('github-storage');

export interface RepositoryConfig {
	userName: string;
	dataRepoName: string;
	/** Branch the docs live on, default master. */
	branch?: string;
}

/** The fallback when GitHub cannot be asked (offline, quota used up) and nothing is remembered. */
export const FALLBACK_BRANCH = 'master';
export const defaultBranchKey = (userName: string, dataRepoName: string): string => `iam.github.defaultBranch.${userName}/${dataRepoName}`;

/**
 * The branch to use: the configured one, else the repository's default branch (new repos use `main`, old ones `master`).
 * The answer is remembered in localStorage per repository, so signed out it costs one API call per browser, ever.
 * When it cannot be found out, `master` is used for now and the next start asks again.
 */
export async function resolveBranch(
	{ userName, dataRepoName, branch }: RepositoryConfig,
	http: Http,
	storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage,
	known?: string,
): Promise<string> {
	if (branch) return branch;
	const key = defaultBranchKey(userName, dataRepoName);
	const remember = (b: string) => {
		try {
			storage.setItem(key, b);
		} catch {
			/* storage full or blocked: ask again next time */
		}
		return b;
	};
	if (known) return remember(known);
	try {
		const stored = storage.getItem(key);
		if (stored) return stored;
	} catch {
		/* ignore */
	}
	try {
		const repo = await http.get<{ default_branch?: string }>(`/repos/${userName}/${dataRepoName}`);
		if (repo?.default_branch) return remember(repo.default_branch);
	} catch (e) {
		log.warn(`could not look up the default branch of ${userName}/${dataRepoName}; using ${FALLBACK_BRANCH}`, e);
	}
	return FALLBACK_BRANCH;
}

/** Looks the repository up, and creates it on 404 for a signed in user. */
export async function openRepository(config: RepositoryConfig, http: Http = createGithubHttp()): Promise<Repository> {
	const { userName, dataRepoName } = config;
	// Signed out: nothing can be created, and a lookup would cost one of the 60 anonymous API calls per hour, so only
	// the (remembered) default branch is looked up. A missing repository shows up as a 404 on the first read instead.
	if (!credentials.peek()) return new Repository(userName, dataRepoName, http, undefined, await resolveBranch(config, http));
	let known: string | undefined;
	try {
		known = (await http.get<{ default_branch?: string }>(`/repos/${userName}/${dataRepoName}`))?.default_branch;
	} catch (e) {
		if (!(e instanceof HttpError) || e.status !== 404) throw e;
		if (!credentials.peek()) throw new NotSignedInError();
		log.info(`repository ${userName}/${dataRepoName} not found; creating it`);
		await http.post('/user/repos', {
			name: dataRepoName,
			description: 'This is your first repository',
			homepage: 'https://github.com',
			private: false,
			auto_init: true,
			has_issues: true,
			has_projects: true,
			has_wiki: true,
		}, { retry: false });
		// just created: its default branch is looked up below
	}
	return new Repository(userName, dataRepoName, http, undefined, await resolveBranch(config, http, undefined, known));
}

/**
 * Memoized `openRepository`: concurrent callers share one lookup; a failure is not remembered, so the next call
 * tries again (the old code reset its replay subject on error too).
 */
export function lazyRepository(config: RepositoryConfig, http?: Http): () => Promise<Repository> {
	let pending: Promise<Repository> | undefined;
	return () => {
		pending ??= openRepository(config, http).catch((e) => {
			pending = undefined;
			throw e;
		});
		return pending;
	};
}
