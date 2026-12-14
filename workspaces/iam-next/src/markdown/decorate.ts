// Running decorators on a rendered article. What a decorator does (version, toc, tags, math, ...) lives in the
// feature's own folder (`features/`); this file only knows how to run a list of them.
//
// A decorator returns a cleanup that undoes its change. Widgets are rendered with `render(..., { before })`, next to the
// doc's own nodes (which `unsafeHtml` owns), so nothing is wrapped or cleared. The html is rendered once and never
// re-split, so adding a widget does not re-render the article.
import type { ReadSession } from '../session/read-session.ts';
import type { HeadMeta } from './render.ts';

/** What a decorator gets: the head meta of the rendered text and the doc it sits in. */
export interface DecorateContext {
	meta: HeadMeta;
	/**
	 * The open doc (a `ReadSession` in the doc page, an `EditSession` in the editor): where its data comes from, its
	 * history, and in the editor the actions that rewrite the text (`session.actions`). Absent where there is no doc.
	 */
	session?: ReadSession;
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
