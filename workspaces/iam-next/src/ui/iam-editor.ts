// `<iam-editor>`: a CodeMirror 6 markdown editor as a std-ui form control (replaces the CodeMirror 5 wrapper with its
// `ControlValueAccessor`).
//
//   t`<iam-editor .value=${formBind(form.content)}></iam-editor>`
//
// `value` is a signal-valued property, as on `<iam-input>`: `formBind` reads it, calls `.set()` on it and listens for
// `value-change`. Setting `value` from outside replaces the document without echoing a change back. Colours come from
// the iam tokens, so both themes work without a CodeMirror theme switch. The editor is created on connect and destroyed
// on disconnect (keep-alive pages reconnect it with the current value).
import { attribute, effect, state, tag, UIElement } from '@std-ui/core';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { Annotation, Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder as placeholderExt } from '@codemirror/view';

/** Marks transactions that come from the model, so they are not reported back as user edits. */
const external = Annotation.define<boolean>();

import { markdownKeymap } from './editor-commands.ts';

const theme = EditorView.theme({
	'&': { color: 'var(--iam-on-surface)', backgroundColor: 'var(--iam-surface-2)', fontSize: '16px', height: '100%' },
	'&.cm-focused': { outline: '2px solid var(--iam-focus)' },
	'.cm-scroller': { fontFamily: 'ui-monospace, Consolas, monospace', lineHeight: '1.5' },
	'.cm-content': { caretColor: 'var(--iam-on-surface)', padding: '8px 0' },
	'.cm-cursor': { borderLeftColor: 'var(--iam-on-surface)' },
	'.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--iam-primary) 30%, transparent)' },
});

@tag('iam-editor')
export class IamEditor extends UIElement {
	@attribute() readonly placeholder = state('');
	@attribute({ name: 'readonly', reflect: true }) readonly isReadonly = state(false);

	/** The model value. Bind with `formBind(node)` / `bind(node, { event: 'value-change' })`. */
	readonly value = state('');

	#view?: EditorView;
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
					keymap.of([...markdownKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
					markdown(),
					EditorView.lineWrapping,
					theme,
					this.#editable.of(EditorState.readOnly.of(this.isReadonly.peek())),
					this.#hint.of(placeholderExt(this.placeholder.peek())),
					EditorView.updateListener.of((u) => {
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
				annotations: external.of(true),
				effects: [this.#editable.reconfigure(EditorState.readOnly.of(readonly)), this.#hint.reconfigure(placeholderExt(hint))],
			});
		}) as () => void;
	}

	protected override disconnect(): void {
		this.#stop?.();
		this.#view?.destroy();
		this.#view = undefined;
	}
}
