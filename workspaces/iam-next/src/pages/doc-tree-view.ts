// The doc tree in the home page side panel (replaces `ms-doc-tree`): the sub pages of a root doc as a tree of nested
// native `<details>` (styles in `ui/base.css`, keys in `ui/nav/tree.ts`), each node a link to its doc. Children are read
// when a node is first opened. No Web Awesome.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { getAllCaches } from '../caches.ts';
import { docHref } from '../lib/doc-link.ts';
import { treeKeys } from '../ui/nav/tree.ts';
import { createDocTree, type DocTree } from './doc-tree.ts';

/** The doc whose sub pages form the tree (as the old app). */
export const TREE_ROOT_ID = 1;

@tag('iam-doc-tree')
export class DocTreeView extends UIElement {
	static override styles = css`
		:host { display: block; }
		.root { display: block; margin-bottom: var(--iam-space-3); font-weight: 500; }
		.root a { color: inherit; }
		.source { margin: var(--iam-space-4) 0 var(--iam-space-2); font-size: var(--iam-font-size-small); font-weight: 500; color: var(--iam-on-surface-muted); }
		.source:first-child { margin-top: 0; }
		.tree .loading { padding: 0 var(--iam-space-2); color: var(--iam-on-surface-muted); }
		.tree a { color: inherit; text-decoration: none; }
		.tree a:hover { text-decoration: underline; }
	`;

	/** One tree per source (root doc 1 of each), stacked; the default source is first. */
	readonly #trees = state<readonly { key: string; tree: DocTree }[] | undefined>(undefined);
	#default = '';
	#started = false;
	#offKeys?: () => void;

	protected override connect(): void {
		this.classList.add('iam-ui');
		this.#offKeys = treeKeys(this);
		if (this.#started) return;
		this.#started = true;
		void getAllCaches().then((all) => {
			this.#default = all[0]?.key ?? '';
			const trees = all.map(({ key, store, storeCache }) => ({ key, tree: createDocTree({ store, storeCache, rootId: TREE_ROOT_ID }) }));
			this.#trees.set(trees);
			for (const { tree } of trees) void tree.load();
		}, (e) => console.error('doc tree: caches', e));
	}

	protected override disconnect(): void {
		this.#offKeys?.();
	}

	#link(src: string, id: number, title: string, format = 'md') {
		return t`<a href=${docHref('doc', id, format, src === this.#default ? undefined : src)}>${title}</a>`;
	}

	#node(src: string, tree: DocTree, id: number, path: ReadonlySet<number> = new Set()): ReturnType<typeof t> {
		const meta = tree.meta(id);
		// a doc listed under one of its own ancestors (or itself) would nest forever: leave that link out of the tree
		const ids = tree.childIds(id).filter((c) => c !== id && !path.has(c));
		const next = new Set(path).add(id);
		const loaded = tree.childrenLoaded(id);
		const link = this.#link(src, id, meta?.title ?? `#${id}`, meta?.format);
		if (!ids.length) return t`<li role="none"><span role="treeitem" class="leaf">${link}</span></li>`;
		return t`<li role="none">
			<details @toggle=${(e: Event) => (e.target as HTMLDetailsElement).open && !loaded && void tree.expand(id)}>
				<summary role="treeitem">${link}</summary>
				<ul role="group">${loaded ? ids.map((c) => this.#node(src, tree, c, next)) : t`<li class="loading" role="none">Loading...</li>`}</ul>
			</details>
		</li>`;
	}

	#section(src: string, tree: DocTree, many: boolean) {
		const root = tree.meta(tree.rootId);
		// a source without a root doc has no tree: nothing to show, not even its name
		if (!root) return tree.loading.get() ? t`<span class="spinner" role="status" aria-label="Loading"></span>` : null;
		// with several sources, a root without sub pages is no tree either
		if (many && !tree.childIds(tree.rootId).some((c) => c !== tree.rootId)) return null;
		const heading = many ? t`<h3 class="source">${src}</h3>` : null;
		return t`${heading}
			<span class="root">${this.#link(src, tree.rootId, root.title, root.format)}</span>
			<ul class="tree" role="tree" aria-label=${many ? `Sub pages of ${src}` : 'Sub pages'}>${tree.childIds(tree.rootId).filter((c) => c !== tree.rootId).map((c) => this.#node(src, tree, c, new Set([tree.rootId])))}</ul>`;
	}

	protected override template() {
		return () => {
			const trees = this.#trees.get();
			if (!trees) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const many = trees.length > 1;
			const none = trees.every(({ tree }) => !tree.meta(tree.rootId) && !tree.loading.get());
			if (none) return t`<p>No tree: doc ${String(TREE_ROOT_ID)} could not be read.</p>`;
			return t`${trees.map(({ key, tree }) => this.#section(key, tree, many))}`;
		};
	}
}
