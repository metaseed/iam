// Drift check: is the published index (index.json + index-<n>.json) in step with the issues of the data repo?
// Read only (GET). Exit code 0 = in step, 1 = drift, 2 = bad usage.
//
//   GITHUB_TOKEN=... node scripts/check-index.ts <owner/repo> [branch]
//
// Without a token it needs 1 API call per 100 issues + 1 for the labels (60 per hour).
import { issueToDocMeta } from '../src/cache/doc-meta.ts';
import { diffIndex, hasDrift } from '../src/cache/index-drift.ts';
import { buildIndex, INDEX_FILE_NAME, shardFileName, type IndexManifest, type IndexShard } from '../src/cache/index-file.ts';
import type { Issue, Label } from '../src/github/issues.ts';

const [repo, branch = 'master'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!repo || !/^[^/]+\/[^/]+$/.test(repo)) {
	console.error('usage: node scripts/check-index.ts <owner/repo> [branch]');
	process.exit(2);
}

const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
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
	console.error(`no ${INDEX_FILE_NAME} published on ${repo}@${branch}`);
	process.exit(1);
}
const shards = new Map<number, IndexShard>();
for (let n = 0; n < manifest.shards; n++) {
	const shard = await raw<IndexShard>(shardFileName(n));
	if (shard) shards.set(n, shard);
}

const drift = diffIndex({ shards: expected.shards, labels }, { shards, labels: manifest.labels });
if (!hasDrift(drift)) {
	console.log(`index is in step: ${issues.length} docs, ${manifest.shards} shards, ${labels.length} labels (generated ${manifest.generatedAt})`);
	process.exit(0);
}
console.log(`index is behind the issues (generated ${manifest.generatedAt}):`);
for (const n of drift.missingShards) console.log(`  shard ${n} is not published`);
for (const name of drift.labels) console.log(`  label differs: ${name}`);
for (const d of drift.docs.slice(0, 50)) console.log(`  doc ${d.id}: ${d.kind}${d.fields ? ` (${d.fields.join(', ')})` : ''}`);
if (drift.docs.length > 50) console.log(`  ... and ${drift.docs.length - 50} more docs`);
console.log('run the build-index workflow (workflow_dispatch) to refresh it');
process.exit(1);
