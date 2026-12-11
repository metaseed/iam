import { afterEach, describe, expect, it } from 'vitest';
import { markdown } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { markdownKeymap } from './editor-commands.ts';

const views: EditorView[] = [];
afterEach(() => views.splice(0).forEach((v) => v.destroy()));

// The editor's Enter binding (`markdownKeymap`) on a document with the cursor at its end.
function enter(doc: string): string {
	const view = new EditorView({
		parent: document.body,
		state: EditorState.create({ doc, selection: EditorSelection.cursor(doc.length), extensions: [markdown()] }),
	});
	views.push(view);
	markdownKeymap.find((k) => k.key === 'Enter')!.run(view);
	return view.state.doc.toString();
}

describe('Enter in markdown lists', () => {
	it('continues bullet, numbered and quote lines', () => {
		expect(enter('- a')).toBe('- a\n- ');
		expect(enter('1. a')).toBe('1. a\n2. ');
		expect(enter('> a')).toBe('> a\n> ');
	});

	it('leaves the list on an empty item, also the second one', () => {
		expect(enter('- a\n- ')).toBe('- a\n');
		expect(enter('1. a\n2. ')).toBe('1. a\n');
	});
});
