// Replaces Angular's ConfigService: loads `public/config.json` once (same shape as the old assets/config.json).
// The data repository can be overridden per browser (`iam.github.repo` in localStorage, set on the Me page), e.g. to
// try writes against a scratch repo without touching the real one.
export interface GithubRepoConfig {
	userName: string;
	dataRepoName: string;
	branch?: string;
}

export interface AppConfig {
	hotkeys: Record<string, string[]>;
	storage: { github: GithubRepoConfig };
	/** "Sign in with GitHub" (needs the proxy in /worker); without it the Me page offers only the token form. */
	oauth?: { clientId: string; proxyUrl: string; scope?: string };
}

export const REPO_OVERRIDE_KEY = 'iam.github.repo';

/** The stored override, with only valid (non-empty string) fields kept; undefined when there is none. */
export function readRepoOverride(storage: Pick<Storage, 'getItem'> = localStorage): Partial<GithubRepoConfig> | undefined {
	try {
		const raw = storage.getItem(REPO_OVERRIDE_KEY);
		if (!raw) return undefined;
		const o = JSON.parse(raw) as Record<string, unknown>;
		const pick = (k: string) => (typeof o[k] === 'string' && (o[k] as string).trim() ? (o[k] as string).trim() : undefined);
		const result: Partial<GithubRepoConfig> = {};
		for (const k of ['userName', 'dataRepoName', 'branch'] as const) {
			const v = pick(k);
			if (v) result[k] = v;
		}
		return Object.keys(result).length ? result : undefined;
	} catch {
		return undefined;
	}
}

export function withRepoOverride(config: AppConfig, override: Partial<GithubRepoConfig> | undefined): AppConfig {
	if (!override) return config;
	return { ...config, storage: { ...config.storage, github: { ...config.storage.github, ...override } } };
}

/** Stores the override; an empty one removes it. */
export function writeRepoOverride(override: Partial<GithubRepoConfig> | undefined, storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage): void {
	if (override && Object.values(override).some((v) => v?.trim())) storage.setItem(REPO_OVERRIDE_KEY, JSON.stringify(override));
	else storage.removeItem(REPO_OVERRIDE_KEY);
}

/** Keeps only the fields that differ from `base`, so a value equal to config.json is not pinned as an override. */
export function diffRepoOverride(base: GithubRepoConfig, entered: Partial<GithubRepoConfig>): Partial<GithubRepoConfig> | undefined {
	const result: Partial<GithubRepoConfig> = {};
	for (const k of ['userName', 'dataRepoName', 'branch'] as const) {
		const v = entered[k]?.trim();
		if (v && v !== (base[k] ?? '')) result[k] = v;
	}
	return Object.keys(result).length ? result : undefined;
}

/**
 * After signing in as `login`: when no user was chosen by hand and the login is not the configured owner, the
 * user's own repository is meant (they cannot write to somebody else's), so the override gets their login.
 * Returns the override to store; an existing user choice is never replaced.
 */
export function overrideForLogin(base: GithubRepoConfig, login: string, existing: Partial<GithubRepoConfig> | undefined): Partial<GithubRepoConfig> | undefined {
	if (existing?.userName) return existing;
	if (!login || login.toLowerCase() === base.userName.toLowerCase()) return existing;
	return { ...existing, userName: login };
}

// ---- Several data repositories ("sources"). The first one is the default (new docs go there). -------------------

export const SOURCES_KEY = 'iam.github.sources';

/** Stable identity of a source, case-insensitive: `user/repo`. Used in links (`src=`), cache names and list keys. */
export const sourceKey = (s: Pick<GithubRepoConfig, 'userName' | 'dataRepoName'>): string => `${s.userName}/${s.dataRepoName}`.toLowerCase();

/** The stored list of extra sources, valid entries only (user and repo must be non-empty). Empty when none is stored. */
export function readSources(storage: Pick<Storage, 'getItem'> = localStorage): GithubRepoConfig[] {
	try {
		const raw = storage.getItem(SOURCES_KEY);
		const list = raw ? (JSON.parse(raw) as unknown) : [];
		if (!Array.isArray(list)) return [];
		const out: GithubRepoConfig[] = [];
		for (const o of list as Array<Record<string, unknown>>) {
			const s = (k: string) => (typeof o?.[k] === 'string' ? (o[k] as string).trim() : '');
			if (!s('userName') || !s('dataRepoName')) continue;
			const branch = s('branch');
			out.push(branch ? { userName: s('userName'), dataRepoName: s('dataRepoName'), branch } : { userName: s('userName'), dataRepoName: s('dataRepoName') });
		}
		return out;
	} catch {
		return [];
	}
}

/** Stores the list; an empty list removes it. */
export function writeSources(list: GithubRepoConfig[], storage: Pick<Storage, 'setItem' | 'removeItem'> = localStorage): void {
	if (list.length) storage.setItem(SOURCES_KEY, JSON.stringify(list));
	else storage.removeItem(SOURCES_KEY);
}

/** `list` plus `entry`; unchanged when the entry has no user or repository or is already there (by key). */
export function addSource(list: GithubRepoConfig[], entry: Partial<GithubRepoConfig>): GithubRepoConfig[] {
	const userName = entry.userName?.trim() ?? '';
	const dataRepoName = entry.dataRepoName?.trim() ?? '';
	const branch = entry.branch?.trim();
	if (!userName || !dataRepoName || list.some((s) => sourceKey(s) === sourceKey({ userName, dataRepoName }))) return list;
	return [...list, branch ? { userName, dataRepoName, branch } : { userName, dataRepoName }];
}

export function removeSource(list: GithubRepoConfig[], key: string): GithubRepoConfig[] {
	return list.filter((s) => sourceKey(s) !== key.toLowerCase());
}

/**
 * All sources in use, default first, without duplicates (by key). The first is the repository of `config.json` with the
 * Me page override applied (what the app used before there were several); the stored extra sources follow.
 */
export function resolveSources(config: AppConfig, extra: GithubRepoConfig[] = []): GithubRepoConfig[] {
	const seen = new Set<string>();
	return [config.storage.github, ...extra].filter((s) => {
		const k = sourceKey(s);
		return seen.has(k) ? false : (seen.add(k), true);
	});
}

export async function loadSources(baseHref = import.meta.env.BASE_URL): Promise<GithubRepoConfig[]> {
	return resolveSources(await loadConfig(baseHref), readSources());
}

let pendingBase: Promise<AppConfig> | undefined;

/** `config.json` as shipped, without the per-browser override. */
export function loadBaseConfig(baseHref = import.meta.env.BASE_URL): Promise<AppConfig> {
	pendingBase ??= fetch(`${baseHref}config.json`).then(async (r) => {
		if (!r.ok) throw new Error(`config.json: HTTP ${r.status}`);
		return (await r.json()) as AppConfig;
	});
	pendingBase.catch(() => (pendingBase = undefined)); // let a later call retry
	return pendingBase;
}

export function loadConfig(baseHref = import.meta.env.BASE_URL): Promise<AppConfig> {
	return loadBaseConfig(baseHref).then((base) => withRepoOverride(base, readRepoOverride()));
}
