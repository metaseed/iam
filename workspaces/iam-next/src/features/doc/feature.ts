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
	markdown?: (md: MarkdownIt) => void;
	env?: Partial<Record<HostKind, RenderEnv>>;
	styles?: Styles;
	widget?: Decorator;
	enhance?: Decorator;
	attach?: (ctx: AttachContext) => Cleanup | void;
	editor?: (ctx: EditorContext) => Cleanup | void;
}

const cleanups = (list: Array<Cleanup | void>): Cleanup => () => list.reverse().forEach((c) => c?.());

export const installMarkdown = (md: MarkdownIt, features: readonly Feature[]): void => features.forEach((f) => f.markdown?.(md));

export const hostEnv = (features: readonly Feature[], kind: HostKind): RenderEnv => Object.assign({}, ...features.map((f) => f.env?.[kind]));

export const featureStyles = (features: readonly Feature[]): Styles[] => features.flatMap((f) => (f.styles ? [f.styles] : []));

export const widgetsOf = (features: readonly Feature[]): Decorator[] => features.flatMap((f) => (f.widget ? [f.widget] : []));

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
