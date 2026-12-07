// The doc tree in the home page drawer (replaces `ms-doc-tree`): the sub pages of a root doc as a `wa-tree`, each node
// a link to its doc. Children are read when a node is first expanded (`wa-tree-item` lazy mode).
import '../ui/components.ts';
import '@awesome.me/webawesome/dist/components/tree/tree.js';
import '@awesome.me/webawesome/dist/components/tree-item/tree-item.js';
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { getCaches } from '../caches.ts';
import { createDocTree, type DocTree } from './doc-tree.ts';

/** The doc whose sub pages form the tree (as the old app). */
export const TREE_ROOT_ID = 1;

@tag('iam-doc-tree')
export class DocTreeView extends UIElement {
	static override styles = css`
		:host { display: block; }
		a { color: inherit; text-decoration: none; }
		a:hover { text-decoration: underline; }
		.root { display: block; margin-bottom: var(--wa-space-s); font-weight: var(--wa-font-weight-bold); }
	`;

	readonly #tree = state<DocTree | undefined>(undefined);
	#started = false;

	protected override connect(): void {
		if (this.#started) return;
		this.#started = true;
		void getCaches().then(({ store, storeCache }) => {
			const tree = createDocTree({ store, storeCache, rootId: TREE_ROOT_ID });
			this.#tree.set(tree);
			void tree.load();
		}, (e) => console.error('doc tree: caches', e));
	}

	#link(id: number, title: string, format = 'md') {
		return t`<a href=${`/doc?id=${id}&f=${encodeURIComponent(format)}`}>${title}</a>`;
	}

	#node(tree: DocTree, id: number): ReturnType<typeof t> {
		const meta = tree.meta(id);
		const ids = tree.childIds(id);
		const loaded = tree.childrenLoaded(id);
		return t`<wa-tree-item .lazy=${ids.length > 0 && !loaded} @wa-lazy-load=${(e: Event) => e.target === e.currentTarget && void tree.expand(id)}>
			${this.#link(id, meta?.title ?? `#${id}`, meta?.format)}
			${loaded ? ids.map((c) => this.#node(tree, c)) : null}
		</wa-tree-item>`;
	}

	protected override template() {
		return () => {
			const tree = this.#tree.get();
			if (!tree) return t`<wa-spinner></wa-spinner>`;
			const root = tree.meta(tree.rootId);
			if (!root) {
				return tree.loading.get()
					? t`<wa-spinner></wa-spinner>`
					: t`<p>No tree: doc ${String(tree.rootId)} could not be read.</p>`;
			}
			return t`
				<span class="root">${this.#link(tree.rootId, root.title, root.format)}</span>
				<wa-tree selection="leaf">${tree.childIds(tree.rootId).map((c) => this.#node(tree, c))}</wa-tree>`;
		};
	}
}
