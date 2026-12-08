// Reads the sharded index (see `index-file.ts`) through a `read(path)` function (the raw endpoint in the app). Files are
// kept for `ttl` ms, a missing or unusable one too, so a repo without an index costs one request per `ttl`. Every
// method answers `undefined` when the index is not there, so the caller can fall back to the API.
import { Logger } from '../lib/logger.ts';
import type { Label } from '../github/issues.ts';
import { INDEX_FILE_NAME, parseManifest, parseShard, shardFileName, shardOf, shardStart, type ParsedManifest } from './index-file.ts';
import type { DocMeta } from './model.ts';

const log = Logger('index-reader');

export interface IndexReaderOptions {
	/** Reads a file of the data repo as text; throws (with `status` 404) when it does not exist. */
	read: (path: string) => Promise<string>;
	now?: () => number;
	/** How long a read file is reused. */
	ttl: number;
	/** The first page of a fresh list holds at least this many docs (it loads older shards until it does). */
	pageSize: number;
}

export interface IndexPage {
	metas: DocMeta[];
	/** The id range now covered: `low` is exclusive, `high` inclusive (a shard's whole range, not just its docs). */
	range: { low: number; high: number };
}

export class IndexReader {
	readonly #opts: IndexReaderOptions;
	#manifest?: { at: number; value: ParsedManifest | undefined };
	readonly #shards = new Map<number, { at: number; value: DocMeta[] | undefined }>();

	constructor(opts: IndexReaderOptions) {
		this.#opts = opts;
	}

	#now = () => (this.#opts.now ?? Date.now)();
	#fresh = (at: number) => this.#now() - at < this.#opts.ttl;

	async #load<T>(path: string, parse: (text: string) => T | undefined): Promise<T | undefined> {
		try {
			const value = parse(await this.#opts.read(path));
			if (!value) log.warn(`${path} is not usable`);
			return value;
		} catch (e) {
			if ((e as { status?: number })?.status !== 404) log.warn(`could not read ${path}`, e);
			return undefined;
		}
	}

	async manifest(): Promise<ParsedManifest | undefined> {
		if (this.#manifest && this.#fresh(this.#manifest.at)) return this.#manifest.value;
		const value = await this.#load(INDEX_FILE_NAME, parseManifest);
		this.#manifest = { at: this.#now(), value };
		return value;
	}

	async #shard(n: number): Promise<DocMeta[] | undefined> {
		const cached = this.#shards.get(n);
		if (cached && this.#fresh(cached.at)) return cached.value;
		const value = await this.#load(shardFileName(n), (text) => parseShard(text, n));
		this.#shards.set(n, { at: this.#now(), value });
		return value;
	}

	/** The labels (tags); needs no shard. */
	async labels(): Promise<Label[] | undefined> {
		return (await this.manifest())?.labels;
	}

	/** One doc's meta: reads only the shard it lives in. */
	async find(id: number): Promise<DocMeta | undefined> {
		const m = await this.manifest();
		if (!m) return undefined;
		const n = shardOf(id, m.shardSize);
		if (n >= m.shards) return undefined;
		return (await this.#shard(n))?.find((d) => d.id === id);
	}

	/** Every doc, newest first (all shards, in parallel). undefined if the manifest or any shard is unusable. */
	async all(): Promise<DocMeta[] | undefined> {
		const m = await this.manifest();
		if (!m) return undefined;
		const parts = await Promise.all(Array.from({ length: m.shards }, (_, n) => this.#shard(n)));
		if (parts.some((p) => !p)) return undefined;
		return parts.flatMap((p) => p!).sort((a, b) => b.id - a.id);
	}

	/**
	 * One page of the list. A fresh page (`key` undefined or `Number.MAX_VALUE`) is the newest shard, plus older ones
	 * until it has `pageSize` docs. Otherwise the shard just below (`isBelowKey`) or above `key`. The range covers the
	 * shards' whole id span, so a thin shard cannot make the list think it reached its end.
	 */
	async page(key: number | undefined, isBelowKey: boolean): Promise<IndexPage | undefined> {
		const m = await this.manifest();
		if (!m) return undefined;
		const { shardSize, shards } = m;
		if (shards === 0) return { metas: [], range: { low: 0, high: 0 } };
		const fresh = key === undefined || key === Number.MAX_VALUE;
		const wanted: number[] = [];
		if (fresh) {
			wanted.push(shards - 1);
		} else {
			const n = shardOf(isBelowKey ? key! - 1 : key! + 1, shardSize);
			if (n < 0 || n >= shards) return { metas: [], range: { low: key! - 1, high: key! } }; // nothing there
			wanted.push(n);
		}
		const metas: DocMeta[] = [];
		let oldest = wanted[0]!;
		let newest = wanted[0]!;
		for (let i = 0; i < wanted.length; i++) {
			const docs = await this.#shard(wanted[i]!);
			if (!docs) return undefined;
			metas.push(...docs);
			if (fresh && metas.length < this.#opts.pageSize && wanted[i]! > 0) wanted.push(wanted[i]! - 1);
			oldest = Math.min(oldest, wanted[i]!);
			newest = Math.max(newest, wanted[i]!);
		}
		metas.sort((a, b) => b.id - a.id);
		return { metas, range: { low: shardStart(oldest, shardSize) - 1, high: metas[0]?.id ?? (newest + 1) * shardSize } };
	}
}
