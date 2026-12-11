// The extension point of the doc viewer and of the editor's preview.
//
// A feature (edit pencils, code blocks, math, toc, ...) is one folder under `features/doc/` that exports a `Feature`: all of
// its markdown syntax, styles, widgets and event wiring in one place. The registry (`features/doc/index.ts`) lists the
// features; the pages and the renderer only loop over that list and never name a feature, so adding one is: make the
// folder, add one line to the registry. Removing one is the reverse.
//
// Where each part runs (`view` = the doc page, `preview` = the right pane of the editor page):
//   markdown   when the renderer is built (both hosts)
//   env        flags put into the markdown env for one host, e.g. `{ editIt: 'relative' }`; the plugin reads `state.env`
//   styles     in the `static styles` of both pages
//   widget     inserted after the title (version, toc, ...): view once per doc, preview whenever the head meta or headings change
//   enhance    idempotent change to the html (math, diagrams): view once per doc, preview after each update that added blocks
//   attach     delegated listeners, once per host (code buttons, pencils in the doc page)
//   editor     the editor page only: needs the CodeMirror view (pencils in the preview, opening at `?line=`)
import type { EditorView } from '@codemirror/view';
import type { MarkdownIt } from 'markdown-it';
import type { css } from '@std-ui/core';
import type { BlockView } from '../../markdown/block-view.ts';
import { decorate, type DecorateContext, type Decorator } from '../../markdown/decorate.ts';

export type HostKind = 'view' | 'preview';
export type Styles = ReturnType<typeof css>;
export type Cleanup = () => void;

/** Keys the renderer itself puts into the markdown env (a feature may read them in its plugin). */
export interface RenderEnv {
	/** Where the body starts in the source, when a head meta block was cut out: line `at` and later are `count` lines further down. */
	skip?: { at: number; count: number };
	[key: string]: unknown;
	[key: symbol]: unknown;
}

export interface AttachContext {
	/** The element that holds the rendered html. */
	host: HTMLElement;
	kind: HostKind;
	doc: DecorateContext;
	/** Goes to an app url (the router when there is one). */
	navigate: (url: string) => void;
}

export interface EditorContext {
	/** The preview element. */
	host: HTMLElement;
	view: EditorView;
	/** The blocks of the preview, and the source line (0-based) each starts at. */
	blocks: BlockView;
	lines: () => readonly number[];
	/** Handsets show one pane at a time: brings the editor pane to the front. */
	showEditor: () => void;
	/** A query parameter of the page url (`line`, ...). */
	query: (name: string) => string | undefined;
}

export interface Feature {
	name: string;
	/**
	 * Adds markdown-it plugins or rules (a new syntax, a wrapped fence rule). Runs once when the renderer is built, in
	 * registry order, for both hosts. Read `state.env` inside a rule to behave differently per host (see `env`).
	 */
	markdown?: (md: MarkdownIt) => void;
	/** Flags put into the markdown env for one host, e.g. `{ view: { editIt: 'absolute' }, preview: { editIt: 'relative' } }`. */
	env?: Partial<Record<HostKind, RenderEnv>>;
	/** CSS of the feature's html, written with `css` and added to the `static styles` of both pages. */
	styles?: Styles;
	/**
	 * Inserts an element after the doc title (version, toc, ...). Runs in the doc page once per doc, and in the preview
	 * whenever the head meta or headings change, so it must be able to replace its own earlier output.
	 */
	widget?: Decorator;
	/** Tag names of the elements `widget` inserts, so a host can ignore their content (their headings are not doc headings). */
	widgetTags?: readonly string[];
	/**
	 * Changes the rendered html in place (math, diagrams). Runs in the doc page once per doc and in the preview after each
	 * update that added blocks, so skip what is already done.
	 */
	enhance?: Decorator;
	/**
	 * Adds delegated listeners on the host, once per host and per kind (`ctx.kind`: `'view'` or `'preview'`). Return a
	 * cleanup that removes them, or nothing; return nothing at all for the host kind you do not handle.
	 */
	attach?: (ctx: AttachContext) => Cleanup | void;
	/**
	 * Editor page only: for what needs the CodeMirror view next to the preview (pencils that move the cursor, opening at
	 * `?line=`, scroll sync). Runs once when the preview is ready; return a cleanup that undoes it.
	 */
	editor?: (ctx: EditorContext) => Cleanup | void;
}

const cleanups = (list: Array<Cleanup | void>): Cleanup => () => list.reverse().forEach((c) => c?.());

export const installMarkdown = (md: MarkdownIt, features: readonly Feature[]): void => features.forEach((f) => f.markdown?.(md));

export const hostEnv = (features: readonly Feature[], kind: HostKind): RenderEnv => Object.assign({}, ...features.map((f) => f.env?.[kind]));

export const featureStyles = (features: readonly Feature[]): Styles[] => features.flatMap((f) => (f.styles ? [f.styles] : []));

export const widgetsOf = (features: readonly Feature[]): Decorator[] => features.flatMap((f) => (f.widget ? [f.widget] : []));

/** CSS selector matching everything a feature widget inserted (empty string when no feature declares tags). */
export const widgetSelector = (features: readonly Feature[]): string => features.flatMap((f) => f.widgetTags ?? []).join(',');

export const enhancersOf = (features: readonly Feature[]): Decorator[] => features.flatMap((f) => (f.enhance ? [f.enhance] : []));

/** Runs the `enhance` parts on the host (they skip what is done already, so this may run after every update). */
export function enhance(features: readonly Feature[], host: HTMLElement, doc: DecorateContext): void {
	for (const d of enhancersOf(features)) d(host, doc, null);
}

/** Runs the `attach` parts for a host; the returned function removes everything. */
export function attach(features: readonly Feature[], ctx: AttachContext): Cleanup {
	return cleanups(features.map((f) => f.attach?.(ctx)));
}

/** Runs the `editor` parts; the returned function removes everything. */
export function attachEditor(features: readonly Feature[], ctx: EditorContext): Cleanup {
	return cleanups(features.map((f) => f.editor?.(ctx)));
}

/** The doc page: widgets and enhancements into the rendered article, then the listeners. One cleanup for all. */
export function mountView(features: readonly Feature[], article: HTMLElement, doc: DecorateContext, navigate: (url: string) => void): Cleanup {
	const undecorate = decorate(article, doc, [...widgetsOf(features), ...enhancersOf(features)]);
	const detach = attach(features, { host: article, kind: 'view', doc, navigate });
	return () => {
		detach();
		undecorate();
	};
}
