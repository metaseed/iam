// The doc tree in the home page side panel (replaces `ms-doc-tree`): the sub pages of a root doc as a tree of nested
// native `<details>` (styles in `ui/base.css`, keys in `ui/tree.ts`), each node a link to its doc. Children are read
// when a node is first opened. No Web Awesome.
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { getCaches } from '../caches.ts';
import { treeKeys } from '../ui/tree.ts';
import { createDocTree, type DocTree } from './doc-tree.ts';

/** The doc whose sub pages form the tree (as the old app). */
export const TREE_ROOT_ID = 1;

@tag('iam-doc-tree')
export class DocTreeView extends UIElement {
	static override styles = css`
		:host { display: block; }
		.root { display: block; margin-bottom: var(--iam-space-3); font-weight: 500; }
		.root a { color: inherit; }
		.tree .loading { padding: 0 var(--iam-space-2); color: var(--iam-on-surface-muted); }
		.tree a { color: inherit; text-decoration: none; }
		.tree a:hover { text-decoration: underline; }
	`;

	readonly #tree = state<DocTree | undefined>(undefined);
	#started = false;
	#offKeys?: () => void;

	protected override connect(): void {
		this.classList.add('iam-ui');
		this.#offKeys = treeKeys(this);
		if (this.#started) return;
		this.#started = true;
		void getCaches().then(({ store, storeCache }) => {
			const tree = createDocTree({ store, storeCache, rootId: TREE_ROOT_ID });
			this.#tree.set(tree);
			void tree.load();
		}, (e) => console.error('doc tree: caches', e));
	}

	protected override disconnect(): void {
		this.#offKeys?.();
	}

	#link(id: number, title: string, format = 'md') {
		return t`<a href=${`/doc?id=${id}&f=${encodeURIComponent(format)}`}>${title}</a>`;
	}

	#node(tree: DocTree, id: number, path: ReadonlySet<number> = new Set()): ReturnType<typeof t> {
		const meta = tree.meta(id);
		// a doc listed under one of its own ancestors (or itself) would nest forever: leave that link out of the tree
		const ids = tree.childIds(id).filter((c) => c !== id && !path.has(c));
		const next = new Set(path).add(id);
		const loaded = tree.childrenLoaded(id);
		const link = this.#link(id, meta?.title ?? `#${id}`, meta?.format);
		if (!ids.length) return t`<li role="none"><span role="treeitem" class="leaf">${link}</span></li>`;
		return t`<li role="none">
			<details @toggle=${(e: Event) => (e.target as HTMLDetailsElement).open && !loaded && void tree.expand(id)}>
				<summary role="treeitem">${link}</summary>
				<ul role="group">${loaded ? ids.map((c) => this.#node(tree, c, next)) : t`<li class="loading" role="none">Loading...</li>`}</ul>
			</details>
		</li>`;
	}

	protected override template() {
		return () => {
			const tree = this.#tree.get();
			if (!tree) return t`<span class="spinner center" role="status" aria-label="Loading"></span>`;
			const root = tree.meta(tree.rootId);
			if (!root) {
				return tree.loading.get()
					? t`<span class="spinner" role="status" aria-label="Loading"></span>`
					: t`<p>No tree: doc ${String(tree.rootId)} could not be read.</p>`;
			}
			return t`
				<span class="root">${this.#link(tree.rootId, root.title, root.format)}</span>
				<ul class="tree" role="tree" aria-label="Sub pages">${tree.childIds(tree.rootId).filter((c) => c !== tree.rootId).map((c) => this.#node(tree, c, new Set([tree.rootId])))}</ul>`;
		};
	}
}
