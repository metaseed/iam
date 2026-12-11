import { afterEach, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { cycleHeading } from './editor-commands.ts';
import { bindEditorHotkeys } from './editor-hotkeys.ts';

Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const views: EditorView[] = [];
afterEach(() => views.splice(0).forEach((v) => v.destroy()));
function make(doc: string): EditorView {
	const v = new EditorView({ state: EditorState.create({ doc, selection: EditorSelection.cursor(0) }), parent: document.body });
	views.push(v);
	return v;
}
const text = (v: EditorView) => v.state.doc.toString();

describe('cycleHeading', () => {
	it('goes plain, H1, H2, H3, plain', () => {
		const v = make('title');
		const seen = [1, 2, 3, 4].map(() => (cycleHeading(v), text(v)));
		expect(seen).toEqual(['# title', '## title', '### title', 'title']);
	});
});

describe('bindEditorHotkeys', () => {
	const press = (target: EventTarget, init: KeyboardEventInit) => {
		const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
		target.dispatchEvent(e);
		return e;
	};

	it('runs a configured command on the focused editor and stops the browser default', () => {
		const v = make('title');
		v.focus();
		const off = bindEditorHotkeys({ 'ctrl+h': ['Heading'], 'ctrl+m f': ['Focus'] }, () => v, document);
		Object.defineProperty(v, 'hasFocus', { value: true, configurable: true });
		const e = press(document, { key: 'h', ctrlKey: true });
		expect(text(v)).toBe('# title');
		expect(e.defaultPrevented).toBe(true);
		off();
		press(document, { key: 'h', ctrlKey: true });
		expect(text(v)).toBe('# title');
	});

	it('does nothing when the editor has no focus, or the event was already handled', () => {
		const v = make('title');
		Object.defineProperty(v, 'hasFocus', { value: false, configurable: true });
		const off = bindEditorHotkeys({ 'ctrl+h': ['Heading'] }, () => v, document);
		press(document, { key: 'h', ctrlKey: true });
		expect(text(v)).toBe('title');
		Object.defineProperty(v, 'hasFocus', { value: true, configurable: true });
		document.addEventListener('keydown', (e) => e.preventDefault(), { once: true, capture: true });
		press(document, { key: 'h', ctrlKey: true });
		expect(text(v)).toBe('title');
		off();
	});
});
