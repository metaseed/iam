// `<iam-editor>`: a CodeMirror 6 markdown editor as a std-ui form control (replaces the CodeMirror 5 wrapper with its
// `ControlValueAccessor`).
//
//   t`<iam-editor .value=${formBind(form.content)}></iam-editor>`
//
// `value` is a signal-valued property, as on `<ui-input>`: `formBind` reads it, calls `.set()` on it and listens for
// `value-change`. Setting `value` from outside replaces the document without echoing a change back. Colours come from
// the iam tokens, so both themes work without a CodeMirror theme switch. The editor is created on connect and destroyed
// on disconnect (keep-alive pages reconnect it with the current value).
import { attribute, effect, state, tag, UIElement } from '@std-ui/core';
import { defaultKeymap, history, historyKeymap, indentWithTab, redoDepth, undoDepth } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state';
import { EditorView, keymap, lineNumbers, placeholder as placeholderExt } from '@codemirror/view';

import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { imageFiles } from '../../lib/upload.ts';
import { markdownKeymap } from './editor-commands.ts';

/** Marks transactions that come from the model, so they are not reported back as user edits. */
const external = Annotation.define<boolean>();

/** Markdown colours from the design tokens (`@std-ui/components` `--ui-*`, `ui/app-tokens.css` `--iam-*`), so both themes work and the pairs are contrast checked. */
export const markdownHighlight = HighlightStyle.define([
	{ tag: [tags.heading1, tags.heading2, tags.heading3, tags.heading4, tags.heading5, tags.heading6], color: 'var(--ui-primary)', fontWeight: 'bold' },
	{ tag: tags.strong, fontWeight: 'bold' },
	{ tag: tags.emphasis, fontStyle: 'italic' },
	{ tag: tags.strikethrough, textDecoration: 'line-through', color: 'var(--ui-on-surface-muted)' },
	{ tag: [tags.link, tags.url], color: 'var(--ui-accent)' },
	{ tag: tags.url, textDecoration: 'underline' },
	{ tag: tags.monospace, color: 'var(--iam-syntax-code)' },
	{ tag: tags.quote, color: 'var(--iam-syntax-quote)', fontStyle: 'italic' },
	{ tag: [tags.processingInstruction, tags.contentSeparator, tags.meta], color: 'var(--ui-on-surface-muted)' },
	{ tag: [tags.comment, tags.angleBracket, tags.tagName, tags.attributeName], color: 'var(--iam-syntax-code)' },
]);

const theme = EditorView.theme({
	'&': { color: 'var(--ui-on-surface)', backgroundColor: 'var(--ui-surface-2)', fontSize: '16px', height: '100%' },
	// the ring is an overlay inside the box: `.cm-scroller` is positioned, so it (and its scrollbar) would paint over a plain outline
	'&.cm-focused': { outline: 'none' },
	'&.cm-focused::after': { content: '""', position: 'absolute', inset: '0', zIndex: '1', pointerEvents: 'none', border: '1px solid color-mix(in srgb, var(--ui-focus) 20%, transparent)' },
	'.cm-scroller': { fontFamily: 'var(--ui-font-code)', lineHeight: '1.5' },
	'.cm-content': { caretColor: 'var(--ui-on-surface)', padding: '8px 0' },
	'.cm-gutters': { backgroundColor: 'var(--ui-surface-2)', color: 'var(--ui-on-surface-muted)', border: 'none' },
	'.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 12px' },
	'.cm-cursor': { borderLeftColor: 'var(--ui-on-surface)' },
	'.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--ui-primary) 30%, transparent)' },
});

@tag('iam-editor')
export class IamEditor extends UIElement {
	@attribute() readonly placeholder = state('');
	@attribute({ name: 'readonly', reflect: true }) readonly isReadonly = state(false);

	/** The model value. Bind with `formBind(node)` / `bind(node, { event: 'value-change' })`. */
	readonly value = state('');

	#view?: EditorView;
	#history = { undo: false, redo: false };
	#stop?: () => void;
	readonly #editable = new Compartment();
	readonly #hint = new Compartment();

	/** The CodeMirror view while connected (for toolbars and commands). */
	get view(): EditorView | undefined {
		return this.#view;
	}

	override focus(options?: FocusOptions): void {
		if (this.#view) this.#view.focus();
		else super.focus(options);
	}

	protected override connect(): void {
		const view = new EditorView({
			parent: this,
			state: EditorState.create({
				doc: this.value.peek(),
				extensions: [
					history(),
					lineNumbers(),
					keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
					markdown({ addKeymap: false }), // Enter and Backspace for lists are in `markdownKeymap`
					syntaxHighlighting(markdownHighlight),
					EditorView.lineWrapping,
					// Pasted or dropped image files are not inserted as text: the page gets them as `iam-image-files`.
					EditorView.domEventHandlers({
						paste: (e) => this.#offerImages(e, e.clipboardData?.files),
						drop: (e) => this.#offerImages(e, e.dataTransfer?.files),
					}),
					theme,
					this.#editable.of(EditorState.readOnly.of(this.isReadonly.peek())),
					this.#hint.of(placeholderExt(this.placeholder.peek())),
					EditorView.updateListener.of((u) => {
						this.#reportHistory(u.state);
						if (!u.docChanged || u.transactions.every((tr) => tr.annotation(external))) return;
						this.value.set(u.state.doc.toString());
						this.dispatchEvent(new Event('value-change', { bubbles: true }));
					}),
				],
			}),
		});
		this.#view = view;

		// model -> editor (a different text from the model replaces the document), flags -> editor
		this.#stop = effect(() => {
			const text = this.value.get();
			const readonly = this.isReadonly.get();
			const hint = this.placeholder.get();
			const current = view.state.doc.toString();
			view.dispatch({
				changes: current === text ? undefined : { from: 0, to: current.length, insert: text },
				annotations: [external.of(true), Transaction.addToHistory.of(false)], // model loads are not undoable
				effects: [this.#editable.reconfigure(EditorState.readOnly.of(readonly)), this.#hint.reconfigure(placeholderExt(hint))],
			});
		}) as () => void;
	}

	/** Fires history-change (detail: { undo, redo }) when undo or redo becomes possible or impossible. */
	#reportHistory(s: EditorState): void {
		const undo = undoDepth(s) > 0;
		const redo = redoDepth(s) > 0;
		if (undo === this.#history.undo && redo === this.#history.redo) return;
		this.#history = { undo, redo };
		this.dispatchEvent(new CustomEvent('history-change', { detail: this.#history }));
	}

	/** Hands image files to the listeners (`detail` is the `File[]`) and stops the default insert. */
	#offerImages(event: Event, files: FileList | null | undefined): boolean {
		const images = imageFiles(files);
		if (!images.length) return false;
		event.preventDefault();
		this.dispatchEvent(new CustomEvent<File[]>('iam-image-files', { detail: images, bubbles: true }));
		return true;
	}

	protected override disconnect(): void {
		this.#stop?.();
		this.#view?.destroy();
		this.#view = undefined;
		this.#history = { undo: false, redo: false };
	}
}
