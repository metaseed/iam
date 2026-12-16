// The doc tree in the home page side panel (replaces `ms-doc-tree`): the sub pages of a root doc as a tree of nested
// native `<details>` (styles in `@std-ui/components` base.css, keys from its `treeKeys`), each node a link to its doc. Children are read
// when a node is first opened. A signed-in user can edit the tree (row menu, drag and drop); the edits are saved together. No Web Awesome.
import { snackbar, treeKeys, type MenuItem } from '@std-ui/components';
import { css, state, t, tag, UIElement } from '@std-ui/core';
import { signedIn } from '../github/auth.ts';
import { describeError } from '../lib/errors.ts';
import { docHref, newSubDocHref } from '../lib/doc-link.ts';
import { pickDoc } from '../search/pick-doc.ts';
import type { MergedSearch } from '../search/merged-search.ts';
import { nav } from '../services/nav.ts';
import { repos } from '../services/repos.ts';
import '../ui/icons.ts';
import { pageSkeleton, skeletonStyles } from '../ui/skeleton/skeleton.ts';
import type { DocTree } from './doc-tree.ts';
import { dropTarget, zoneAt, type Drag, type Zone } from './tree-dnd.ts';

/** The first level of a tree embedded in a doc page: the page's own list, and (only while it is edited) how to change it. */
export interface RootList {
	ids: () => readonly number[];
	/** How to change the list: only while the page is edited (undefined in view mode). Read where it is used, so it follows the mode. */
	edit: () => RootEdit | undefined;
}

export interface RootEdit {
	add: (id: number) => void;
	remove: (id: number) => void;
	/** Saves the page itself (the first-level change is in its draft until then). */
	save: () => Promise<number | undefined>;
}

/** The doc whose sub pages form the tree (as the old app). */
export const TREE_ROOT_ID = 1;

/** One tree per source (root doc 1 of each). */
interface Source {
	key: string;
	tree: DocTree;
	search: () => MergedSearch;
}

@tag('iam-doc-tree')
export class DocTreeView extends UIElement {
	static override styles = [skeletonStyles, css`
		:host { display: flex; flex-direction: column; min-height: 100%; } /* the footer sits at the bottom of the panel even when the tree is short */
		.root { display: block; margin-bottom: var(--ui-space-3); font-weight: 500; }
		.root a { color: inherit; }
		ui-accordion-item.group { margin-top: var(--ui-space-3); }
		ui-accordion-item.group:first-of-type { margin-top: 0; }
		ui-accordion-item.group > details > summary { font-size: var(--ui-font-size-small); font-weight: 500; color: var(--ui-on-surface-muted); }
		.tree .loading { padding: 0 var(--ui-space-2); color: var(--ui-on-surface-muted); }
		.tree a { color: inherit; text-decoration: none; }
		.tree a:hover { text-decoration: underline; }
		[data-drop=into] { background: color-mix(in srgb, var(--ui-primary) 18%, transparent); border-radius: var(--ui-radius-s); }
		[data-drop=before] { box-shadow: 0 -2px 0 var(--ui-primary); }
		[data-drop=after] { box-shadow: 0 2px 0 var(--ui-primary); }
		.row { display: flex; align-items: center; gap: var(--ui-space-1); }
		.row > a { flex: 1; }
		summary.row { list-style-position: inside; }
		.footer { position: sticky; bottom: 0; margin-top: auto; display: flex; gap: var(--ui-space-2); justify-content: flex-end; padding: var(--ui-space-3) 0 var(--ui-space-2); background: var(--ui-surface-2); border-top: 1px solid var(--ui-divider); }
		.footer .grow { flex: 1; min-width: 0; }
		.status { align-self: center; font-size: var(--ui-font-size-small); color: var(--ui-on-surface-muted); }
		.error { align-self: center; color: var(--ui-danger, crimson); font-size: var(--ui-font-size-small); }
	`];

	/** Set: the tree of this doc only (embedded in a doc page), from the source `src` (default source when empty). Unset: the side panel, every source from doc 1. */
	readonly rootId = state<number | undefined>(undefined);
	readonly src = state<string | undefined>(undefined);

	/**
	 * Embedded in a doc page: who owns the first level. The page's own list (view: its text, editor: its draft) is the only
	 * truth for it, never the stored meta. Without `edit` (view mode) the tree is read-only.
	 */
	readonly root = state<RootList | undefined>(undefined);

