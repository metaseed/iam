// Markdown editing commands for `<iam-editor>` (the toolbar and the keymap). Each takes the view and returns `true`
// when it ran (the CodeMirror command shape), so they also work in a `keymap`.
import { deleteMarkupBackward, insertNewlineContinueMarkupCommand } from '@codemirror/lang-markdown';
import { EditorSelection, type ChangeSpec } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/**
 * Wraps the selection in `mark` (`**`), or removes it when the text is already wrapped (inside the selection or just
 * around it). With no selection it inserts an empty pair and puts the cursor between.
 */
export function toggleWrap(view: EditorView, mark: string): boolean {
	const { state } = view;
	const n = mark.length;
	view.dispatch(
		state.changeByRange((range) => {
			const text = state.sliceDoc(range.from, range.to);
			const before = state.sliceDoc(Math.max(0, range.from - n), range.from);
			const after = state.sliceDoc(range.to, range.to + n);
			if (before === mark && after === mark) {
				// wrapped just around the selection: remove the outer marks
				return {
					changes: [{ from: range.from - n, to: range.from }, { from: range.to, to: range.to + n }],
					range: EditorSelection.range(range.from - n, range.to - n),
				};
			}
			if (text.length >= 2 * n && text.startsWith(mark) && text.endsWith(mark)) {
				// wrapped inside the selection
				return {
					changes: { from: range.from, to: range.to, insert: text.slice(n, -n) },
					range: EditorSelection.range(range.from, range.to - 2 * n),
				};
			}
			return {
				changes: { from: range.from, to: range.to, insert: mark + text + mark },
				range: range.empty ? EditorSelection.cursor(range.from + n) : EditorSelection.range(range.from + n, range.to + n),
			};
		}),
		{ userEvent: 'input', scrollIntoView: true },
	);
	view.focus();
	return true;
}

/** Sets the heading level of the selected lines (0 = plain). The same level again removes the heading. */
export function setHeading(view: EditorView, level: number): boolean {
	const { state } = view;
	const changes: ChangeSpec[] = [];
	const seen = new Set<number>();
	for (const range of state.selection.ranges) {
		for (let pos = range.from; pos <= range.to; ) {
			const line = state.doc.lineAt(pos);
			pos = line.to + 1;
			if (seen.has(line.number)) continue;
			seen.add(line.number);
			const m = /^(#{1,6})\s+/.exec(line.text);
			const current = m ? m[1]!.length : 0;
			const next = current === level ? 0 : level;
			const insert = next ? `${'#'.repeat(next)} ` : '';
			changes.push({ from: line.from, to: line.from + (m ? m[0].length : 0), insert });
		}
	}
	view.dispatch({ changes, userEvent: 'input' });
	view.focus();
	return true;
}

/** Prefixes the selected lines with `prefix` (`- `, `1. `, `> `), or removes it when every line already has it. */
export function toggleLinePrefix(view: EditorView, prefix: string): boolean {
	const { state } = view;
	const lines: Array<{ from: number; text: string }> = [];
	const seen = new Set<number>();
	for (const range of state.selection.ranges) {
		for (let pos = range.from; pos <= range.to; ) {
			const line = state.doc.lineAt(pos);
			pos = line.to + 1;
			if (!seen.has(line.number)) lines.push({ from: line.from, text: line.text }), seen.add(line.number);
		}
	}
	const all = lines.every((l) => l.text.startsWith(prefix));
	view.dispatch({
		changes: lines.map((l) => (all ? { from: l.from, to: l.from + prefix.length } : { from: l.from, insert: prefix })),
		userEvent: 'input',
	});
	view.focus();
	return true;
}

/** `[text](url)`: the selection becomes the text and `url` is selected for typing; with no selection `text` is selected. */
export function insertLink(view: EditorView): boolean {
	const { state } = view;
	view.dispatch(
		state.changeByRange((range) => {
			const text = state.sliceDoc(range.from, range.to);
			if (text) {
				const insert = `[${text}](url)`;
				const urlFrom = range.from + text.length + 3;
				return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.range(urlFrom, urlFrom + 3) };
			}
			return { changes: { from: range.from, insert: '[text](url)' }, range: EditorSelection.range(range.from + 1, range.from + 5) };
		}),
		{ userEvent: 'input', scrollIntoView: true },
	);
	view.focus();
	return true;
}

/** A fenced code block around the selected lines (empty selection: an empty block with the cursor inside). */
export function insertCodeBlock(view: EditorView): boolean {
	const { state } = view;
	const range = state.selection.main;
	const first = state.doc.lineAt(range.from);
	const last = state.doc.lineAt(range.to);
	const body = state.sliceDoc(first.from, last.to);
	const insert = `\`\`\`\n${body}\n\`\`\``;
	view.dispatch({
		changes: { from: first.from, to: last.to, insert },
		selection: EditorSelection.cursor(first.from + 4 + (body ? body.length : 0)),
		userEvent: 'input',
		scrollIntoView: true,
	});
	view.focus();
	return true;
}

/** The keymap entries of the editor (`Mod` is ctrl, or cmd on a Mac). */
/** `markdown()` runs with `addKeymap: false` (its own Enter has high precedence and would win), so Enter and Backspace for lists are here. Enter continues a list or quote; on an empty item it leaves the list at once (as the old CodeMirror 5 editor did). */
const continueMarkup = insertNewlineContinueMarkupCommand({ nonTightLists: false });

export const markdownKeymap = [
	{ key: 'Enter', run: continueMarkup },
	{ key: 'Backspace', run: deleteMarkupBackward },
	{ key: 'Mod-b', run: (v: EditorView) => toggleWrap(v, '**') },
	{ key: 'Mod-i', run: (v: EditorView) => toggleWrap(v, '*') },
	{ key: 'Mod-k', run: insertLink },
	{ key: 'Mod-Shift-c', run: insertCodeBlock },
];

/** Heading level of the first selected line: `#` count, 0 for plain text. */
function headingLevel(view: EditorView): number {
	const m = /^(#{1,6})\s/.exec(view.state.doc.lineAt(view.state.selection.main.from).text);
	return m ? m[1]!.length : 0;
}

/** Plain -> H1 -> H2 -> H3 -> plain: one key for the `Heading` hotkey. */
export function cycleHeading(view: EditorView): boolean {
	return setHeading(view, (headingLevel(view) + 1) % 4);
}

/** Commands a `hotkeys` entry in `config.json` can name. */
export const editorCommandTable: Readonly<Record<string, (view: EditorView) => boolean>> = {
	Bold: (v) => toggleWrap(v, '**'),
	Italic: (v) => toggleWrap(v, '*'),
	Strike: (v) => toggleWrap(v, '~~'),
	Heading: cycleHeading,
	Code: (v) => toggleWrap(v, '`'),
	CodeBlock: insertCodeBlock,
	Link: insertLink,
	Quote: (v) => toggleLinePrefix(v, '> '),
	List: (v) => toggleLinePrefix(v, '- '),
	NumberedList: (v) => toggleLinePrefix(v, '1. '),
};
