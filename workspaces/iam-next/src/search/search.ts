// Doc search: a fuzzy search over the docs held locally (Fuse.js, replaces `StoreSearchService`), the GitHub search
// hits, and the merge of both into one list with one entry per doc.
import Fuse, { type FuseResultMatch, type RangeTuple } from 'fuse.js';
import type { DocContent, DocMeta } from '../cache/model.ts';
import type { SearchHit } from '../cache/github-cache.ts';

/** A piece of text around matches; `indices` are `[start, end)` positions inside `fragment`. */
export interface TextMatch {
	fragment: string;
	matches: { text: string; indices: [number, number] }[];
}

export type SearchSource = 'store' | 'netFile' | 'netIssue';

export interface SearchItem {
	id: number;
	/** 0 to 1, higher is better. */
	score: number;
	title: string;
	textMatches: TextMatch[];
	sources: SearchSource[];
}

export interface LocalDoc {
	meta: DocMeta;
	content?: Pick<DocContent, 'content'>;
}

/** Characters kept around a match in a fragment (the old value). */
const MARGIN = 30;

/**
 * Groups the match ranges of one text into fragments: ranges closer than `MARGIN` share a fragment, which is the text
 * around them with `MARGIN` characters on each side. Indices are inside the fragment, end exclusive.
 */
export function fragmentsFor(value: string, indices: readonly RangeTuple[]): TextMatch[] {
	if (!indices.length) return [];
	const out: TextMatch[] = [];
	const flush = (group: readonly RangeTuple[]): void => {
		const low = Math.max(group[0]![0] - MARGIN, 0);
		const high = Math.min(value.length, group.at(-1)![1] + 1 + MARGIN);
		out.push({
			fragment: value.substring(low, high),
			matches: group.map(([s, e]) => ({ text: value.substring(s, e + 1), indices: [s - low, e + 1 - low] as [number, number] })),
		});
	};
	let start = 0;
	for (let i = 0; i < indices.length - 1; i++) {
		if (indices[i]![1] + MARGIN < indices[i + 1]![0]) {
			flush(indices.slice(start, i + 1));
			start = i + 1;
		}
	}
	flush(indices.slice(start));
	return out;
}

const fuseOptions = {
	includeScore: true,
	includeMatches: true,
	shouldSort: true,
	// The old search used Fuse's defaults, where a match more than about 60 characters into a doc hardly counted, so
	// content was searched only at its start. Searching the whole text needs `ignoreLocation`; a stricter threshold
	// keeps the fuzzy matches from turning into noise on long texts.
	ignoreLocation: true,
	threshold: 0.3,
	minMatchCharLength: 2,
	keys: [
		{ name: 'meta.title', weight: 0.4 },
		{ name: 'meta.summary', weight: 0.3 },
		{ name: 'content.content', weight: 0.3 },
	],
};

/** Fuzzy search over title, summary and content of the docs in the store; deleted docs are skipped. */
export function searchLocal(docs: readonly LocalDoc[], keyword: string): SearchItem[] {
	const query = keyword.trim();
	if (!query) return [];
	const fuse = new Fuse(
		docs.filter((d) => !d.meta.isDeleted),
		fuseOptions,
	);
	return fuse.search(query).map((hit) => ({
		id: hit.item.meta.id,
		score: +(1 - (hit.score ?? 1)).toFixed(4),
		title: hit.item.meta.title,
		// match ranges of the title and summary are not shown as fragments (the card has them), the content ones are
		textMatches: (hit.matches ?? []).flatMap((m: FuseResultMatch) => (m.key === 'content.content' && m.value ? fragmentsFor(m.value, m.indices) : [])),
		sources: ['store'] as SearchSource[],
	}));
}

/** The GitHub search result in the same shape (`text_matches` has the same fragment/matches layout). */
export function fromGithub(hits: readonly SearchHit[]): SearchItem[] {
	return hits.map((h) => ({
		id: h.id,
		score: h.score,
		title: h.title,
		textMatches: ((h.text_matches as { fragment?: string; matches?: { text: string; indices: [number, number] }[] }[] | undefined) ?? [])
			.filter((m): m is TextMatch => typeof m.fragment === 'string' && Array.isArray(m.matches)),
		sources: [h.source],
	}));
}

/**
 * One entry per doc. The old app listed a doc twice when the store and GitHub both found it; here the entry gets the
 * best score, the first non-empty title, the fragments of both (a fragment text only once) and both sources. Docs found
 * first keep their place, new ones follow.
 */
export function mergeResults(...lists: readonly (readonly SearchItem[])[]): SearchItem[] {
	const byId = new Map<number, SearchItem>();
	for (const list of lists) {
		for (const item of list) {
			const have = byId.get(item.id);
			if (!have) {
				byId.set(item.id, { ...item, textMatches: [...item.textMatches], sources: [...item.sources] });
				continue;
			}
			have.score = Math.max(have.score, item.score);
			have.title ||= item.title;
			for (const m of item.textMatches) if (!have.textMatches.some((x) => x.fragment === m.fragment)) have.textMatches.push(m);
			for (const s of item.sources) if (!have.sources.includes(s)) have.sources.push(s);
		}
	}
	return [...byId.values()];
}
