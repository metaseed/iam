// Editor page: pencils in the preview move the editor cursor to their line, and `?line=n` opens the editor there.
import type { Cleanup, EditorContext } from '../feature.ts';
import { goToLine } from './go-to-line.ts';

export function attachEditItEditor({ host, view, blocks, lines, showEditor, query }: EditorContext): Cleanup {
	let alive = true;
	host.classList.add('editable');

	/**
	 * Moves the cursor to a 1-based line. `wait`: when the page opens, the editor may not hold the text yet, so wait (a few
	 * frames) until it does.
	 */
	const jump = (line: number, wait = false): void => {
		showEditor();
		let tries = 0;
		const step = () => {
			if (!alive) return; // left the page meanwhile
			const ready = view.state.doc.length > 0 && view.dom.offsetParent !== null;
			if (wait && !ready && ++tries < 60) return void requestAnimationFrame(step);
			goToLine(view, line);
		};
		requestAnimationFrame(step);
	};

	const open = Number(query('line'));
	if (open) jump(open, true);

	const onClick = (event: Event) => {
		const link = (event.target as Element).closest<HTMLElement>('a.edit-it');
		if (!link || !host.contains(link)) return;
		event.preventDefault();
		const index = blocks.elements().findIndex((el) => el?.contains(link));
		const offset = Number(link.dataset.line?.replace('+', ''));
		if (index < 0 || Number.isNaN(offset)) return;
		jump((lines()[index] ?? 0) + offset + 1);
	};
	host.addEventListener('click', onClick);
	return () => {
		alive = false;
		host.removeEventListener('click', onClick);
		host.classList.remove('editable');
	};
}