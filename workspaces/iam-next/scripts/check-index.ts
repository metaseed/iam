// Drift check: is the published index (index.json + index-<n>.json) in step with the issues of the data repo?
// Read only (GET). Exit code 0 = in step, 1 = drift, 2 = bad usage.
//
//   GITHUB_TOKEN=... node scripts/check-index.ts <owner/repo> [branch]   one repository
//   GITHUB_TOKEN=... node scripts/check-index.ts                          every source of public/config.json
//
// Without a token it needs 1 API call per 100 issues + 1 for the labels (60 per hour) for each repository.
import { readFileSync } from 'node:fs';
import { issueToDocMeta } from '../src/cache/doc-meta.ts';
import { diffIndex, hasDrift } from '../src/cache/index-drift.ts';
import { buildIndex, INDEX_FILE_NAME, shardFileName, type IndexManifest, type IndexShard } from '../src/cache/index-file.ts';
import type { Issue, Label } from '../src/github/issues.ts';

interface Target {
	repo: string;
	/** Not set: the default branch of the repository, as GitHub reports it (`main` for new repositories, `master` for old ones). */
	branch?: string;
}

/** The repositories of `config.json` `storage.sources`, each with its own branch when it sets one. */
function configTargets(): Target[] {
	const file = new URL('../public/config.json', import.meta.url);
	const config = JSON.parse(readFileSync(file, 'utf8')) as { storage?: { sources?: { userName?: string; repoName?: string; branch?: string }[] } };
	return (config.storage?.sources ?? []).flatMap((s) => (s.userName && s.repoName ? [{ repo: `${s.userName}/${s.repoName}`, ...(s.branch && { branch: s.branch }) }] : []));
}

const [repoArg, branchArg] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (repoArg && !/^[^/]+\/[^/]+$/.test(repoArg)) {
	console.error('usage: node scripts/check-index.ts [<owner/repo> [branch]]');
	process.exit(2);
}
const targets: Target[] = repoArg ? [{ repo: repoArg, ...(branchArg && { branch: branchArg }) }] : configTargets();
if (!targets.length) {
	console.error('no repository given and public/config.json has no storage.sources');
	process.exit(2);
}

const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;

/** 0 = in step, 1 = drift. */
async function check(target: Target): Promise<number> {
	const { repo } = target;
	async function getAll<T>(path: string): Promise<T[]> {
		const all: T[] = [];
		for (let page = 1; ; page++) {
			const sep = path.includes('?') ? '&' : '?';
			const res = await fetch(`https://api.github.com/repos/${repo}${path}${sep}per_page=100&page=${page}`, {
				headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
			});
			if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}: ${(await res.text()).slice(0, 200)}`);
			const items = (await res.json()) as T[];
			all.push(...items);
			if (items.length < 100) return all;
		}
	}

	const branch = target.branch ?? (await getRepoDefaultBranch());

	async function getRepoDefaultBranch(): Promise<string> {
		const res = await fetch(`https://api.github.com/repos/${repo}`, {
			headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
		});
		if (!res.ok) throw new Error(`GitHub answered ${res.status} for the repository ${repo}`);
		return ((await res.json()) as { default_branch: string }).default_branch;
	}

	async function raw<T>(name: string): Promise<T | undefined> {
		const res = await fetch(`https://raw.githubusercontent.com/${repo}/${branch}/${name}`);
		if (res.status === 404) return undefined;
		if (!res.ok) throw new Error(`raw answered ${res.status} for ${name}`);
		return (await res.json()) as T;
	}

	const issues = (await getAll<Issue & { pull_request?: unknown }>('/issues?state=all')).filter((i) => !i.pull_request);
	const labels = await getAll<Label>('/labels');
	const expected = buildIndex(issues.map((i) => issueToDocMeta(i).meta), labels);

	const manifest = await raw<IndexManifest>(INDEX_FILE_NAME);
	if (!manifest) {
		console.error(`${repo}: no ${INDEX_FILE_NAME} published on ${repo}@${branch}`);
		return 1;
	}
	const shards = new Map<number, IndexShard>();
	for (let n = 0; n < manifest.shards; n++) {
		const shard = await raw<IndexShard>(shardFileName(n));
		if (shard) shards.set(n, shard);
	}

	const drift = diffIndex({ shards: expected.shards, labels }, { shards, labels: manifest.labels });
	if (!hasDrift(drift)) {
		console.log(`${repo}: index is in step: ${issues.length} docs, ${manifest.shards} shards, ${labels.length} labels (generated ${manifest.generatedAt})`);
		return 0;
	}
	console.log(`${repo}: index is behind the issues (generated ${manifest.generatedAt}):`);
	for (const n of drift.missingShards) console.log(`  shard ${n} is not published`);
	for (const name of drift.labels) console.log(`  label differs: ${name}`);
	for (const d of drift.docs.slice(0, 50)) console.log(`  doc ${d.id}: ${d.kind}${d.fields ? ` (${d.fields.join(', ')})` : ''}`);
	if (drift.docs.length > 50) console.log(`  ... and ${drift.docs.length - 50} more docs`);
	console.log('run the build-index workflow (workflow_dispatch) of this repository to refresh it');
	return 1;
}

let code = 0;
for (const target of targets) code = Math.max(code, await check(target));
process.exit(code);
