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

let pending: Promise<AppConfig> | undefined;

export function loadConfig(baseHref = import.meta.env.BASE_URL): Promise<AppConfig> {
	pending ??= fetch(`${baseHref}config.json`).then(async (r) => {
		if (!r.ok) throw new Error(`config.json: HTTP ${r.status}`);
		return withRepoOverride((await r.json()) as AppConfig, readRepoOverride());
	});
	pending.catch(() => (pending = undefined)); // let a later call retry
	return pending;
}
