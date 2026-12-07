import { afterEach, describe, expect, it } from 'vitest';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { insertCodeBlock, insertLink, setHeading, toggleLinePrefix, toggleWrap } from './editor-commands.ts';

// jsdom has no layout: CodeMirror's measuring needs these.
Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

const views: EditorView[] = [];
afterEach(() => views.splice(0).forEach((v) => v.destroy()));

function make(doc: string, from = 0, to = from): EditorView {
	const v = new EditorView({ state: EditorState.create({ doc, selection: EditorSelection.range(from, to) }), parent: document.body });
	views.push(v);
	return v;
}
const text = (v: EditorView) => v.state.doc.toString();
const sel = (v: EditorView) => [v.state.selection.main.from, v.state.selection.main.to];

describe('toggleWrap', () => {
	it('wraps a selection and keeps it selected', () => {
		const v = make('a word b', 2, 6);
		toggleWrap(v, '**');
		expect(text(v)).toBe('a **word** b');
		expect(sel(v)).toEqual([4, 8]);
	});
	it('unwraps marks around the selection and inside it', () => {
		const around = make('a **word** b', 4, 8);
		toggleWrap(around, '**');
		expect(text(around)).toBe('a word b');
		expect(sel(around)).toEqual([2, 6]);
		const inside = make('a **word** b', 2, 10);
		toggleWrap(inside, '**');
		expect(text(inside)).toBe('a word b');
	});
	it('inserts an empty pair with the cursor between', () => {
		const v = make('ab', 1);
		toggleWrap(v, '`');
		expect(text(v)).toBe('a``b');
		expect(sel(v)).toEqual([2, 2]);
	});
});

describe('setHeading', () => {
	it('sets, changes and removes a heading on every selected line', () => {
		const v = make('one\n## two\nthree', 0, 15);
		setHeading(v, 2);
		expect(text(v)).toBe('## one\ntwo\n## three'); // the line that already had level 2 toggles off
		setHeading(v, 1);
		expect(text(v)).toBe('# one\n# two\n# three');
	});
	it('level 0 makes plain text', () => {
		const v = make('### x', 0);
		setHeading(v, 0);
		expect(text(v)).toBe('x');
	});
});

describe('toggleLinePrefix', () => {
	it('prefixes all selected lines, and removes the prefix when all have it', () => {
		const v = make('a\nb', 0, 3);
		toggleLinePrefix(v, '- ');
		expect(text(v)).toBe('- a\n- b');
		toggleLinePrefix(v, '- ');
		expect(text(v)).toBe('a\nb');
	});
	it('adds to all when only some have it', () => {
		const v = make('- a\nb', 0, 5);
		toggleLinePrefix(v, '- ');
		expect(text(v)).toBe('- - a\n- b');
	});
});

describe('insertLink and insertCodeBlock', () => {
	it('link: selection becomes the text and the url is selected', () => {
		const v = make('see docs now', 4, 8);
		insertLink(v);
		expect(text(v)).toBe('see [docs](url) now');
		expect(v.state.sliceDoc(...(sel(v) as [number, number]))).toBe('url');
	});
	it('link without a selection selects the placeholder text', () => {
		const v = make('', 0);
		insertLink(v);
		expect(text(v)).toBe('[text](url)');
		expect(v.state.sliceDoc(...(sel(v) as [number, number]))).toBe('text');
	});
	it('code block wraps the selected lines, or opens an empty one', () => {
		const v = make('a\nb', 0, 3);
		insertCodeBlock(v);
		expect(text(v)).toBe('```\na\nb\n```');
		const e = make('', 0);
		insertCodeBlock(e);
		expect(text(e)).toBe('```\n\n```');
		expect(sel(e)).toEqual([4, 4]);
	});
});