	/** Unsaved edits of this tree. */
	get hasUnsaved(): boolean {
		return !!this.#trees.peek()?.some(({ tree }) => tree.dirty.peek());
	}

	/** The trees, the default source first. */
	readonly #trees = state<readonly Source[] | undefined>(undefined);
	readonly #saving = state(false);
	readonly #saveError = state('');
	/** The doc being dragged. */
	#drag?: Drag;
	/** The row that shows a drop indicator. */
	#marked?: HTMLElement;
	#default = '';
	#started = false;

	/** Embedded in a doc page (it names the doc whose sub pages it shows), as opposed to the side panel. Tracked. */
	get #embedded(): boolean {
		return this.rootId.get() !== undefined;
	}

	/** The side panel: a signed-in user may edit. Embedded in a doc page: only while the page is being edited (it offers `edit`). */
	get #mayEdit(): boolean {
		return signedIn.get() && (!this.#embedded || !!this.root.get()?.edit());
	}

	/** Editing is for a signed-in user, and locked while a save runs (an edit then could be lost). */
	get #canEdit(): boolean {
		return this.#mayEdit && !this.#saving.get();
	}

	protected override connect(): void {
		this.classList.add('ui-root');
		this.onDisconnect(treeKeys(this));
		this.#listenDrag();
		if (this.#started) return;
		this.#started = true;
		this.#loadTrees().catch((e) => console.error('doc tree: caches', e));
	}

	/**
	 * Creates the trees and starts loading them: the side panel has one per source (from doc 1), a tree in a doc page has
	 * one (of that doc, in its source). The properties are read after the awaits, so `.rootId=` and `.root=` bindings are set by then.
	 */
	async #loadTrees(): Promise<void> {
		const everything = await repos.all();
		this.#default = everything[0]?.key ?? '';
		const rootId = this.rootId.peek();
		const repoList = rootId === undefined ? everything : [await repos.get(this.src.peek())];
		const trees = repoList.map((repo) => ({ key: repo.key, tree: repo.docTree(rootId ?? TREE_ROOT_ID), search: () => repo.docSearch() }));
		const root = this.root.peek();
		if (root) for (const { tree } of trees) this.#handFirstLevelTo(tree, root);
		this.#trees.set(trees);
		for (const { tree } of trees) void tree.load();
	}

	/** The first level is the page's list; an edit of it (saved from the tree) becomes add / remove on the page's draft, and the page is saved. */
	#handFirstLevelTo(tree: DocTree, root: RootList): void {
		tree.controlRoot({
			get: () => root.ids(),
			set: async (ids) => {
				const edit = root.edit();
				if (!edit) return;
				const now = root.ids();
				for (const id of now.filter((n) => !ids.includes(n))) edit.remove(id);
				for (const id of ids.filter((n) => !now.includes(n))) edit.add(id);
				// saved with it: otherwise the repo would hold a moved doc in two places until the page is saved
				if ((await edit.save()) === undefined) throw new Error('The page could not be saved.');
			},
		});
	}

	/** The `src` of a link: the default source has none. */
	#srcArg(src: string): string | undefined {
		return src === this.#default ? undefined : src;
	}

	#link(src: string, id: number, title: string, format = 'md') {
		return t`<a href=${docHref('doc', id, format, this.#srcArg(src))}>${title}</a>`;
	}

	// ---- row actions

	#add({ tree, search }: Source, parent: number): void {
		pickDoc(search(), 'Add sub page', (id) => {
			if (!tree.canAdd(parent, id)) return void snackbar('That doc is already there, or above this one.', { variant: 'neutral' });
			void tree.add(parent, id);
		});
	}

	/** Picks the doc that `child` moves under. */
	#move({ tree, search }: Source, from: number, child: number): void {
		pickDoc(search(), 'Move under', (to) => void tree.move(from, to, child).then((ok) => { if (!ok) snackbar('It cannot go there: that doc is itself, below it, or already lists it.', { variant: 'neutral' }); }));
	}

	/** The row menu (the "..." button), for a signed-in user: new doc here, add a sub page, move, remove. `parent` is undefined on the root. */
	#menu(source: Source, parent: number | undefined, id: number) {
		if (!this.#mayEdit) return null;
		const items: MenuItem[] = [
			{ id: 'new', label: 'New sub doc', icon: 'doc-add', go: () => nav.go(newSubDocHref(id, this.#srcArg(source.key))) },
			{ id: 'add', label: 'Add sub page', icon: 'plus', go: () => this.#add(source, id) },
		];
		if (parent !== undefined) {
			items.push(
				{ id: 'move', label: 'Move to...', icon: 'forward', go: () => this.#move(source, parent, id) },
				{ type: 'divider' },
				{ id: 'remove', label: 'Remove from this list', icon: 'close', danger: true, go: () => source.tree.remove(parent, id) },
			);
		}
		// a click on the button must not toggle the <summary> it sits in
		return t`<ui-dropdown class="more" align="end" label="Actions" .items=${items} @click=${(e: Event) => e.preventDefault()}><ui-icon-button slot="trigger" icon="more-vert" label="Actions"><button type="button" ?disabled=${this.#saving.get()}></button></ui-icon-button></ui-dropdown>`;
	}

	async #save(trees: readonly Source[]): Promise<void> {
		this.#saving.set(true);
		this.#saveError.set('');
		try {
			const failed = (await Promise.all(trees.map(({ tree }) => tree.save()))).flat();
			if (failed.length) this.#saveError.set(`Could not save ${failed.length} doc(s): ${describeError(failed[0]!.error)}`);
			else snackbar('Sub pages saved.');
		} finally {
			this.#saving.set(false);
		}
	}

	// ---- drag and drop: one set of listeners on the element; the rules are in `tree-dnd.ts`

	/** The row an event is on: its element, its tree and the ids the row carries (`data-*`). */
	#rowOf(e: Event) {
		const el = (e.target as Element).closest<HTMLElement>('[data-id]');
		if (!el) return undefined;
		const { src = '', id = '', parent } = el.dataset;
		const source = this.#trees.peek()?.find((s) => s.key === src);
		return source && { el, source, row: { src, id: Number(id), parent: parent === undefined ? undefined : Number(parent) } };
	}

	#mark(el?: HTMLElement, zone?: Zone): void {
		if (this.#marked && this.#marked !== el) delete this.#marked.dataset['drop'];
		this.#marked = el;
		if (el && zone) el.dataset['drop'] = zone;
	}

	#listenDrag(): void {
		const on = <E extends Event>(type: string, handler: (e: E) => void) => {
			this.addEventListener(type, handler as EventListener);
			this.onDisconnect(() => this.removeEventListener(type, handler as EventListener));
		};
		/** Where on the row the pointer is, and where a drop there would go. */
		const aim = (e: DragEvent) => {
			const hit = this.#rowOf(e);
			if (!hit) return undefined;
			const box = hit.el.getBoundingClientRect();
			const zone = zoneAt(box.height ? (e.clientY - box.top) / box.height : 0.5, hit.row.parent === undefined);
			return { ...hit, zone, to: this.#canEdit ? dropTarget(hit.source.tree, this.#drag, hit.row, zone) : undefined };
		};
		on<DragEvent>('dragstart', (e) => {
			const hit = this.#rowOf(e);
			if (!hit || !this.#canEdit || hit.row.parent === undefined) return;
			this.#drag = { src: hit.row.src, parent: hit.row.parent, child: hit.row.id };
			e.dataTransfer?.setData('text/plain', String(hit.row.id));
			if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
		});
		on<DragEvent>('dragover', (e) => {
			const a = aim(e);
			if (a?.to) { e.preventDefault(); this.#mark(a.el, a.zone); } else this.#mark();
		});
		on<DragEvent>('dragleave', (e) => { if (!this.contains(e.relatedTarget as Node | null)) this.#mark(); });
		on<DragEvent>('drop', (e) => {
			const a = aim(e);
			const drag = this.#drag;
			this.#mark();
			this.#drag = undefined;
			if (!a?.to || !drag) return;
			e.preventDefault();
			void a.source.tree.place(drag.parent, a.to.to, drag.child, a.to.index);
		});
		on<DragEvent>('dragend', () => { this.#mark(); this.#drag = undefined; });
	}

	// ---- rendering

	/** The attributes that make a row a drag source and a drop target (read back by `#rowOf`). */
	#rowAttrs(src: string, parent: number | undefined, id: number) {
		return { src, id: String(id), parent: parent === undefined ? null : String(parent), draggable: this.#canEdit && parent !== undefined ? 'true' : null };
	}

	#node(source: Source, id: number, parent: number, path: ReadonlySet<number> = new Set()): ReturnType<typeof t> {
		const { key: src, tree } = source;
		const meta = tree.meta(id);
		// a doc listed under one of its own ancestors (or itself) would nest forever: leave that link out of the tree
		const ids = tree.childIds(id).filter((c) => c !== id && !path.has(c));
		const next = new Set(path).add(id);
		const loaded = tree.childrenLoaded(id);
		const link = this.#link(src, id, meta?.title ?? `#${id}`, meta?.format);
		const a = this.#rowAttrs(src, parent, id);
		if (!ids.length) return t`<li role="none"><span role="treeitem" class="leaf row" data-src=${a.src} data-id=${a.id} data-parent=${a.parent} draggable=${a.draggable}>${link}${this.#menu(source, parent, id)}</span></li>`;
		return t`<li role="none">
			<details @toggle=${(e: Event) => (e.target as HTMLDetailsElement).open && !loaded && void tree.expand(id)}>
				<summary role="treeitem" class="row" data-src=${a.src} data-id=${a.id} data-parent=${a.parent} draggable=${a.draggable}>${link}${this.#menu(source, parent, id)}</summary>
				<ul role="group">${loaded ? ids.map((c) => this.#node(source, c, id, next)) : t`<li class="loading" role="none">Loading...</li>`}</ul>
			</details>
		</li>`;
	}

	#section(source: Source, many: boolean) {
		const { key: src, tree } = source;
		const root = tree.meta(tree.rootId);
		// a source without a root doc has no tree: nothing to show, not even its name
		if (!root) return tree.loading.get() ? pageSkeleton() : null;
		// with several sources, a root without sub pages is no tree either
		if (many && !signedIn.get() && !tree.childIds(tree.rootId).some((c) => c !== tree.rootId)) return null;
		const a = this.#rowAttrs(src, undefined, tree.rootId);
		// embedded in a doc page, the page is the root: its title is the page itself, and the section heading folds the tree
		const rootRow = this.#embedded
			? null
			: t`<span class="root row" data-src=${a.src} data-id=${a.id}>${this.#link(src, tree.rootId, root.title, root.format)}${this.#menu(source, undefined, tree.rootId)}</span>`;
		const body = t`${rootRow}
			<ul class="tree" role="tree" aria-label=${many ? `Sub pages of ${src}` : 'Sub pages'}>${tree.childIds(tree.rootId).filter((c) => c !== tree.rootId).map((c) => this.#node(source, c, tree.rootId, new Set([tree.rootId])))}</ul>`;
		// with several sources each one folds: its name is the summary
		return many ? t`<ui-accordion-item class="group" label=${src} open>${body}</ui-accordion-item>` : body;
	}

	/** Discard / Save with the status ("2 docs changed", or the error of the last save), for a signed-in user with edits. */
	#footer(trees: readonly Source[]) {
		if (!this.#mayEdit || !trees.some(({ tree }) => tree.dirty.get())) return null;
		const changed = trees.reduce((n, { tree }) => n + tree.changed.get(), 0);
		const saving = this.#saving.get();
		const status = this.#saveError.get()
			? t`<span class="error grow" role="alert">${this.#saveError.get()}</span>`
			: t`<span class="status grow" aria-live="polite">${changed === 1 ? '1 doc changed' : `${changed} docs changed`}</span>`;
		return t`<div class="footer">${status}<button type="button" class="text" ?disabled=${saving} @click=${() => trees.forEach(({ tree }) => tree.discard())}>Discard</button><button type="button" class="primary" ?disabled=${saving} @click=${() => void this.#save(trees)}>${saving ? 'Saving...' : 'Save'}</button></div>`;
	}

	protected override template() {
		return () => {
			const trees = this.#trees.get();
			if (!trees) return pageSkeleton();
			const many = trees.length > 1;
			const none = trees.every(({ tree }) => !tree.meta(tree.rootId) && !tree.loading.get());
			if (none) return t`<p>No tree: doc ${String(TREE_ROOT_ID)} could not be read.</p>`;
			return t`${trees.map((source) => this.#section(source, many))}${this.#footer(trees)}`;
		};
	}
}
