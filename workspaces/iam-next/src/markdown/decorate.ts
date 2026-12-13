// Running decorators on a rendered article. What a decorator does (version, toc, tags, math, ...) lives in the
// feature's own folder (`features/`); this file only knows how to run a list of them.
//
// A decorator returns a cleanup that undoes its change. Widgets are rendered with `render(..., { before })`, next to the
// doc's own nodes (which `unsafeHtml` owns), so nothing is wrapped or cleared. The html is rendered once and never
// re-split, so adding a widget does not re-render the article.
import type { ReadableSignal } from '@std-ui/core';
import type { DocMeta } from '../cache/model.ts';
import type { MergedSearch } from '../search/merged-search.ts';
import type { Commit } from '../github/model.ts';
import type { Tag } from '../store/doc-store.ts';
import type { HeadMeta } from './render.ts';
import type { TagManagerActions } from '../tags/types.ts';

export interface DecorateContext {
	meta: HeadMeta;
	/** Finds the label of a tag (color, description). */
	tag?: (name: string) => Tag | undefined;
	/** Id of the doc and a lookup of any doc's meta (dates, titles), for the version and sub page widgets. */
	id?: number;
	docMeta?: (id: number) => DocMeta | undefined;
	/** The meta of a doc as a signal, for widgets that show it. */
	metaSignal?: (id: number) => ReadableSignal<DocMeta | undefined>;
	format?: string;
	/** Source (`user/repo`) of the doc; absent for the default source. */
	src?: string;
	/** Loads the metas of docs the store may not have yet (sub pages); errors are the caller's to log. */
	loadMetas?: (ids: readonly number[]) => void;
	/** Editor only: adds a doc to the sub pages (rewrites the head meta of the text). Absent in the doc view. */
	addSubPage?: (id: number) => void;
	/** Editor only: removes a doc from the sub pages list (the doc itself stays). */
	removeSubPage?: (id: number) => void;
	/** Editor only: what the tag manager may do (list, add, edit, delete tags, the docs that have them). Absent in the doc view. */
	tags?: TagManagerActions;
	/** Editor only: removes a tag from the list. */
	removeTag?: (name: string) => void;
	/** Editor only: the search the add-subpage popup shows. */
	docSearch?: () => MergedSearch;
	/** Loads the commits of this doc for the version widget's history list. */
	history?: () => Promise<Commit[]>;
	/** Shows the doc as of a commit (its sha) in the doc page; absent where that makes no sense (the editor preview). */
	openVersion?: (sha: string) => void;
}

/** `before` is where widgets go: all decorators render before the same node, so they end up in decorator order. */
export type Decorator = (article: HTMLElement, doc: DecorateContext, before: Node | null) => (() => void) | void;

/** Runs the decorators on a rendered article; the returned function undoes all of them. */
export function decorate(article: HTMLElement, doc: DecorateContext, decorators: readonly Decorator[]): () => void {
	// right after the title; without a title at the very top
	const title = article.querySelector('h1');
	const before = title ? title.nextSibling : article.firstChild;
	const cleanups = decorators.map((d) => d(article, doc, before)).filter((c): c is () => void => typeof c === 'function');
	return () => cleanups.reverse().forEach((c) => c());
}
