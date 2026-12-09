import { EditorView } from '@codemirror/view';

/** Puts the cursor at the start of the 1-based `line` (clamped to the document), scrolls it to the top and focuses the editor. */
export function goToLine(view: EditorView, line: number): void {
	const n = Math.min(Math.max(1, Math.floor(line) || 1), view.state.doc.lines);
	const pos = view.state.doc.line(n).from;
	view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 24 }) });
	view.focus();
}