// Compares the published index with the one the issues would give now. The issues are the source of truth, so every
// difference is the index being behind (or ahead, for a doc that no longer exists).

import type { IndexEntry, IndexShard } from './index-file.ts';

export interface DocDrift {
	id: number;
	kind: 'missing' | 'extra' | 'changed';
	/** Fields that differ, for `changed`. */
	fields?: string[];
}

export interface Drift {
	docs: DocDrift[];
	/** Labels whose name, colour or description differ, are missing, or are extra. */
	labels: string[];
	/** Shard numbers that are expected but not published. */
	missingShards: number[];
}

const entries = (shards: Iterable<IndexShard>): Map<number, IndexEntry> => {
	const all = new Map<number, IndexEntry>();
	for (const s of shards) for (const d of s.docs) all.set(d.id, d);
	return all;
};

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export function diffIndex(
	expected: { shards: ReadonlyMap<number, IndexShard>; labels: readonly { name: string; color?: string; description?: string | null }[] },
	published: { shards: ReadonlyMap<number, IndexShard>; labels: readonly { name: string; color?: string; description?: string | null }[] },
): Drift {
	const want = entries(expected.shards.values());
	const have = entries(published.shards.values());
	const docs: DocDrift[] = [];
	for (const [id, w] of want) {
		const h = have.get(id);
		if (!h) {
			docs.push({ id, kind: 'missing' });
			continue;
		}
		const fields = [...new Set([...Object.keys(w), ...Object.keys(h)])].filter(
			(k) => !sameValue((w as unknown as Record<string, unknown>)[k], (h as unknown as Record<string, unknown>)[k]),
		);
		if (fields.length) docs.push({ id, kind: 'changed', fields });
	}
	for (const id of have.keys()) if (!want.has(id)) docs.push({ id, kind: 'extra' });
	docs.sort((a, b) => b.id - a.id);

	const labelKey = (l: { name: string; color?: string; description?: string | null }) => JSON.stringify([l.color ?? '', l.description ?? '']);
	const wl = new Map(expected.labels.map((l) => [l.name, labelKey(l)]));
	const hl = new Map(published.labels.map((l) => [l.name, labelKey(l)]));
	const labels = [...new Set([...wl.keys(), ...hl.keys()])].filter((n) => wl.get(n) !== hl.get(n)).sort();

	const missingShards = [...expected.shards.keys()].filter((n) => !published.shards.has(n)).sort((a, b) => a - b);
	return { docs, labels, missingShards };
}

export const hasDrift = (d: Drift): boolean => d.docs.length > 0 || d.labels.length > 0 || d.missingShards.length > 0;
