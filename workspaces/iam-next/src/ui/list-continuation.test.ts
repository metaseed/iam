import { describe, expect, it } from 'vitest';
import { insertNewlineContinueMarkup } from '@codemirror/lang-markdown';
import { markdown } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

// `<iam-editor>` uses `markdown()` whose default keymap binds Enter to this command; check what it does.
function run(doc: string): string {
	const view = new EditorView({
		parent: document.body,
		state: EditorState.create({ doc, selection: EditorSelection.cursor(doc.length), extensions: [markdown()] }),
	});
	insertNewlineContinueMarkup(view);
	const out = view.state.doc.toString();
	view.destroy();
	return out;
}

describe('Enter in markdown lists', () => {
	it('continues bullet, numbered and quote lines', () => {
		expect(run('- a')).toBe('- a\n- ');
		expect(run('1. a')).toBe('1. a\n2. ');
		expect(run('> a')).toBe('> a\n> ');
	});
});
