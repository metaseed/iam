// Connects the `hotkeys` of `config.json` to the editor: a combo naming a command from `editorCommandTable` runs it on
// the editor view while that view has the focus. Names the editor does not know (the old app's `Focus`,
// `MainComponent.MoveRight`) are ignored. The fixed CodeMirror keys (Ctrl+B and friends) run first and mark the event
// handled; such an event is skipped here so a combo is never applied twice.
import type { EditorView } from '@codemirror/view';
import { createCommands } from '../../lib/commands.ts';
import { editorCommandTable } from './editor-commands.ts';

export function bindEditorHotkeys(
	hotkeys: Readonly<Record<string, readonly string[]>>,
	getView: () => EditorView | undefined,
	target?: Parameters<typeof createCommands>[1],
): () => void {
	const commands = createCommands(hotkeys, target);
	const offs = Object.entries(editorCommandTable).map(([name, run]) =>
		commands.on(name, ({ event }) => {
			const view = getView();
			if (!view || !view.hasFocus || event.defaultPrevented) return;
			run(view);
			return false; // keep the browser's own meaning of the combo (Ctrl+H opens history) away
		}),
	);
	return () => {
		offs.forEach((off) => off());
		commands.dispose();
	};
}
